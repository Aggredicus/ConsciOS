import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {prepareWorkerJobs,validateWorkerResult} from '../../../scripts/amee-worker-jobs.mjs';
import {suitePayload,evaluateAcceptanceFixture} from '../../../scripts/amee-acceptance.mjs';
import {profileFingerprint,taskFingerprint,signProtocol,signTrial,emptyLedger,appendTrial,verifyLedger,aggregateLedger,trialFromAcceptance} from '../../../scripts/amee-learning.mjs';
import {loadAmeePolicy} from '../../../scripts/amee-router.mjs';
import {selectAmeeExperts} from '../../../scripts/amee-experts.mjs';

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'amee-full-loop-')),root=path.join(temp,'repo');
const put=(f,bytes)=>{const p=path.join(root,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes)};
const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
const tasks=[
  {id:'absolute',requirement:'Return absolute value',code:'Math.abs(x)',cases:[[-3,3],[2,2]]},
  {id:'clamp',requirement:'Clamp to interval zero through ten',code:'Math.min(10,Math.max(0,x))',cases:[[-2,0],[15,10]]},
  {id:'sum',requirement:'Sum array elements',code:'x.reduce((a,b)=>a+b,0)',cases:[[[1,2,3],6],[[-2,3],1]]},
  {id:'maximum',requirement:'Return largest array element',code:'Math.max(...x)',cases:[[[1,4,2],4],[[-8,-2],-2]]},
  {id:'even',requirement:'Return whether integer is even',code:'x%2===0',cases:[[2,true],[3,false]]}
];
try{
  fs.mkdirSync(root);
  for(const f of ['agents/OWNERSHIP.yaml','governance/path-policy.json','CONSCIOS_CHARTER.md','WELFARE_PROTOCOL.md','SCIENTIFIC_METHOD.md','agents/self-model.agent.yaml'])put(f,fs.readFileSync(f));
  put('interfaces/contract.md','shared interface');
  put('runtime/private.mjs','PRIVATE_OTHER_ROLE');
  for(const t of tasks){t.path='cognition/self-model/'+t.id+'.mjs';put(t.path,'export function solve(x){return null}\n')}
  git('init','-q');git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
  const sourceCommit=git('rev-parse','HEAD'),policy=loadAmeePolicy(root);
  const profiles=['expert-a','expert-b'].map(id=>({id,role:'SelfModel',providerId:'fixture',modelId:id,modelRevision:'r1',configurationRevision:'c1',execution:'local',skills:['general-engineering'],estimate:{memoryMiB:128,tokens:100,milliseconds:1000}}));
  const suiteId='full-loop-v1';
  const request=t=>({task:t.requirement,originRole:'SelfModel',paths:[t.path],skills:['general-engineering'],selection:{benchmarkSuite:suiteId,budget:{memoryMiB:128,tokens:100,milliseconds:1000}}});
  const initial={version:1,profiles,evidence:profiles.map((p,i)=>({id:'E-bootstrap-'+p.id,profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,skill:p.skills[0],suite:suiteId,sourceCommit,artifactSha256:'a'.repeat(64),trials:5,passed:i?5:1,kind:'fixture'}))};
  const before=selectAmeeExperts(request(tasks[0]),initial,{...policy,simulation:true});
  assert.equal(before.selected[0].profileId,'expert-b');
  // Each expert receives exactly the same five tasks, even if it initially
  // ranks lower. Bootstrap scores are fixtures, not empirical observations.
  const prepared=profiles.flatMap(p=>tasks.map(t=>{
    const registry={version:1,profiles:[p],evidence:initial.evidence.filter(e=>e.profileId===p.id)};
    const job=prepareWorkerJobs(request(t),registry,{root,simulation:true}).jobs[0];
    assert.equal(job.expert.profileId,p.id);
    assert.ok(!job.files.some(f=>f.text.includes('PRIVATE_OTHER_ROLE')));
    const suite={version:1,suiteId:suiteId+':'+t.id,jobId:job.jobId,sourceCommit,targetPath:t.path,exportName:'solve',
      imageId:'sha256:'+'b'.repeat(64),limits:{memoryMiB:128,milliseconds:1000},
      cases:t.cases.map(([input,expected],i)=>({id:'case-'+i,input,expected}))};
    return {p,t,job,suite};
  }));
  const protocol={version:1,suiteId,sourceCommit,skill:'general-engineering',partition:'held-out-learning',taskIds:tasks.map(t=>t.id),profileIds:profiles.map(p=>p.id),
    taskFingerprints:Object.fromEntries(prepared.filter(x=>x.p===profiles[0]).map(x=>[x.t.id,taskFingerprint(x.job,x.suite)])),
    profileFingerprints:Object.fromEntries(profiles.map(p=>[p.id,profileFingerprint(p)]))};
  const keys=crypto.generateKeyPairSync('ed25519'),privateKey=keys.privateKey.export({type:'pkcs8',format:'pem'}),publicKey=keys.publicKey.export({type:'spki',format:'pem'});
  const trust={observer:publicKey},options={mode:'fixture',protocolAttestation:signProtocol(protocol,'observer',privateKey),protocolTrust:trust,trialTrust:trust};
  let ledger=emptyLedger(protocol,'fixture'),executions=0;
  for(const {p,t,job,suite} of prepared){
    assert.equal(taskFingerprint(job,suite),protocol.taskFingerprints[t.id]);
    // Deliberately known outcomes, not model-generated changes.
    const correct=p===profiles[0]?t.id!=='even':['absolute','clamp'].includes(t.id);
    const candidate=validateWorkerResult(job,{version:1,jobId:job.jobId,role:job.role,sourceCommit,summary:'Synthetic known proposal',
      changes:[{path:t.path,baseSha256:job.assignedPaths[0].baseSha256,text:'export function solve(x){return '+(correct?t.code:'-999')+'}\n'}]});
    const acceptanceOptions={root,trustAnchors:trust,attestation:{reviewerId:'observer',signature:crypto.sign(null,suitePayload(suite),keys.privateKey).toString('base64')}};
    const report=evaluateAcceptanceFixture(job,candidate,suite,acceptanceOptions,payload=>{
      assert.ok(!Object.hasOwn(payload,'expected'));
      executions++;
      return execFileSync(process.execPath,['development/amee-acceptance/worker.mjs'],{input:JSON.stringify(payload),timeout:3000,maxBuffer:65536});
    });
    const trial=trialFromAcceptance({protocol,taskId:t.id,job,candidate,suite,report,acceptanceOptions});
    assert.equal(trial.outcome,correct?'passed':'failed');
    ledger=appendTrial(ledger,protocol,trial,signTrial(trial,'observer',privateKey),options);
  }
  const checkpoint=verifyLedger(ledger,protocol,options).head;
  const aggregate=aggregateLedger(ledger,protocol,profiles,{...options,expectedHead:checkpoint});
  assert.equal(executions,40);
  assert.deepEqual(aggregate.cells.map(c=>c.passed),[4,2]);
  assert.ok(aggregate.cells.every(c=>c.complete&&c.evidence.kind==='fixture'));
  const refreshed={version:1,profiles,evidence:aggregate.cells.map(c=>c.evidence)};
  const after=selectAmeeExperts(request(tasks[0]),refreshed,{...policy,simulation:true});
  assert.equal(after.selected[0].profileId,'expert-a');
  assert.equal(selectAmeeExperts(request(tasks[0]),refreshed,policy).selectionStatus,'blocked');
  assert.equal(git('status','--porcelain'),'');
  assert.equal(aggregate.admissionAuthorized,false);
  console.log('AMEE FULL-LOOP FIXTURE '+JSON.stringify({tasks:tasks.length,experts:profiles.length,executions,taskTrials:ledger.entries.length,
    before:before.selected[0].profileId,after:after.selected[0].profileId,
    scores:aggregate.cells.map(c=>({profile:c.profileId,passed:c.passed,trials:c.scheduled,lowerBound:c.lowerBound})),
    reviewedMode:'blocked',checkoutUnchanged:true,realModel:false}));
}finally{fs.rmSync(temp,{recursive:true,force:true})}
