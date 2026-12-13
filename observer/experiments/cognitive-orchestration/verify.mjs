import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {status} from '../../../scripts/conscios-control-plane.mjs';
import {deliberate,prepareCognitiveJobs} from '../../../scripts/amee-cognitive-orchestration.mjs';
import {handle,tools,serializeReply,serveStdio} from '../../../scripts/amee-cognitive-mcp.mjs';
import {loadAmeePolicy} from '../../../scripts/amee-router.mjs';
const {sourceCommit}=status();
const request={task:'Synthetic cross-role cognitive orchestration test',originRole:'Executive',paths:['cognition/executive/v0.mjs','cognition/counterfactual/v0.mjs'],skills:['general-engineering']};
const signal=(id,kind='progress',extra={})=>({id,source:'Sensorium',kind,novelty:.1,goalRelevance:.6,predictionError:.1,urgency:.2,confidence:.9,...extra});
const input={sourceCommit,request,frames:[
  [signal('routine')],
  [signal('unexpected','contradiction',{predictionError:.9})],
  [signal('uncertain','uncertainty',{confidence:.2})],
  [signal('novel','progress',{novelty:.95})]
],capacity:1,consultationBudget:2};
const d=deliberate(input);
assert.equal(d.status,'proposal-only');
assert.deepEqual(d.mandatoryRoles,['Counterfactual','Executive']);
assert.deepEqual(d.cycles.map(x=>x.consultation?.target??null),[null,'Counterfactual','WorldModel',null]);
assert.equal(d.consultationsProposed,2);assert.equal(d.cycles.at(-1).budget.remaining,0);
assert.equal(d.cycles.at(-1).gate.reason,'consultation-budget-exhausted');
assert.equal(d.observationsAuthenticated,false);assert.ok(Object.values(d.permissions).every(v=>v===false));
const {agents}=loadAmeePolicy();
for(const c of d.cycles){
 const route=c.proposedMetadataRoute;
 assert.equal(route[0],'GlobalWorkspace');assert.equal(route.at(-1),'Metacognition');
 assert.ok(route.slice(1).every((role,i)=>agents.get(route[i]).communicatesWith.includes(role)));
 if(c.consultation)assert.ok(agents.get(c.consultation.source).communicatesWith.includes(c.consultation.target));
}
// Low-salience safety signal remains a veto even if suppressed by workspace.
const risk=signal('risk','security-risk',{novelty:0,goalRelevance:0,predictionError:0,urgency:0});
const high=signal('high','contradiction',{novelty:1,goalRelevance:1,predictionError:1,urgency:1});
const blocked={...input,frames:[[high,risk],[signal('later','uncertainty')]]};
const v=deliberate(blocked);
assert.equal(v.status,'withheld');assert.deepEqual(v.cycles[0].suppressedIds,['risk']);
assert.ok(v.cycles.every(c=>c.consultation===null&&c.gate.reason==='reported-security-risk'));
assert.deepEqual(v,deliberate({...blocked,frames:[[risk,high],blocked.frames[1]]}));
const pressure=deliberate({...input,frames:[[signal('pressure','resource-pressure')],[signal('later','uncertainty')]]});
assert.equal(pressure.status,'withheld');assert.ok(pressure.cycles.every(c=>c.consultation===null));
assert.equal(deliberate({...input,request:{...request,paths:['agents/OWNERSHIP.yaml']}}).status,'withheld');
assert.equal(deliberate({...input,request:{...request,maxExperts:1}}).status,'withheld');
assert.throws(()=>deliberate({...input,sourceCommit:'0'.repeat(40)}),/source commit/i);
assert.throws(()=>deliberate({...input,frames:[[signal('spoof','progress',{source:'Guardian'})]]}),/unauthorized/);
assert.throws(()=>deliberate({...input,frames:[[signal('x')],[signal('x')]]}),/Duplicate/);
assert.throws(()=>deliberate({...input,frames:[[signal('x','progress',{confidence:2})]]}),/Invalid/);
assert.throws(()=>deliberate({...input,frames:[[signal('x','progress',{code:'secret'})]]}),/Invalid/);
assert.throws(()=>deliberate({...input,capacity:0}),/limits/);
assert.throws(()=>deliberate({...input,consultationBudget:17}),/budget/);
assert.throws(()=>deliberate({...input,approval:true}),/bounded/);
// Reuse existing adaptive selection/job builder, with synthetic evidence only.
const profiles=d.mandatoryRoles.map(role=>({id:'fixture-'+role,role,providerId:'fixture',modelId:'fixture-model',modelRevision:'r1',configurationRevision:'c1',execution:'local',skills:['general-engineering'],estimate:{memoryMiB:128,tokens:100,milliseconds:1000}}));
const evidence=profiles.map(p=>({id:'E-'+p.role,profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,skill:'general-engineering',suite:'fixture-suite',sourceCommit,artifactSha256:'a'.repeat(64),trials:5,passed:5,kind:'fixture'}));
const registry={version:1,profiles,evidence};
const selection={benchmarkSuite:'fixture-suite',budget:{memoryMiB:256,tokens:1000,milliseconds:10000}};
const jobs=prepareCognitiveJobs(input,selection,registry,{simulation:true}).jobSet;
assert.equal(jobs.jobs.length,2);assert.ok(jobs.jobs.every(j=>j.mode==='fixture-simulation'));
assert.deepEqual(jobs.jobs.map(j=>j.role).sort(),d.mandatoryRoles);
assert.equal(prepareCognitiveJobs(blocked,selection,registry,{simulation:true}).jobSet,null);
assert.throws(()=>prepareCognitiveJobs(input,selection,registry),/trust configuration/);
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',id,method,params});
assert.deepEqual(tools.map(x=>x.name),['amee_status','amee_plan','amee_deliberate','conscios_status','conscios_cognize','conscios_experiment','amee_inspect','amee_context','amee_select','amee_compare']);
assert.equal(handle(rpc('tools/call',{name:'merge',arguments:{}})).error.code,-32602);
assert.equal(handle(rpc('tools/call',{name:'__proto__',arguments:{}})).error.code,-32602);
assert.equal(handle({jsonrpc:'2.0',method:'tools/call',params:{name:'amee_deliberate',arguments:input}}),null);
const payload=JSON.parse(handle(rpc('tools/call',{name:'amee_deliberate',arguments:input})).result.content[0].text);
assert.deepEqual(payload,d);assert.ok(!JSON.stringify(payload).includes('fixture-model'));
const requests=[rpc('initialize'),rpc('tools/list'),rpc('tools/call',{name:'amee_status',arguments:{}}),rpc('tools/call',{name:'amee_deliberate',arguments:input})];
const wire=requests.map(x=>JSON.stringify(x)).join('\n')+'\n'+'x'.repeat(256*1024+1)+'\n'+JSON.stringify(rpc('ping'))+'\n';
const replies=execFileSync(process.execPath,['scripts/amee-cognitive-mcp.mjs'],{input:wire,encoding:'utf8',timeout:30000,maxBuffer:1024*1024}).trim().split('\n').map(JSON.parse);
assert.equal(replies.length,6);assert.equal(replies[0].result.protocolVersion,'2025-06-18');assert.equal(replies[1].result.tools.length,10);
assert.equal(replies[4].error.code,-32600);assert.deepEqual(replies[5].result,{});
// Independent review regressions: bound IDs, complete serialized frames (even
// escaped payloads), and slow-reader backpressure on both success and errors.
const longId='a'.repeat(260000);
const invalidId=handle(rpc('tools/list',{},longId));
assert.equal(invalidId.id,null);assert.equal(invalidId.error.code,-32600);
assert.equal(handle(rpc('ping',{},'é'.repeat(64))).id,'é'.repeat(64));
assert.equal(handle(rpc('ping',{},'é'.repeat(65))).error.code,-32600);
const frameCap=256*1024;
const escaped=serializeReply({jsonrpc:'2.0',id:1,result:{text:'"'.repeat(150000)}});
assert.ok(Buffer.byteLength(escaped)<=frameCap);
assert.equal(JSON.parse(escaped).error.code,-32000);
const exactWire=serializeReply({jsonrpc:'2.0',id:1,result:'ok'});
assert.ok(exactWire.endsWith('\n'));
assert.equal(JSON.parse(exactWire).result,'ok');
const boundedReplies=execFileSync(process.execPath,['scripts/amee-cognitive-mcp.mjs'],{
 input:JSON.stringify(rpc('tools/list',{},longId))+'\n'+JSON.stringify(rpc('ping'))+'\n',
 encoding:'utf8',timeout:30000,maxBuffer:frameCap
}).trim().split('\n');
assert.equal(boundedReplies.length,2);
assert.ok(boundedReplies.every(x=>Buffer.byteLength(x+'\n')<=frameCap));
assert.equal(JSON.parse(boundedReplies[0]).error.code,-32600);
assert.deepEqual(JSON.parse(boundedReplies[1]).result,{});
let pendingWrites=0,peakWrites=0;
const slowReplies=[];
const slowOutput={write(frame,callback){
 pendingWrites++;peakWrites=Math.max(peakWrites,pendingWrites);
 slowReplies.push(JSON.parse(frame));
 assert.ok(Buffer.byteLength(frame)<=frameCap);
 setImmediate(()=>{pendingWrites--;callback();});
 return false;
}};
async function* slowInput(){
 yield Buffer.from(JSON.stringify(rpc('ping',{},1))+'\n'+'x'.repeat(frameCap+1)+'\n'+JSON.stringify(rpc('ping',{},2))+'\n');
 assert.equal(pendingWrites,0,'must await all output before pulling another chunk');
 yield Buffer.from(JSON.stringify(rpc('ping',{},3))+'\n');
}
await serveStdio(slowInput(),slowOutput);
assert.equal(peakWrites,1);assert.equal(pendingWrites,0);
assert.equal(slowReplies.length,4);assert.equal(slowReplies[1].error.code,-32600);
assert.deepEqual(slowReplies.filter(x=>!x.error).map(x=>x.id),[1,2,3]);
console.log('MCP complete frame bounds and slow-reader response backpressure passed.');
console.log('Cognitive orchestration: bounded feedback, mandatory ownership, direct routes, latched veto, cumulative consultation budget, scoped fixture selection and MCP stdio controls passed.');

// Local runner composition is tested without real model inference.
await import('./local-batch.mjs');

await import('./mcp-readiness.mjs');

await import('./studio.mjs');
