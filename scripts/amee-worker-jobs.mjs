import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {prepareAmeeContexts} from './amee-context.mjs';
import {selectAmeeExperts,validateExpertRegistry} from './amee-experts.mjs';
import {loadAmeePolicy} from './amee-router.mjs';
import {checkedContextPath} from './build-agent-context.mjs';

export const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=message=>{throw new Error(message)};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const maxInputBytes=8*1024*1024,maxResultBytes=2*1024*1024,maxFileBytes=512*1024;
const textDecoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const textBytes=s=>{if(typeof s!=='string')fail('Expected text');const b=Buffer.from(s,'utf8');if(textDecoder.decode(b)!==s)fail('Invalid Unicode');return b};
const keys=['id','profileId','role','providerId','modelId','modelRevision','configurationRevision','skill','suite','sourceCommit','artifactSha256','trials','passed','kind'];
const identity=['profileId','role','providerId','modelId','modelRevision','configurationRevision','skill','suite','sourceCommit'];

// This canonical payload is deliberately closed: extra registry fields cannot
// change the meaning of a signed benchmark attestation.
export function evidencePayload(e){
  if(!keys.every(k=>Object.hasOwn(e,k)))fail('Incomplete evidence');
  return Buffer.from(JSON.stringify(Object.fromEntries(keys.map(k=>[k,e[k]]))),'utf8');
}

// Trust anchors are supplied out of band by a trusted human coordinator,
// never by the task, registry, worker or evidence record.
export function admitReviewedRegistry(registry,{agents,trustAnchors,attestations,artifactRoot}){
  validateExpertRegistry(registry,agents);
  if(!object(trustAnchors)||!Array.isArray(attestations)||attestations.length>4096||typeof artifactRoot!=='string')fail('Independent evidence trust configuration required');
  const byId=new Map();
  for(const a of attestations){
    if(!exact(a,['evidenceId','reviewerId','signature','artifactPath'])||!id(a.evidenceId)||!id(a.reviewerId)||byId.has(a.evidenceId))fail('Invalid or duplicate evidence attestation');
    byId.set(a.evidenceId,a);
  }
  const admitted=[],used=new Set();
  for(const e of registry.evidence){
    if(e.kind!=='reviewed')continue;
    const a=byId.get(e.id);
    if(!a||!Object.hasOwn(trustAnchors,a.reviewerId))fail('Missing independently trusted attestation: '+e.id);
    const key=crypto.createPublicKey(trustAnchors[a.reviewerId]);
    if(key.asymmetricKeyType!=='ed25519'||typeof a.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(a.signature))fail('Invalid Ed25519 attestation');
    if(!crypto.verify(null,evidencePayload(e),key,Buffer.from(a.signature,'base64')))fail('Evidence signature mismatch: '+e.id);
    const file=checkedContextPath(artifactRoot,a.artifactPath),stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>maxInputBytes)fail('Invalid evidence artifact');
    const bytes=fs.readFileSync(file);
    if(sha256(bytes)!==e.artifactSha256)fail('Evidence artifact digest mismatch: '+e.id);
    // Require individually recorded trials rather than trusting a bare pass count.
    const record=JSON.parse(textDecoder.decode(bytes));
    if(!exact(record,['version',...identity,'trials'])||record.version!==1||
       !identity.every(k=>record[k]===e[k])||!Array.isArray(record.trials)||record.trials.length!==e.trials)fail('Evidence artifact identity mismatch');
    const trialIds=new Set();
    let passed=0;
    for(const trial of record.trials){
      if(!exact(trial,['id','passed'])||!id(trial.id)||typeof trial.passed!=='boolean'||trialIds.has(trial.id))fail('Invalid or duplicate benchmark trial');
      trialIds.add(trial.id);if(trial.passed)passed++;
    }
    if(passed!==e.passed)fail('Evidence trial counts mismatch');
    admitted.push(e);used.add(e.id);
  }
  if(used.size!==byId.size)fail('Unused attestation');
  return {version:1,profiles:registry.profiles,evidence:admitted};
}

export function prepareWorkerJobs(request,registry,{root=process.cwd(),simulation=false,evidenceTrust}={}){
  const policy=loadAmeePolicy(root);
  const bundle=prepareAmeeContexts(request,{root});
  const admitted=simulation?registry:admitReviewedRegistry(registry,{...evidenceTrust,agents:policy.agents});
  const selection=selectAmeeExperts(request,admitted,{...policy,simulation});
  if(!isDeepStrictEqual(bundle.plan,selection.plan))fail('Context and expert plans differ');
  const report={version:'0.4.0',kind:'amee-worker-job-set',authority:'proposal-only',
    sourceCommit:bundle.sourceCommit,policyHashes:bundle.policyHashes,selection,jobs:[],
    evidenceMode:simulation?'fixture-simulation':'signature-and-artifact-checked',
    permissions:{executeUntrusted:false,apply:false,merge:false,externalTransfer:false}};
  if(bundle.plan.status!=='planned'||selection.selectionStatus!=='selected')return report;
  for(const item of bundle.contexts){
    const expert=selection.selected.find(x=>x.role===item.role);
    if(!expert)fail('Missing selected expert');
    let total=0;
    const files=item.manifest.files.map(f=>{
      const file=checkedContextPath(root,f.path);
      if(fs.lstatSync(file).size>maxFileBytes)fail('Context file exceeds worker limit');
      const bytes=fs.readFileSync(file);
      total+=bytes.length;
      if(total>maxInputBytes||sha256(bytes)!==f.sha256)fail('Context exceeds limit or changed after planning');
      return {path:f.path,sha256:f.sha256,text:textDecoder.decode(bytes)};
    });
    const base=new Map(files.map(f=>[f.path,f.sha256]));
    const body={version:1,role:item.role,sourceCommit:bundle.sourceCommit,contextId:item.manifest.id,
      task:item.manifest.task,expert:{profileId:expert.profileId,providerId:expert.providerId,modelId:expert.modelId,
        modelRevision:expert.modelRevision,configurationRevision:expert.configurationRevision},
      limits:{...expert.estimate,maxResultBytes},assignedPaths:item.assignedPaths.map(p=>({path:p,baseSha256:base.get(p)??null})),
      files,mode:simulation?'fixture-simulation':'reviewed-proposal'};
    const job={...body,jobId:'JOB-'+sha256(JSON.stringify(body))};
    if(Buffer.byteLength(JSON.stringify(job))>maxInputBytes)fail('Serialized worker input exceeds limit');
    report.jobs.push(job);
  }
  return report;
}

// Worker output is data only. Never apply patches, run candidate code or trust
// worker-supplied acceptance results here. The base digest anchors each edit.
export function validateWorkerResult(job,result){
  if(!exact(result,['version','jobId','role','sourceCommit','changes','summary'])||
     result.version!==1||result.jobId!==job.jobId||result.role!==job.role||result.sourceCommit!==job.sourceCommit||
     typeof result.summary!=='string'||textBytes(result.summary).length>8192||!Array.isArray(result.changes)||
     result.changes.length>job.assignedPaths.length)fail('Invalid worker result envelope');
  if(Buffer.byteLength(JSON.stringify(result))>maxResultBytes)fail('Worker result exceeds limit');
  const allowed=new Map(job.assignedPaths.map(x=>[x.path,x.baseSha256])),seen=new Set();
  const changes=result.changes.map(c=>{
    if(!exact(c,['path','baseSha256','text'])||!allowed.has(c.path)||seen.has(c.path)||allowed.get(c.path)!==c.baseSha256)fail('Out-of-scope, duplicate or stale worker change');
    seen.add(c.path);
    const bytes=textBytes(c.text);
    if(bytes.length>maxFileBytes||bytes.includes(0))fail('Invalid or oversized proposed file');
    const next=sha256(bytes);
    if(next===c.baseSha256)fail('No-op worker change');
    return {...c,proposedSha256:next};
  });
  return {jobId:job.jobId,role:job.role,sourceCommit:job.sourceCommit,changes,
    summary:result.summary,status:'candidate-only',acceptance:'not-run',mergeAuthorized:false};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [requestFile,registryFile,flag,trustFile,...rest]=process.argv.slice(2);
  if(!requestFile||!registryFile||rest.length||
     !(flag==='--simulate'&&!trustFile||flag==='--reviewed'&&trustFile))
    fail('Usage: node scripts/amee-worker-jobs.mjs request.json registry.json --simulate | --reviewed evidence-trust.json');
  const read=p=>{
    const stat=fs.lstatSync(p);
    if(!stat.isFile()||stat.size>maxInputBytes)fail('Invalid or oversized input file');
    return JSON.parse(textDecoder.decode(fs.readFileSync(p)));
  };
  const report=prepareWorkerJobs(read(requestFile),read(registryFile),{
    simulation:flag==='--simulate',evidenceTrust:trustFile?read(trustFile):undefined});
  // The full report contains all role contexts; coordinator-only.
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(!report.jobs.length)process.exitCode=2;
}
