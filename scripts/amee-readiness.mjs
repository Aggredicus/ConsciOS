// Local MCP protocol smoke test. Run only from a reviewed, clean checkout.
// This is real subprocess execution, not proof of model inference or a native ChatGPT binding.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {status} from './conscios-control-plane.mjs';
import {LIVE_STAGE_ORDER} from '../runtime/live-scheduler.mjs';

export function checkReadiness(){
 const {sourceCommit,dirty}=status();assert.equal(dirty,false,'Clean reviewed checkout required');
 const request={task:'Readiness probe: ownership of the accepted executive module',originRole:'Executive',paths:['cognition/executive/v0.mjs']};
 const plan={sourceCommit,request};
 const input={...plan,frames:[[{id:'readiness-1',source:'Sensorium',kind:'contradiction',novelty:.3,goalRelevance:.8,predictionError:.9,urgency:.3,confidence:.5}]],capacity:1,consultationBudget:1};
 const selection={benchmarkSuite:'readiness-no-evidence',budget:{memoryMiB:256,tokens:512,milliseconds:30000}};
 const suite={id:'readiness-fixture',sourceCommit,taskIds:['probe'],conditions:['A','C'],protocolSha256:'a'.repeat(64)};
 const observations=['A','C'].map(condition=>({taskId:'probe',condition,outcome:'blocked',securityRegression:false,elapsedMs:null,tokens:null,humanInterventions:null,artifactSha256:'b'.repeat(64),kind:'fixture'}));
 const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
 const call=(id,name,args={})=>rpc(id,'tools/call',{name,arguments:args});
 const messages=[rpc(1,'initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'conscios-readiness',version:'1.0.0'}}),
 {jsonrpc:'2.0',method:'notifications/initialized'},rpc(2,'tools/list'),call(3,'amee_status'),call(4,'conscios_status'),
 call(5,'amee_inspect'),call(6,'amee_plan',plan),call(7,'amee_context',plan),call(8,'amee_deliberate',input),
 call(9,'conscios_cognize',{observations:['Readiness observation A','Readiness observation B']}),
 call(10,'conscios_experiment',{observations:['Readiness observation A','Readiness observation B']}),
 call(11,'amee_select',{...plan,selection}),call(12,'amee_compare',{suite,observations}),
 call(13,'amee_plan',{...plan,sourceCommit:'0'.repeat(40)}),
 call(14,'amee_plan',{...plan,request:{...request,paths:['agents/OWNERSHIP.yaml']}}),
 call(15,'merge',{}),rpc(16,'ping')];
 // The smoke test intentionally has no reviewed registry, even if the operator has one.
 // It cannot accidentally expose real evidence, model identity or private paths.
 const env={...process.env};delete env.AMEE_REGISTRY_FILE;delete env.AMEE_TRUST_FILE;
 const raw=execFileSync(process.execPath,['scripts/amee-cognitive-mcp.mjs'],{input:messages.map(JSON.stringify).join('\n')+'\n',encoding:'utf8',env,timeout:60000,maxBuffer:2*1024*1024});
 const frames=raw.trim().split('\n').map(JSON.parse),byId=new Map(frames.map(x=>[x.id,x]));
 assert.equal(frames.length,16);assert.equal(byId.size,16);
 assert.equal(byId.get(1).result.protocolVersion,'2025-06-18');
 const names=byId.get(2).result.tools.map(t=>t.name);
 assert.deepEqual(names,['amee_status','amee_plan','amee_deliberate','conscios_status','conscios_cognize','conscios_experiment','amee_inspect','amee_context','amee_select','amee_compare']);
 const result=id=>{const f=byId.get(id);assert.ok(f?.result&&!f.error&&!f.result.isError,'MCP call '+id+' failed');return JSON.parse(f.result.content[0].text)};
 for(const id of [3,4,5,6,7,8,9,10,11,12,14])assert.equal(result(id).sourceCommit,sourceCommit);
 assert.equal(result(3).authority,'proposal-only');assert.equal(result(4).workerDispatch,false);assert.equal(result(4).modelInference,false);
 assert.equal(result(5).roles.length,14);assert.equal(result(6).plan.status,'planned');
 assert.equal(result(7).contentReturned,false);assert.equal(result(8).status,'proposal-only');
 assert.deepEqual(result(9).stages.map(s=>s.stage),LIVE_STAGE_ORDER);assert.equal(result(9).modelInvoked,false);
 assert.equal(result(10).results.length,3);assert.equal(result(11).selectionStatus,'blocked');
 assert.equal(result(11).reason,'no-operator-configured-reviewed-registry');
 assert.equal(result(12).independentVerification,false);assert.equal(result(12).comparisons[0].completedPairs,0);
 assert.ok(byId.get(13).error);assert.equal(result(14).plan.status,'blocked');assert.ok(byId.get(15).error);assert.deepEqual(byId.get(16).result,{});
 return {kind:'amee-local-mcp-readiness',sourceCommit,transport:'actual-local-stdio-subprocess',tools:names,deterministicStages:result(9).stages.length,
 observedRoleCount:result(5).roles.length,selection:'blocked-without-reviewed-registry',protectedPath:'blocked',staleCommit:'rejected',
 benchmark:'controlled-blocked-fixture',modelInference:false,workerExecution:false,independentAcceptance:false,nativeChatGPTConnection:false,humanMergeRequired:true};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(checkReadiness(),null,2));
