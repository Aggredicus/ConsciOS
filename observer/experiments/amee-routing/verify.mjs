import assert from 'node:assert/strict';
import {loadAmeePolicy,planAmee,handoffRoute} from '../../../scripts/amee-router.mjs';
const policy=loadAmeePolicy();
const request={task:'Calibrate self prediction',originRole:'SelfModel',paths:['cognition/self-model/self-prediction.mjs','cognition/metacognition/v0.mjs'],skills:['numerical validation','JavaScript']};
const plan=planAmee(request,policy);
assert.equal(plan.status,'planned');
assert.deepEqual(plan.activation.implementationRoles,['Metacognition','SelfModel']);
assert.deepEqual(plan.handoffRoutes[0].route,['SelfModel','Metacognition']);
assert.equal(plan.permissions.write,false);
assert.equal(plan.permissions.merge,false);
assert.equal(plan.permissions.expandContext,false);
assert.equal(plan.review.humanMergeRequired,true);
assert.deepEqual(plan,planAmee({...request,paths:[...request.paths].reverse(),skills:[...request.skills].reverse()},policy));
assert.equal(planAmee({...request,maxExperts:1},policy).status,'blocked');
const protectedPlan=planAmee({...request,paths:['agents/OWNERSHIP.yaml','governance/path-policy.json','genome/welfare/README.md']},policy);
assert.equal(protectedPlan.status,'blocked');
assert.equal(protectedPlan.protectedPaths.length,3);
assert.equal(protectedPlan.activation.implementationRoles.length,0);
const unknown=planAmee({...request,paths:['unowned/new.mjs']},policy);
assert.equal(unknown.blockers[0].reason,'unowned-path');
assert.throws(()=>planAmee({...request,paths:['../outside.mjs']},policy));
assert.throws(()=>planAmee({...request,paths:['cognition/**']},policy));
assert.throws(()=>planAmee({...request,paths:['cognition\\memory\\v0.mjs']},policy));
const wrong=planAmee({...request,integrationOwners:{'cognition/self-model/self-prediction.mjs':'Executive'}},policy);
assert.equal(wrong.status,'blocked');
const ambiguous={task:'Add integration script',originRole:'Memory',paths:['scripts/new.mjs']};
assert.equal(planAmee(ambiguous,policy).blockers[0].reason,'explicit-valid-owner-required');
assert.equal(planAmee({...ambiguous,integrationOwners:{'scripts/new.mjs':'Executive'}},policy).status,'planned');
assert.equal(planAmee({task:'Review runtime',originRole:'ScientificAuditor',paths:['runtime/new.mjs'],integrationOwners:{'runtime/new.mjs':'ScientificAuditor'}},policy).status,'blocked');
const graph=new Map([
 ['A',{communicatesWith:[],observes:['all']}],
 ['B',{communicatesWith:[],observes:[]}],
 ['Guardian',{communicatesWith:['B'],observes:[]}],
 ['C',{communicatesWith:['Guardian'],observes:[]}]
]);
assert.equal(handoffRoute(graph,'A','B'),null);
assert.equal(handoffRoute(graph,'C','B'),null);
assert.deepEqual(handoffRoute(graph,'C','Guardian'),['C','Guardian']);
console.log('AMEE ownership, sparse activation, deterministic routing, and negative controls passed.');

// Run the adaptive selection laboratory through the existing AMEE CI entrypoint.
await import('../amee-experts/verify.mjs');

// Exercise the proposal-only control plane through existing role-aware CI.
await import('../control-plane/verify.mjs');

// Preserve the existing tests and exercise cognitive orchestration in role-aware CI.
await import('../cognitive-orchestration/verify.mjs');
