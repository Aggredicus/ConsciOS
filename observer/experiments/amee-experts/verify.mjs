import assert from 'node:assert/strict';
import {loadAmeePolicy} from '../../../scripts/amee-router.mjs';
import {selectAmeeExperts,wilsonLower,validateExpertRegistry} from '../../../scripts/amee-experts.mjs';

const policy=loadAmeePolicy();
const suite='fixture-v1',skill='numerical-validation';
const request={task:'Calibrate self-prediction',originRole:'SelfModel',
  paths:['cognition/self-model/self-prediction.mjs','cognition/metacognition/v0.mjs'],
  skills:[skill],selection:{benchmarkSuite:suite,budget:{memoryMiB:1100,tokens:1000,milliseconds:1000}}};
const profile=(id,role,memoryMiB,execution='local')=>({id,role,providerId:'fixture-provider',modelId:id,modelRevision:'fixture-model-r1',
  configurationRevision:'fixture-config-r1',execution,skills:[skill],estimate:{memoryMiB,tokens:100,milliseconds:100}});
const profiles=[
  profile('self-high','SelfModel',800),
  profile('self-low','SelfModel',300),
  profile('meta-high','Metacognition',800),
  profile('meta-low','Metacognition',300),
  profile('meta-remote','Metacognition',100,'remote'),
  profile('wrong-role','Memory',100)
];
const evidence=profiles.map((p,i)=>({id:'E-'+p.id,profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,modelRevision:p.modelRevision,
  configurationRevision:p.configurationRevision,skill,suite,sourceCommit:'a'.repeat(40),artifactSha256:'b'.repeat(64),
  trials:100,passed:[100,55,85,75,100,100][i],kind:'fixture'}));
const registry={version:1,profiles,evidence};
const select=(r=request,g=registry,simulation=true)=>selectAmeeExperts(r,g,{...policy,simulation});
const report=select();
assert.equal(report.selectionStatus,'selected');
assert.deepEqual(report.selected.map(x=>x.profileId),['meta-low','self-high']);
assert.equal(report.estimatedTotals.memoryMiB,1100);
assert.deepEqual(report.selected.map(x=>x.role),report.plan.activation.implementationRoles);
assert.ok(report.roles[0].rejected.some(x=>x.profileId==='meta-remote'&&x.reason==='remote-disabled'));
assert.ok(!report.selected.some(x=>x.profileId==='wrong-role'));
assert.ok(Object.values(report.permissions).every(x=>x===false));
assert.equal(report.evidenceMode,'fixture-simulation');
assert.deepEqual(report,select({...request,paths:[...request.paths].reverse()},{...registry,profiles:[...profiles].reverse(),evidence:[...evidence].reverse()}));
assert.equal(select(request,registry,false).selectionStatus,'blocked','fixture evidence must never rank in reviewed mode');
const mockAttested={...registry,evidence:evidence.map(e=>({...e,kind:'reviewed'}))};
assert.equal(select(request,mockAttested,false).selectionStatus,'selected','exercise reviewed mode with test-only mock attestations');
assert.equal(select({...request,maxExperts:1}).blockers[0].reason,'ownership-plan-blocked');
assert.equal(select({...request,paths:['agents/OWNERSHIP.yaml']}).selectionStatus,'blocked');
const tight={...request,selection:{...request.selection,budget:{...request.selection.budget,memoryMiB:500}}};
assert.equal(select(tight).blockers[0].reason,'no-budget-feasible-complete-team');
assert.deepEqual(select(tight).selected,[]);
const missing={...request,selection:{...request.selection,roleSkills:{SelfModel:['testing']}}};
assert.ok(select(missing).blockers.some(x=>x.role==='SelfModel'));
assert.throws(()=>select({...request,selection:{...request.selection,roleSkills:{Memory:[skill]}}}),/active implementation/);
assert.equal(select({...request,selection:{...request.selection,benchmarkSuite:'other-suite'}}).selectionStatus,'blocked');
assert.equal(select({...request,selection:{...request.selection,minTrials:101}}).selectionStatus,'blocked');
assert.throws(()=>select({...request,selection:{...request.selection,minTrials:1}}),/minTrials/);
assert.throws(()=>select({...request,selection:{...request.selection,budget:{memoryMiB:-1,tokens:10,milliseconds:10}}}),/budget/);
assert.throws(()=>validateExpertRegistry({...registry,profiles:[...profiles,profiles[0]]},policy.agents),/duplicate/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[...evidence,{...evidence[0],id:'duplicate-cell'}]},policy.agents),/Duplicate benchmark summary/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[{...evidence[0],modelRevision:'wrong'}]},policy.agents),/identity/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[{...evidence[0],providerId:'wrong'}]},policy.agents),/identity/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[{...evidence[0],modelId:'wrong'}]},policy.agents),/identity/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[{...evidence[0],configurationRevision:'wrong'}]},policy.agents),/identity/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[{...evidence[0],role:'Memory'}]},policy.agents),/identity/);
assert.throws(()=>validateExpertRegistry({...registry,evidence:[{...evidence[0],passed:101}]},policy.agents),/benchmark/);
assert.ok(wilsonLower(100,100)>wilsonLower(5,5));
assert.ok(wilsonLower(0,5)<1e-12);
assert.throws(()=>wilsonLower(6,5));
// Equal score and resources: stable identifier tie-break.
const tieProfile={...profiles[0],id:'a-self-high'};
const tieEvidence={...evidence[0],id:'E-tie',profileId:tieProfile.id};
assert.equal(select(request,{...registry,profiles:[...profiles,tieProfile],evidence:[...evidence,tieEvidence]}).selected[1].profileId,'a-self-high');
// All values in this suite are synthetic, never measured model performance.
console.log('AMEE adaptive expert selection, evidence isolation, resource optimization and negative controls passed.');
