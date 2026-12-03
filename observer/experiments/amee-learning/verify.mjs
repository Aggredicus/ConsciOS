import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {profileFingerprint,signProtocol,signTrial,emptyLedger,appendTrial,verifyLedger,aggregateLedger,writeReviewedAggregate} from '../../../scripts/amee-learning.mjs';
import {makeSchedule,compareRuns,metrics,conditions} from '../../../scripts/amee-comparison.mjs';
import {loadAmeePolicy} from '../../../scripts/amee-router.mjs';
import {selectAmeeExperts} from '../../../scripts/amee-experts.mjs';
import {admitReviewedRegistry,sha256} from '../../../scripts/amee-worker-jobs.mjs';

const makeKey=()=>{const k=crypto.generateKeyPairSync('ed25519');return {private:k.privateKey.export({type:'pkcs8',format:'pem'}),public:k.publicKey.export({type:'spki',format:'pem'})}};
const reviewer=makeKey(),protocolReviewer=makeKey(),aggregateReviewer=makeKey();
const protocol={version:1,suiteId:'engineering-v1',sourceCommit:'a'.repeat(40),skill:'general-engineering',partition:'held-out-learning',
  taskIds:['t1','t2','t3','t4','t5'],profileIds:['expert-a','expert-b']};
const profiles=protocol.profileIds.map(id=>({id,role:'SelfModel',providerId:'fixture',modelId:id,modelRevision:'r1',configurationRevision:'c1',
  execution:'local',skills:[protocol.skill],estimate:{memoryMiB:128,tokens:100,milliseconds:1000}}));
protocol.taskFingerprints=Object.fromEntries(protocol.taskIds.map(t=>[t,sha256('task:'+t)]));
protocol.profileFingerprints=Object.fromEntries(profiles.map(p=>[p.id,profileFingerprint(p)]));
const options={mode:'fixture',protocolAttestation:signProtocol(protocol,'protocol',protocolReviewer.private),
  protocolTrust:{protocol:protocolReviewer.public},trialTrust:{observer:reviewer.public}};
let ledger=emptyLedger(protocol,'fixture');
function trial(profile,taskId,outcome,mode='fixture'){
  const {id:profileId,role,providerId,modelId,modelRevision,configurationRevision}=profile;
  return {version:1,protocolSha256:ledger.protocolSha256,taskId,taskFingerprint:protocol.taskFingerprints[taskId],mode,sourceCommit:protocol.sourceCommit,
    expert:{profileId,role,providerId,modelId,modelRevision,configurationRevision},skill:protocol.skill,suite:protocol.suiteId,
    jobId:'JOB-'+sha256(profileId+':'+taskId),acceptanceSha256:sha256('report:'+profileId+taskId),
    candidateSha256:sha256('candidate:'+profileId+taskId),suiteSha256:sha256('suite:'+profileId+taskId),outcome};
}
const first=trial(profiles[0],'t1','passed');
const add=(l,t,o=options)=>appendTrial(l,protocol,t,signTrial(t,'observer',reviewer.private),o);
ledger=add(ledger,first);
assert.throws(()=>add(ledger,first),/Duplicate/);
assert.throws(()=>appendTrial(ledger,protocol,{...first,outcome:'failed'},signTrial(first,'observer',reviewer.private),options),/signature/);
const checkpoint=verifyLedger(ledger,protocol,options).head;
assert.throws(()=>verifyLedger(emptyLedger(protocol,'fixture'),protocol,{...options,expectedHead:checkpoint}),/checkpoint/);
assert.equal(aggregateLedger(ledger,protocol,profiles,options).cells[0].complete,false);
for(const p of profiles)for(const t of protocol.taskIds){
  if(p===profiles[0]&&t==='t1')continue;
  ledger=add(ledger,trial(p,t,p===profiles[0]||t==='t1'?'passed':'failed'));
}
const summary=aggregateLedger(ledger,protocol,profiles,options);
assert.deepEqual(summary.cells.map(x=>x.passed),[5,1]);
assert.ok(summary.cells[0].lowerBound>summary.cells[1].lowerBound);
assert.ok(summary.cells.every(c=>c.evidence.kind==='fixture'&&c.artifact.trials.length===5));
assert.equal(summary.admissionAuthorized,false);
const policy=loadAmeePolicy();
const request={task:'Fixture ranking',originRole:'SelfModel',paths:['cognition/self-model/v0.mjs'],
  selection:{benchmarkSuite:protocol.suiteId,budget:{memoryMiB:128,tokens:100,milliseconds:1000}}};
const registry={version:1,profiles,evidence:summary.cells.map(c=>c.evidence)};
assert.equal(selectAmeeExperts(request,registry,{...policy,simulation:true}).selected[0].profileId,'expert-a');
assert.equal(selectAmeeExperts(request,registry,policy).selectionStatus,'blocked');
assert.throws(()=>aggregateLedger(ledger,protocol,[{...profiles[0],modelRevision:'changed'},profiles[1]],options),/revision/);
const changed=structuredClone(ledger);changed.entries[0].trial.outcome='failed';
assert.throws(()=>verifyLedger(changed,protocol,options),/signature/);
assert.throws(()=>verifyLedger(ledger,{...protocol,skill:'changed'},options),/signature/);
let interrupted=emptyLedger(protocol,'fixture');
interrupted=add(interrupted,trial(profiles[0],'t1','inconclusive'));
assert.equal(aggregateLedger(interrupted,protocol,profiles,options).cells[0].excluded.length,1);
assert.throws(()=>writeReviewedAggregate(ledger,protocol,{ledgerOptions:{...options,expectedHead:summary.ledgerHead}}),/Reviewed ledger/);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'amee-learning-'));
try{
  // Test-only synthetic signed records in an ephemeral reviewed-mode namespace.
  // This exercises attestation compatibility; it is not genuine evidence.
  const reviewedOptions={...options,mode:'reviewed'};
  let reviewed=emptyLedger(protocol,'reviewed');
  for(const p of profiles)for(const t of protocol.taskIds)reviewed=add(reviewed,trial(p,t,p===profiles[0]?'passed':'failed','reviewed'),reviewedOptions);
  const expectedHead=verifyLedger(reviewed,protocol,reviewedOptions).head;
  const trustAnchors={aggregate:aggregateReviewer.public};
  const exported=writeReviewedAggregate(reviewed,protocol,{directory:path.join(temp,'evidence'),reviewerId:'aggregate',
    privateKey:aggregateReviewer.private,profiles,agents:policy.agents,trustAnchors,ledgerOptions:{...reviewedOptions,expectedHead}});
  const admitted=admitReviewedRegistry(exported.registry,{agents:policy.agents,trustAnchors,attestations:exported.attestations,artifactRoot:exported.artifactRoot});
  assert.equal(selectAmeeExperts(request,admitted,policy).selected[0].profileId,'expert-a');
}finally{fs.rmSync(temp,{recursive:true,force:true})}

const d={version:1,experimentId:'fixture',mode:'fixture',seed:42,modelPoolSha256:'a'.repeat(64),hardwareSha256:'b'.repeat(64),
  frozenRegistrySha256:'c'.repeat(64),tokenBudget:1000,wallBudgetMs:2000,
  tasks:[{taskId:'one',sourceCommit:'d'.repeat(40),requirementSha256:'e'.repeat(64),acceptanceSha256:'f'.repeat(64),seeds:[1,2]},
    {taskId:'two',sourceCommit:'d'.repeat(40),requirementSha256:'1'.repeat(64),acceptanceSha256:'2'.repeat(64),seeds:[1]}]};
const schedule=makeSchedule(d);
assert.deepEqual(schedule,makeSchedule(d));
assert.equal(schedule.blocks.length,3);
assert.ok(schedule.blocks.every(b=>new Set(b.order).size===3));
const runs=schedule.blocks.flatMap(b=>conditions.map(c=>({designSha256:schedule.designSha256,taskId:b.taskId,seed:b.seed,condition:c,
  status:'completed',artifactSha256:sha256(JSON.stringify([b.taskId,b.seed,c])),
  metrics:{...Object.fromEntries(Object.keys(metrics).map(k=>[k,null])),taskSolved:1,tokens:c==='amee'?100:c==='inverse-conway'?200:300}})));
const comparison=compareRuns(d,runs);
assert.equal(comparison.expectedRuns,9);
assert.equal(comparison.missingRuns.length,0);
assert.equal(comparison.contrasts[2].metrics.tokens.meanTaskDelta,-100);
assert.equal(comparison.contrasts[2].metrics.tokens.taskCount,2);
assert.equal(comparison.contrasts[0].metrics.contextBytes.missingPairs,3);
assert.equal(comparison.aggregateScore,null);
assert.equal(compareRuns(d,runs.slice(1)).missingRuns.length,1);
assert.throws(()=>compareRuns(d,[runs[0],runs[0]]),/Duplicate/);
assert.throws(()=>compareRuns(d,[{...runs[0],status:'timeout'}]),/Inconsistent/);
console.log('AMEE signed task ledger, checkpoint integrity, complete cohort evidence, adaptive feedback and matched comparison controls passed.');

// Full-loop rehearsal executes only known synthetic fixture functions.
await import('./full-loop.mjs');
