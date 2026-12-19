import assert from 'node:assert/strict';
import {startEngineeringStudio} from '../../../scripts/run-amee-studio.mjs';
const {server,origin,sourceCommit}=await startEngineeringStudio({port:0});
try{
 const response=await fetch(origin);assert.equal(response.status,200);
 assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 const page=await response.text(),token=page.match(/const token="([a-f0-9]{64})"/)?.[1];assert.ok(token);
 const call=(name,args={},extra={})=>fetch(origin+'/rpc',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-AMEE-Token':token,...extra},body:JSON.stringify({name,args})});
 const st=await call('conscios_status');assert.equal(st.status,200);const s=(await st.json()).result;assert.equal(s.sourceCommit,sourceCommit);assert.equal(s.tools.length,10);assert.equal(s.workerDispatch,false);
 const p=await call('amee_plan',{sourceCommit,request:{task:'Probe Executive ownership',originRole:'Executive',paths:['cognition/executive/v0.mjs']}});assert.equal(p.status,200);assert.equal((await p.json()).result.plan.status,'planned');
 const c=await call('conscios_cognize',{observations:['Test observation']});assert.equal(c.status,200);assert.equal((await c.json()).result.stages.length,11);
 const negatives=[await call('conscios_status',{}, {Origin:'https://untrusted.invalid'}),await call('conscios_status',{}, {'X-AMEE-Token':'bad'}),await call('merge'),await call('amee_plan',{sourceCommit:'0'.repeat(40),request:{task:'stale',originRole:'Executive',paths:['cognition/executive/v0.mjs']}}),await fetch(origin+'/.git/config'),await fetch(origin+'/README.md')];
 assert.deepEqual(negatives.map(x=>x.status),[403,403,400,422,404,404]);for(const res of negatives)await res.text();
 console.log('AMEE_ENGINEERING_STUDIO_RECEIPT '+JSON.stringify({sourceCommit,transport:'actual loopback HTTP to local MCP subprocess',successfulOperations:3,negativeControls:6,publicListener:false,modelInference:false,workerExecution:false}));
}finally{await new Promise(ok=>server.close(ok))}
