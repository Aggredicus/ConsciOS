import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {prepareCognitiveJobs} from './amee-cognitive-orchestration.mjs';
import {verifyModelApproval,runLocalModel} from './amee-local-worker.mjs';
import {status} from './conscios-control-plane.mjs';
import {privateDestination,writeArtifact} from './development-landscape-integrity.mjs';

const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const inside=(root,target)=>target===root||target.startsWith(root+path.sep);
const MAX=8*1024*1024;
// Operator-owned inputs, never paths or credentials received from MCP or a worker.
export function readOperatorBytes(file,root=process.cwd()){
 if(process.platform!=='linux'||typeof process.getuid!=='function'||typeof file!=='string'||!path.isAbsolute(file))throw Error('Explicit private Linux operator file required');
 const full=path.resolve(file),parent=fs.realpathSync(path.dirname(full)),checkout=fs.realpathSync(root);
 if(parent!==path.dirname(full)||inside(checkout,full))throw Error('Operator file must be canonical and outside checkout');
 const dir=fs.statSync(parent);
 if(!dir.isDirectory()||dir.uid!==process.getuid()||(dir.mode&0o077)!==0)throw Error('Operator directory must be owner-only');
 // Reject Git administrative markers in every canonical ancestor, including
 // linked worktrees (.git file), nested repositories and bare repositories.
 // Unlike git discovery, this check cannot be disabled by GIT_CEILING_DIRECTORIES.
 for(let ancestor=parent;;ancestor=path.dirname(ancestor)){
  const marker=entry=>{try{fs.lstatSync(path.join(ancestor,entry));return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
  if(marker('.git')||(marker('HEAD')&&marker('objects')&&marker('refs')))throw Error('Operator file must be outside any Git worktree or repository');
  if(path.dirname(ancestor)===ancestor)break;
 }
 const fd=fs.openSync(full,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size>MAX)throw Error('Invalid private operator file');
  const b=Buffer.alloc(st.size+1);let n=0;
  while(n<b.length){const k=fs.readSync(fd,b,n,b.length-n,null);if(k===0)break;n+=k}
  if(n!==st.size)throw Error('Operator file size changed');
  return b.subarray(0,n);
 }finally{fs.closeSync(fd)}
}
function pinned(root,commit){
 const s=status(root);
 if(s.sourceCommit!==commit||s.dirty)throw Error('Clean exact source commit required');
}
export function prepareLocalBatch(config,{root=process.cwd()}={}){
 if(!exact(config,['input','selection','registry','evidenceTrust']))throw Error('Invalid operator batch configuration');
 return prepareCognitiveJobs(config.input,config.selection,config.registry,{root,evidenceTrust:config.evidenceTrust,simulation:false});
}
// The trusted coordinator preflights every job before starting any container.
// This is not approval generation, independent evidence admission or sandbox verification.
export function preflightBatch(prepared,execution,{root=process.cwd()}={}){
 const jobs=prepared?.jobSet?.jobs;
 if(prepared?.deliberation?.status!=='proposal-only'||!Array.isArray(jobs)||!jobs.length||jobs.length>14)throw Error('No complete eligible batch');
 if(!exact(execution,['dockerBinary','socketPath','approvals'])||typeof execution.dockerBinary!=='string'||!path.isAbsolute(execution.dockerBinary)||typeof execution.socketPath!=='string'||!path.isAbsolute(execution.socketPath)||!Array.isArray(execution.approvals)||execution.approvals.length!==jobs.length)throw Error('Exact local approval per job required');
 const byId=new Map();
 for(const item of execution.approvals){
  if(!exact(item,['approval','smokeTestFile'])||typeof item.approval?.jobId!=='string'||byId.has(item.approval.jobId))throw Error('Duplicate or invalid approval');
  byId.set(item.approval.jobId,item);
 }
 const roles=jobs.map(j=>j.role).sort(),required=[...prepared.deliberation.mandatoryRoles].sort();
 if(new Set(roles).size!==roles.length||JSON.stringify(roles)!==JSON.stringify(required))throw Error('Incomplete mandatory expert team');
 const ids=new Set();
 return jobs.map(job=>{
  if(ids.has(job.jobId)||job.sourceCommit!==prepared.deliberation.sourceCommit)throw Error('Duplicate or stale job');ids.add(job.jobId);
  const item=byId.get(job.jobId);
  if(!item)throw Error('Missing exact job approval');
  const options={dockerBinary:execution.dockerBinary,socketPath:execution.socketPath,imageId:item.approval.imageId,approval:item.approval};
  verifyModelApproval(job,options);
  if(digest(readOperatorBytes(item.smokeTestFile,root))!==item.approval.isolationSmokeTestSha256)throw Error('Isolation artifact digest mismatch');
  return {job,options};
 });
}
export function runLocalBatch(config,execution,{root=process.cwd()}={}){
 // Always regenerate the reviewed jobs; never execute an imported job set.
 const prepared=prepareLocalBatch(config,{root});
 const work=preflightBatch(prepared,execution,{root});
 const sourceCommit=prepared.deliberation.sourceCommit;
 const candidates=[];let failedRole=null;
 for(const {job,options} of work){
  try{
   pinned(root,sourceCommit);
   const candidate=runLocalModel(job,options);
   pinned(root,sourceCommit);
   candidates.push(candidate);
  }catch{
   failedRole=job.role;break; // No retry or subsequent execution after failure.
  }
 }
 return {version:1,kind:'amee-local-batch-result',sourceCommit,status:failedRole?'halted':'completed-proposals',planned:work.length,completed:candidates.length,failedRole,candidates,independentAcceptance:'not-run',mergeAuthorized:false,benchmarkAdmission:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [op,configFile,output,...rest]=process.argv.slice(2);
 if(!['prepare','run'].includes(op)||!configFile||!output||rest.length!==(op==='run'?1:0))throw Error('Usage: node scripts/amee-cognitive-local-batch.mjs prepare CONFIG NEW_OUTPUT | run CONFIG NEW_OUTPUT APPROVALS');
 const root=process.cwd();
 privateDestination(output,{cwd:root});
 const read=f=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readOperatorBytes(f,root)));
 const config=read(configFile);
 const result=op==='prepare'?prepareLocalBatch(config,{root}):runLocalBatch(config,read(rest[0]),{root});
 writeArtifact(output,result,{privateOutput:true,cwd:root});
 if(op==='run'&&result.status!=='completed-proposals')process.exitCode=2;
 if(op==='prepare'&&!result.jobSet?.jobs?.length)process.exitCode=2;
}
