import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {prepareWorkerJobs,validateWorkerResult} from '../../../scripts/amee-worker-jobs.mjs';
import {buildAmeeStudio} from '../../../scripts/amee-studio-observation.mjs';

const root=process.cwd(),temp=fs.mkdtempSync(path.join(os.tmpdir(),'amee-studio-'));
try{
  const topology=buildAmeeStudio({root});
  assert.equal(topology.roles.length,14);
  assert.equal(topology.status,'no-run-imported');
  assert.ok(topology.roles.every(r=>!r.jobId&&r.assignment==='unassigned'));
  const request={task:'PRIVATE_TASK_SENTINEL',originRole:'SelfModel',paths:['cognition/self-model/v0.mjs','cognition/metacognition/v0.mjs'],skills:['PRIVATE_SKILL'],selection:{benchmarkSuite:'fixture-suite',budget:{memoryMiB:256,tokens:1000,milliseconds:10000}}};
  const profiles=['SelfModel','Metacognition'].map(role=>({id:'private-profile-'+role,role,providerId:'private-provider',modelId:'PRIVATE_MODEL_SENTINEL',modelRevision:'rev1',configurationRevision:'cfg1',execution:'local',skills:['PRIVATE_SKILL'],estimate:{memoryMiB:128,tokens:100,milliseconds:2000}}));
  const evidence=profiles.map(p=>({id:'E-'+p.role,profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,skill:p.skills[0],suite:'fixture-suite',sourceCommit:topology.topologyCommit,artifactSha256:'a'.repeat(64),trials:5,passed:5,kind:'fixture'}));
  const registry={version:1,profiles,evidence},jobs=prepareWorkerJobs(request,registry,{root,simulation:true});
  assert.equal(jobs.jobs.length,2);
  const job=jobs.jobs[0],a=job.assignedPaths[0],file=job.files.find(f=>f.path===a.path);
  const candidate=validateWorkerResult(job,{version:1,jobId:job.jobId,role:job.role,sourceCommit:job.sourceCommit,summary:'PRIVATE_SUMMARY_SENTINEL',changes:[{path:a.path,baseSha256:a.baseSha256,text:file.text+'\n// PRIVATE_CHANGE_SENTINEL\n'}]});
  const observation=buildAmeeStudio({root,jobSet:jobs,candidates:[candidate]});
  assert.equal(observation.status,'jobs-prepared');
  assert.equal(observation.evidenceMode,'fixture-simulation');
  assert.equal(observation.roles.filter(r=>r.jobId).length,2);
  assert.equal(observation.roles.filter(r=>r.candidate).length,1);
  assert.equal(observation.roles.find(r=>r.candidate).candidate.acceptance,'not-run');
  const serialized=JSON.stringify(observation);
  for(const secret of ['PRIVATE_TASK_SENTINEL','PRIVATE_MODEL_SENTINEL','PRIVATE_SKILL','PRIVATE_SUMMARY_SENTINEL','PRIVATE_CHANGE_SENTINEL',a.path,'private-provider'])assert.ok(!serialized.includes(secret),secret);
  assert.throws(()=>buildAmeeStudio({root,jobSet:{...jobs,sourceCommit:'0'.repeat(40)}}),/commit/);
  assert.throws(()=>buildAmeeStudio({root,jobSet:{...jobs,policyHashes:{}}}),/policy/);
  assert.throws(()=>buildAmeeStudio({root,jobSet:jobs,candidates:[{...candidate,changes:[{...candidate.changes[0],proposedSha256:'0'.repeat(64)}]}]}),/digest/);
  assert.throws(()=>buildAmeeStudio({root,jobSet:jobs,candidates:[{...candidate,acceptance:'passed'}]}),/candidate/);
  const blocked=buildAmeeStudio({root,jobSet:prepareWorkerJobs({...request,maxExperts:1},registry,{root,simulation:true})});
  assert.equal(blocked.status,'blocked');
  assert.ok(blocked.roles.every(r=>!r.jobId));
  const write=(name,data)=>{const p=path.join(temp,name);fs.writeFileSync(p,JSON.stringify(data));return p};
  const graph=write('graph.json',{nodes:[],edges:[]}),jobFile=write('jobs.json',jobs),candidateFile=write('candidate.json',candidate),out=path.join(temp,'index.html');
  execFileSync(process.execPath,['scripts/self-model-studio-bundle.mjs','--data',graph,'--amee-jobs',jobFile,'--amee-candidate',candidateFile,'--out',out],{stdio:'pipe'});
  const html=fs.readFileSync(out,'utf8');
  assert.ok(!html.includes('PRIVATE_TASK_SENTINEL'));
  assert.ok(!html.includes('PRIVATE_CHANGE_SENTINEL'));
  const payload=html.match(/<script id="amee-data" type="application\/json">([^]*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(payload),observation);
  const script=[...html.matchAll(/<script>([^]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const allowedRoles=new Set'));
  assert.ok(script);
  // A minimal DOM harness exercises the actual bundled dashboard script.
  class Node{
    constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};this.textContent='';this.listeners={}}
    append(...nodes){this.children.push(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    setAttribute(k,v){this.attributes[k]=v}
    addEventListener(k,v){this.listeners[k]=v}
    showModal(){this.open=true}
    close(){this.open=false}
    click(){this.onclick?.()}
  }
  const ids=new Map();
  const get=id=>{if(!ids.has(id))ids.set(id,new Node(id));return ids.get(id)};
  get('amee-data').textContent=payload;
  const context={document:{getElementById:get,createElement:tag=>new Node(tag),createElementNS:(_,tag)=>new Node(tag)},console};
  vm.runInNewContext(script.split('// AMEE dashboard isolated closure')[1],context);
  get('ameeOpen').click();
  assert.equal(get('ameeDialog').open,true);
  assert.match(get('ameeNotice').textContent,/SYNTHETIC FIXTURE/);
  assert.equal(get('ameeRoles').children.length,14);
  assert.ok(get('ameeGraph').children.length>14);
  assert.equal(get('ameeMetrics').children.length,5);
  get('ameeRoles').children.find(b=>b.dataset.role==='SelfModel').click();
  assert.equal(get('ameeInspector').children[0].textContent,'SelfModel');
  const bad={...observation,rawSecret:'PRIVATE_TASK_SENTINEL'};
  await get('ameeFile').onchange({target:{files:[{size:100,text:async()=>JSON.stringify(bad)}]}});
  assert.match(get('ameeNotice').textContent,/Import rejected/);
  await get('ameeFile').onchange({target:{files:[{size:100,text:async()=>JSON.stringify(topology)}]}});
  assert.match(get('ameeNotice').textContent,/No run imported/);
  await get('ameeFile').onchange({target:{files:[{size:100,text:async()=>JSON.stringify(blocked)}]}});
  assert.match(get('ameeNotice').textContent,/Blocked proposal/);
  get('ameeReset').click();assert.match(get('ameeNotice').textContent,/SYNTHETIC FIXTURE/);
  get('ameeClose').click();assert.equal(get('ameeDialog').open,false);
  console.log('AMEE Studio projection, redaction, commit binding, offline bundling and dashboard interaction controls passed.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
