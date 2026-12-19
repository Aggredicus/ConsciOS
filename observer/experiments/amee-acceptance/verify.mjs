import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {prepareWorkerJobs,validateWorkerResult,sha256} from '../../../scripts/amee-worker-jobs.mjs';
import {trialFromAcceptance,taskFingerprint} from '../../../scripts/amee-learning.mjs';
import {suitePayload,prepareAcceptance,evaluateAcceptanceFixture,evaluateAcceptanceLocal} from '../../../scripts/amee-acceptance.mjs';

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'amee-acceptance-test-')),root=path.join(temp,'repo');
const put=(file,bytes)=>{const p=path.join(root,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes)};
const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
try{
  fs.mkdirSync(root);
  for(const f of ['agents/OWNERSHIP.yaml','governance/path-policy.json','CONSCIOS_CHARTER.md','WELFARE_PROTOCOL.md','SCIENTIFIC_METHOD.md','agents/self-model.agent.yaml'])put(f,fs.readFileSync(f));
  put('interfaces/contract.md','shared interface');
  const target='cognition/self-model/v0.mjs';
  put(target,'export function score(x){return x<0?0:x*2}\n');
  put('runtime/private.mjs','PRIVATE_OTHER_ROLE');
  git('init','-q');git('add','.');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
  const sourceCommit=git('rev-parse','HEAD');
  const request={task:'Fix negative inputs',originRole:'SelfModel',paths:[target],skills:['general-engineering'],
    selection:{benchmarkSuite:'fixture-suite',budget:{memoryMiB:256,tokens:1000,milliseconds:10000}}};
  const p={id:'fixture',role:'SelfModel',providerId:'fixture',modelId:'fixture',modelRevision:'rev1',configurationRevision:'cfg1',
    execution:'local',skills:['general-engineering'],estimate:{memoryMiB:128,tokens:100,milliseconds:1000}};
  const registry={version:1,profiles:[p],evidence:[{id:'E-1',profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,
    modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,skill:p.skills[0],suite:'fixture-suite',
    sourceCommit,artifactSha256:'a'.repeat(64),trials:5,passed:5,kind:'fixture'}]};
  const job=prepareWorkerJobs(request,registry,{root,simulation:true}).jobs[0];
  const base=job.assignedPaths[0].baseSha256;
  const candidate=text=>validateWorkerResult(job,{version:1,jobId:job.jobId,role:job.role,sourceCommit,summary:'candidate',changes:[{path:target,baseSha256:base,text}]});
  const fixed=candidate('export function score(x){return x*2}\n');
  const suite={version:1,suiteId:'score-v1',jobId:job.jobId,sourceCommit,targetPath:target,exportName:'score',
    imageId:'sha256:'+'b'.repeat(64),limits:{memoryMiB:128,milliseconds:1000},
    cases:[{id:'existing',input:3,expected:6},{id:'new',input:-3,expected:-6},{id:'zero',input:0,expected:0}]};
  const keys=crypto.generateKeyPairSync('ed25519');
  const trustAnchors={observer:keys.publicKey.export({type:'spki',format:'pem'})};
  const signed=s=>({root,trustAnchors,attestation:{reviewerId:'observer',signature:crypto.sign(null,suitePayload(s),keys.privateKey).toString('base64')}});
  const options=signed(suite);
  const prepared=prepareAcceptance(job,fixed,suite,options);
  assert.equal(prepared.baseline.find(f=>f.path===target).text,'export function score(x){return x<0?0:x*2}\n');
  assert.equal(prepared.proposed.find(f=>f.path===target).text,fixed.changes[0].text);
  assert.ok(!JSON.stringify(prepared.proposed).includes('PRIVATE_OTHER_ROLE'));
  // Trusted synthetic code ONLY. The real evaluator never invokes candidate code on the host.
  let calls=0;
  const execute=payload=>{
    calls++;
    assert.deepEqual(Object.keys(payload).sort(),['exportName','files','input','limits','targetPath','version']);
    assert.ok(!Object.hasOwn(payload,'expected'));
    assert.ok(!JSON.stringify(payload).includes('PRIVATE_OTHER_ROLE'));
    return execFileSync(process.execPath,['development/amee-acceptance/worker.mjs'],{
      input:JSON.stringify(payload),timeout:3000,maxBuffer:65536});
  };
  const report=evaluateAcceptanceFixture(job,fixed,suite,options,execute);
  assert.equal(calls,6);assert.equal(report.mode,'fixture-simulation');assert.equal(report.status,'passed');
  assert.deepEqual(report.counts,{trials:3,baselinePassed:2,candidatePassed:3,regressions:0,improvements:1});
  assert.equal(report.mergeAuthorized,false);assert.equal(report.benchmarkAdmission,false);
  assert.ok(report.results.every(r=>r.candidate.outputSha256.length===64));
  const learningSuite={...suite,suiteId:'learning-v1:negative'};
  const learningProtocol={version:1,suiteId:'learning-v1',sourceCommit,skill:'general-engineering',partition:'held-out-learning',
    taskIds:['negative'],profileIds:[p.id],taskFingerprints:{negative:taskFingerprint(job,learningSuite)}};
  const learningOptions=signed(learningSuite);
  const learningReport=evaluateAcceptanceFixture(job,fixed,learningSuite,learningOptions,execute);
  const input={protocol:learningProtocol,taskId:'negative',job,candidate:fixed,suite:learningSuite,report:learningReport,acceptanceOptions:learningOptions};
  assert.equal(trialFromAcceptance(input).outcome,'passed');
  assert.equal(trialFromAcceptance(input).mode,'fixture');
  assert.throws(()=>trialFromAcceptance({...input,report:{...learningReport,counts:{...learningReport.counts,candidatePassed:2}}}),/counts/);
  assert.throws(()=>trialFromAcceptance({...input,protocol:{...learningProtocol,taskFingerprints:{negative:'0'.repeat(64)}}}),/frozen protocol/);
  const regressed=evaluateAcceptanceFixture(job,candidate('export function score(x){return x<0?x*2:1}\n'),suite,options,execute);
  assert.equal(regressed.status,'failed');assert.equal(regressed.counts.regressions,2);
  assert.equal(regressed.counts.improvements,1);
  let failures=0;
  const interrupted=evaluateAcceptanceFixture(job,fixed,suite,options,()=>{failures++;throw Error('fixture timeout')});
  assert.equal(failures,1);assert.equal(interrupted.status,'inconclusive');
  assert.equal(interrupted.results[2].candidate.reason,'not-run-after-runner-failure');
  const malformed=evaluateAcceptanceFixture(job,fixed,suite,options,()=>Buffer.from('{"passed":true}'));
  assert.equal(malformed.status,'failed');
  assert.throws(()=>prepareAcceptance(job,fixed,{...suite,cases:[{...suite.cases[0],expected:7}]},options),/signature/);
  assert.throws(()=>prepareAcceptance(job,fixed,suite,{...options,trustAnchors:{}}),/attestation/);
  const badTarget={...suite,targetPath:'runtime/private.mjs'};
  assert.throws(()=>prepareAcceptance(job,fixed,badTarget,signed(badTarget)),/suite/);
  const repeated={...suite,cases:[suite.cases[0],suite.cases[0]]};
  assert.throws(()=>prepareAcceptance(job,fixed,repeated,signed(repeated)),/duplicate/);
  assert.throws(()=>prepareAcceptance(job,{...fixed,changes:[{...fixed.changes[0],proposedSha256:'c'.repeat(64)}]},suite,options),/digest/);
  assert.throws(()=>prepareAcceptance(job,{...fixed,changes:[{...fixed.changes[0],path:'agents/OWNERSHIP.yaml'}]},suite,options),/scope/);
  assert.throws(()=>prepareAcceptance(job,{...fixed,changes:[]},suite,options),/Nonempty/);
  assert.throws(()=>evaluateAcceptanceLocal(job,fixed,suite,options),/Reviewed job/);
  const {jobId:oldId,...body}=job;
  const reviewedBody={...body,mode:'reviewed-proposal'};
  const reviewed={...reviewedBody,jobId:'JOB-'+sha256(JSON.stringify(reviewedBody))};
  const reviewedSuite={...suite,jobId:reviewed.jobId};
  const reviewedCandidate={...fixed,jobId:reviewed.jobId};
  assert.throws(()=>evaluateAcceptanceFixture(reviewed,reviewedCandidate,reviewedSuite,signed(reviewedSuite),execute),/Fixture job/);
  assert.throws(()=>evaluateAcceptanceLocal(reviewed,reviewedCandidate,reviewedSuite,signed(reviewedSuite)),/approval/);
  assert.equal(fs.readFileSync(path.join(root,target),'utf8'),prepared.baseline.find(f=>f.path===target).text);
  put(target,'// dirty source');
  assert.throws(()=>prepareAcceptance(job,fixed,suite,options),/differs/);
  console.log('AMEE independent signed acceptance, pinned scope, paired fixture execution, regression and fail-closed controls passed.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
