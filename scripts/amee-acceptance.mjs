import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {prepareAmeeContexts} from './amee-context.mjs';
import {verifyScopedJob} from './amee-dispatch.mjs';
import {sha256,validateWorkerResult} from './amee-worker-jobs.mjs';
import {runLocalAcceptanceCase} from './amee-local-worker.mjs';

const fail=m=>{throw new Error(m)};
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const MAX_INPUT=8*1024*1024,MAX_VALUE=64*1024,MAX_CASES=64;
const decoder=new TextDecoder('utf8',{fatal:true});
function canonical(value,depth=0){
  if(depth>32)fail('JSON nesting exceeds limit');
  if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
  if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(x=>canonical(x,depth+1)).join(',')+']';
  if(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)))
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k],depth+1)).join(',')+'}';
  fail('Expected finite JSON data');
}
function boundedValue(value){const text=canonical(value);if(Buffer.byteLength(text)>MAX_VALUE)fail('Case value exceeds limit');return text}
export function suitePayload(suite){return Buffer.from('ConsciOS AMEE acceptance suite v1\0'+canonical(suite))}
export function suiteDigest(suite){return sha256(suitePayload(suite))}
function verifySuite(suite,job){
  if(!exact(suite,['version','suiteId','jobId','sourceCommit','targetPath','exportName','imageId','limits','cases'])||
    suite.version!==1||!id(suite.suiteId)||suite.jobId!==job.jobId||suite.sourceCommit!==job.sourceCommit||
    !job.assignedPaths.some(a=>a.path===suite.targetPath&&a.baseSha256!==null)||
    !suite.targetPath.endsWith('.mjs')||typeof suite.exportName!=='string'||!/^[A-Za-z_$][A-Za-z0-9_$]{0,127}$/.test(suite.exportName)||
    !/^sha256:[a-f0-9]{64}$/.test(suite.imageId)||
    !exact(suite.limits,['memoryMiB','milliseconds'])||!integer(suite.limits.memoryMiB,32,8192)||
    !integer(suite.limits.milliseconds,1,30000)||!Array.isArray(suite.cases)||
    !integer(suite.cases.length,1,MAX_CASES)||suite.cases.length*2*suite.limits.milliseconds>300000)fail('Invalid acceptance suite or resource bounds');
  const seen=new Set();
  for(const c of suite.cases){
    if(!exact(c,['id','input','expected'])||!id(c.id)||seen.has(c.id))fail('Invalid or duplicate acceptance case');
    seen.add(c.id);boundedValue(c.input);boundedValue(c.expected);
  }
  if(suitePayload(suite).length>MAX_INPUT)fail('Acceptance suite exceeds limit');
}
function verifyApproval(suite,attestation,trust){
  if(!exact(attestation,['reviewerId','signature'])||!id(attestation.reviewerId)||!trust||
     !Object.hasOwn(trust,attestation.reviewerId)||typeof attestation.signature!=='string'||
     !/^[A-Za-z0-9+/]{86}==$/.test(attestation.signature))fail('Independent suite attestation required');
  const key=crypto.createPublicKey(trust[attestation.reviewerId]);
  if(key.asymmetricKeyType!=='ed25519'||!crypto.verify(null,suitePayload(suite),key,Buffer.from(attestation.signature,'base64')))fail('Acceptance suite signature mismatch');
}

// Rebuild the scope from the trusted checkout, rather than treating a worker
// job's self-computed hash as an ownership grant.
export function prepareAcceptance(job,candidate,suite,{root=process.cwd(),attestation,trustAnchors}={}){
  verifyScopedJob(job);verifySuite(suite,job);verifyApproval(suite,attestation,trustAnchors);
  const paths=job.assignedPaths.map(a=>a.path);
  const bundle=prepareAmeeContexts({task:job.task,originRole:job.role,paths,maxExperts:1,
    integrationOwners:Object.fromEntries(paths.map(p=>[p,job.role]))},{root});
  if(bundle.plan.status!=='planned'||bundle.sourceCommit!==job.sourceCommit||bundle.contexts.length!==1||
    bundle.contexts[0].manifest.id!==job.contextId)fail('Candidate job is not the pinned ownership scope');
  const manifest=bundle.contexts[0].manifest;
  const expected=manifest.files.map(f=>[f.path,f.sha256]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  const actual=job.files.map(f=>[f.path,f.sha256]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  if(!isDeepStrictEqual(expected,actual))fail('Job context differs from pinned source');
  if(candidate?.status!=='candidate-only'||candidate.acceptance!=='not-run'||candidate.mergeAuthorized!==false||
     !Array.isArray(candidate.changes)||!candidate.changes.length)fail('Nonempty candidate-only result required');
  const validated=validateWorkerResult(job,{version:1,jobId:candidate.jobId,role:candidate.role,sourceCommit:candidate.sourceCommit,
    summary:candidate.summary,changes:candidate.changes.map(c=>({path:c.path,baseSha256:c.baseSha256,text:c.text}))});
  if(validated.changes.some((c,i)=>c.proposedSha256!==candidate.changes[i].proposedSha256))fail('Candidate digest mismatch');
  const baseline=job.files.map(f=>({path:f.path,text:f.text}));
  const overlay=new Map(baseline.map(f=>[f.path,f.text]));
  for(const c of validated.changes)overlay.set(c.path,c.text);
  const proposed=[...overlay].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([path,text])=>({path,text}));
  const candidateSha256=sha256(canonical(validated.changes.map(c=>({path:c.path,baseSha256:c.baseSha256,proposedSha256:c.proposedSha256})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)));
  return {job,suite,baseline,proposed,candidateSha256,suiteSha256:suiteDigest(suite),reviewerId:attestation.reviewerId};
}
function caseInput(prepared,files,input){
  const {suite}=prepared;
  // Expected values, test IDs, reviewer secrets and other cases are never
  // transferred into a candidate container.
  const payload={version:1,targetPath:suite.targetPath,exportName:suite.exportName,files,input,
    limits:{...suite.limits}};
  if(Buffer.byteLength(JSON.stringify(payload))>MAX_INPUT)fail('Acceptance case payload exceeds limit');
  return payload;
}
function outcome(raw,expected){
  if(!Buffer.isBuffer(raw)||raw.length>MAX_VALUE)return {status:'failed',reason:'invalid-output',outputSha256:null};
  const outputSha256=sha256(raw);
  try{
    const data=JSON.parse(decoder.decode(raw));
    if(!exact(data,['value']))return {status:'failed',reason:'invalid-output',outputSha256};
    return {status:boundedValue(data.value)===boundedValue(expected)?'passed':'failed',
      reason:boundedValue(data.value)===boundedValue(expected)?'match':'mismatch',outputSha256};
  }catch{return {status:'failed',reason:'invalid-output',outputSha256}}
}
function evaluate(prepared,execute,mode){
  const {job,suite}=prepared,results=[];
  let halted=false;
  // Preflight every payload before executing any candidate code.
  for(const c of suite.cases)for(const files of [prepared.baseline,prepared.proposed])caseInput(prepared,files,c.input);
  // No retry or selective omission of failed trials. A container failure is
  // inconclusive (not a pass and not proof of a candidate defect).
  for(const c of suite.cases){
    const entry={id:c.id};
    for(const [label,files] of [['baseline',prepared.baseline],['candidate',prepared.proposed]]){
      if(halted){entry[label]={status:'inconclusive',reason:'not-run-after-runner-failure',outputSha256:null};continue}
      const payload=caseInput(prepared,files,c.input);
      try{entry[label]=outcome(execute(payload),c.expected)}
      catch{halted=true;entry[label]={status:'inconclusive',reason:'runner-failure',outputSha256:null}}
    }
    results.push(entry);
  }
  const passed=results.filter(r=>r.candidate.status==='passed').length;
  const regressions=results.filter(r=>r.baseline.status==='passed'&&r.candidate.status==='failed').length;
  const improvements=results.filter(r=>r.baseline.status==='failed'&&r.candidate.status==='passed').length;
  const inconclusive=results.some(r=>r.baseline.status==='inconclusive'||r.candidate.status==='inconclusive');
  return {kind:'amee-acceptance-report',version:1,mode,jobId:job.jobId,role:job.role,sourceCommit:job.sourceCommit,
    suiteId:suite.suiteId,suiteSha256:prepared.suiteSha256,candidateSha256:prepared.candidateSha256,
    reviewerId:prepared.reviewerId,imageId:suite.imageId,results,
    counts:{trials:results.length,baselinePassed:results.filter(r=>r.baseline.status==='passed').length,candidatePassed:passed,regressions,improvements},
    status:inconclusive?'inconclusive':passed===results.length?'passed':'failed',
    benchmarkAdmission:false,mergeAuthorized:false};
}

// Dependency injection is explicitly restricted to fixture mode. It can never
// yield a reviewed execution record or an admitted benchmark.
export function evaluateAcceptanceFixture(job,candidate,suite,options,execute){
  if(job.mode!=='fixture-simulation'||typeof execute!=='function')fail('Fixture job required');
  return evaluate(prepareAcceptance(job,candidate,suite,options),execute,'fixture-simulation');
}
export function evaluateAcceptanceLocal(job,candidate,suite,{root,attestation,trustAnchors,dockerBinary,socketPath,approval,smokeTestFile}={}){
  if(job.mode!=='reviewed-proposal')fail('Reviewed job required for local acceptance');
  const prepared=prepareAcceptance(job,candidate,suite,{root,attestation,trustAnchors});
  if(!exact(approval,['jobId','suiteSha256','candidateSha256','imageId','isolationSmokeTestSha256','allowAcceptance'])||
    approval.jobId!==job.jobId||approval.suiteSha256!==prepared.suiteSha256||approval.candidateSha256!==prepared.candidateSha256||
    approval.imageId!==suite.imageId||!digest(approval.isolationSmokeTestSha256)||approval.allowAcceptance!==true||
    typeof smokeTestFile!=='string')fail('Explicit independent local acceptance approval required');
  const stat=fs.lstatSync(smokeTestFile);
  if(!stat.isFile()||stat.size>MAX_INPUT||sha256(fs.readFileSync(smokeTestFile))!==approval.isolationSmokeTestSha256)fail('Isolation smoke-test artifact mismatch');
  return evaluate(prepared,payload=>runLocalAcceptanceCase(payload,{dockerBinary,socketPath,imageId:suite.imageId}),
    'operator-approved-rootless-container');
}
function read(file){
  const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size>MAX_INPUT)fail('Invalid acceptance input file');
  return JSON.parse(decoder.decode(fs.readFileSync(file)));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [job,candidate,suite,config,...rest]=process.argv.slice(2);
  if(!job||!candidate||!suite||!config||rest.length)fail('Usage: node scripts/amee-acceptance.mjs job.json candidate.json suite.json local-evaluator-config.json');
  const report=evaluateAcceptanceLocal(read(job),read(candidate),read(suite),read(config));
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(report.status!=='passed')process.exitCode=2;
}
