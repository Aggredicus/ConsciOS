#!/usr/bin/env node
// Explicit operator-run adapter around existing development tools. No model-controlled commands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createEvidencePacket} from '../runtime/models/development-evidence-packet.mjs';
import {restoreLedger,inspectLedger} from '../cognition/self-model/prospective-goals.mjs';
import {prepareAmeeContexts} from './amee-context.mjs';
import {checkEvidence} from './development-landscape-integrity.mjs';
const scripts=path.dirname(fileURLToPath(import.meta.url));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const clip=(v,n)=>String(v??'').slice(0,n);
const env={...process.env,GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0'};
function read(p,max=8*1024*1024){
 const fd=fs.openSync(p,'r');try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size>max)throw Error('Invalid input artifact size');const buf=Buffer.alloc(st.size+1);const n=fs.readSync(fd,buf,0,buf.length,0);if(n!==st.size)throw Error('Artifact changed during read');return buf.subarray(0,n).toString('utf8')}finally{fs.closeSync(fd)}
}
function run(root,script,args){
 return JSON.parse(execFileSync(process.execPath,[path.join(scripts,script),...args],{cwd:root,env,encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']}));
}
function git(root,args){return execFileSync('git',['--no-replace-objects','-C',root,...args],{env,encoding:'utf8',timeout:15000,maxBuffer:1024*1024}).trim()}
function validateGraph(a){
 if(a?.kind!=='conscios-development-landscape'||a.source?.visibilityScope!=='public-only'||!Array.isArray(a.repositories)||!a.repositories.length||!a.repositories.every(r=>r.visibility==='public')||!Array.isArray(a.nodes)||a.nodes.length>60000||!Array.isArray(a.edges)||a.edges.length>150000||!checkEvidence(a))throw Error('Expected checksummed public collector landscape');
}
export async function assembleEvidence({root=process.cwd(),head,base,query,landscape,scenario,goals,plan,receipt}){
 root=fs.realpathSync(root);
 if(!sha(head)||base!==undefined&&!sha(base)||typeof query!=='string'||!query.trim()||query.length>240||query.startsWith('-'))throw Error('Exact commit SHA and bounded query required');
 if(git(root,['rev-parse','--verify',head+'^{commit}'])!==head||base&&git(root,['rev-parse','--verify',base+'^{commit}'])!==base)throw Error('Commit unavailable');
 const rows=[],add=(kind,source,summary)=>{rows.push({id:kind+'-'+(rows.length+1),kind,source:clip(source,400),summary:clip(summary,1200)})};
 const hits=run(root,'self-model-memory.mjs',['search',query,'--ref',head,'--limit','3','--json']);
 for(const h of hits){
  if(typeof h.sectionId!=='string'||h.sectionId.startsWith('-'))throw Error('Invalid section address');
  const s=run(root,'self-model-memory.mjs',['read',h.sectionId,'--ref',head,'--json']);
  if(s.ref!==head||s.sectionId!==h.sectionId||hash(s.content)!==s.sha256)throw Error('Section provenance mismatch');
  add('section',head+' '+s.file+':'+s.startLine+'-'+s.endLine+' sha256:'+s.sha256,'Section '+s.heading+' (excerpt, full section digest in source): '+clip(s.content,800));
 }
 if(base){
  const d=run(root,'self-model-memory.mjs',['diff','--base',base,'--head',head]);
  add('history',base+' -> '+head,'Observed repository delta: '+JSON.stringify({files:Object.fromEntries(Object.entries(d.files).map(([k,v])=>[k,{count:v.length,sample:v.slice(0,3)}])),sections:Object.fromEntries(Object.entries(d.sections).map(([k,v])=>[k,v.length]))}));
 }
 if(scenario&&!landscape)throw Error('Projection requires public landscape');
 if(landscape){
  const input=path.resolve(landscape),a=JSON.parse(read(input));validateGraph(a);
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'conscios-evidence-'));
  try{
   const frozen=path.join(temp,'landscape.json');fs.writeFileSync(frozen,JSON.stringify(a),{mode:0o600});
   const m=run(root,'development-landscape-quality.mjs',['metrics','--input',frozen]);
   add('quality','Landscape '+a.landscapeHash+' checksum '+a.evidenceSha256,'Snapshot topology (not consciousness or acceptance): '+JSON.stringify(m.metrics));
   if(scenario){
    const s=JSON.parse(read(scenario,64*1024));if(!Array.isArray(s.mutations)||s.mutations.length>32)throw Error('Projection mutation budget exceeded');
    const spec=path.join(temp,'scenario.json'),out=path.join(temp,'projected.json');fs.writeFileSync(spec,JSON.stringify(s),{mode:0o600});
    run(root,'development-landscape.mjs',['project','--landscape',frozen,'--scenario',spec,'--out',out]);
    const p=JSON.parse(read(out)),c=run(root,'development-landscape-quality.mjs',['compare','--base',frozen,'--candidate',out]);
    if(p.baseLandscapeHash!==a.landscapeHash)throw Error('Projection base mismatch');
    add('projection','Hypothetical '+p.projectionHash+' from '+p.baseLandscapeHash,'Unexecuted graph projection: '+clip(p.hypothesis,240)+'; topology metric deltas '+JSON.stringify(c.delta));
   }
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
 }
 if(goals){
  const g=inspectLedger(restoreLedger(read(goals,1024*1024)));
  for(const x of g.goals.slice(-4))add('goal',x.goalId+' ledger '+g.head,'Unverified proposal: '+JSON.stringify({title:x.proposal.title,baseline:x.proposal.baseline,target:x.proposal.target,direction:x.proposal.direction,comparison:x.comparison,authority:'proposal-only'}));
 }
 if(plan){
  if(git(root,['rev-parse','HEAD'])!==head)throw Error('Engineering plan requires current HEAD');
  const request=JSON.parse(read(plan,64*1024));
  if(!Array.isArray(request.paths)||request.paths.length>20)throw Error('Engineering path budget exceeded');
  // Coordinator validates exact source and ownership. No worker dispatch or materialization.
  const bundle=prepareAmeeContexts(request,{root});
  if(bundle.sourceCommit!==head)throw Error('Engineering source mismatch');
  add('engineering',head,'AMEE proposal-only: '+JSON.stringify({status:bundle.plan.status,assignments:bundle.plan.activation.assignments,blockers:bundle.plan.blockers,permissions:bundle.plan.permissions}));
  for(const x of bundle.contexts.slice(0,4))add('governance',x.governance.briefSha256+' '+head,'AGCP advisory brief '+x.role+': '+x.governance.rules.map(y=>y.id+' '+y.text).join('; '));
 }
 if(receipt){
  const raw=read(receipt,1024*1024),a=JSON.parse(raw),c=a.counts;
  if(a.kind!=='amee-acceptance-report'||a.version!==1||!sha(a.sourceCommit)||!c||!['passed','failed','inconclusive'].includes(a.status)||!['trials','baselinePassed','candidatePassed','regressions','improvements'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0&&c[k]<=64)||['baselinePassed','candidatePassed','regressions','improvements'].some(k=>c[k]>c.trials))throw Error('Invalid acceptance report summary');
  add('experiment',a.sourceCommit+' report sha256:'+hash(raw),'Imported report, not authenticated: '+JSON.stringify({mode:a.mode,status:a.status,counts:c,suiteSha256:a.suiteSha256,candidateSha256:a.candidateSha256}));
 }
 return createEvidencePacket({version:1,kind:'conscios-development-evidence',sourceCommit:head,query,rows})
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),options={};
 if(args.shift()!=='--review-public-output')throw Error('Explicit --review-public-output required. Review output for sensitive data before Chat import; no publication or upload.');
 const allowed=new Set(['root','head','base','query','landscape','scenario','goals','plan','receipt']);
 while(args.length){const k=args.shift().slice(2),v=args.shift();if(!allowed.has(k)||!v||Object.hasOwn(options,k))throw Error('Invalid argument');options[k]=v}
 process.env.GIT_NO_REPLACE_OBJECTS='1';process.env.GIT_OPTIONAL_LOCKS='0';
 const packet=await assembleEvidence(options);process.stdout.write(JSON.stringify(packet,null,2)+'\n')
}
