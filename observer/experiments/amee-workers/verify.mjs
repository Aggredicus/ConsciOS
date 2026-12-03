import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadAmeePolicy} from '../../../scripts/amee-router.mjs';
import {sha256,evidencePayload,admitReviewedRegistry,prepareWorkerJobs,validateWorkerResult} from '../../../scripts/amee-worker-jobs.mjs';
import {sandboxRunArgs,verifyJobIdentity} from '../../../scripts/amee-local-worker.mjs';

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'amee-jobs-test-'));
const root=path.join(temp,'repo'),artifacts=path.join(temp,'evidence');
const put=(file,bytes)=>{const p=path.join(root,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes)};
const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
try{
  fs.mkdirSync(root);fs.mkdirSync(artifacts);
  for(const f of ['agents/OWNERSHIP.yaml','governance/path-policy.json','CONSCIOS_CHARTER.md','WELFARE_PROTOCOL.md','SCIENTIFIC_METHOD.md','agents/self-model.agent.yaml','agents/metacognition.agent.yaml'])put(f,fs.readFileSync(f));
  put('interfaces/contract.md','shared interface');
  put('cognition/self-model/v0.mjs','// self source\n');
  put('cognition/metacognition/v0.mjs','// metacognition source\n');
  put('runtime/private.mjs','secret fixture');
  git('init','-q');git('add','.');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
  const commit=git('rev-parse','HEAD'),agents=loadAmeePolicy(root).agents;
  const request={task:'Synthetic test',originRole:'SelfModel',
    paths:['cognition/self-model/v0.mjs','cognition/metacognition/v0.mjs'],skills:['general-engineering'],
    selection:{benchmarkSuite:'fixture-suite',budget:{memoryMiB:256,tokens:1000,milliseconds:10000}}};
  const profiles=['SelfModel','Metacognition'].map(role=>({id:'profile-'+role,role,providerId:'fixture',modelId:'fixture-model',
    modelRevision:'rev1',configurationRevision:'cfg1',execution:'local',skills:['general-engineering'],
    estimate:{memoryMiB:128,tokens:100,milliseconds:2000}}));
  const evidence=profiles.map(p=>({id:'E-'+p.role,profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,
    modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,skill:p.skills[0],suite:'fixture-suite',
    sourceCommit:commit,artifactSha256:'a'.repeat(64),trials:5,passed:5,kind:'fixture'}));
  const registry={version:1,profiles,evidence};
  const report=prepareWorkerJobs(request,registry,{root,simulation:true});
  assert.equal(report.jobs.length,2);
  assert.ok(report.jobs.every(j=>!JSON.stringify(j).includes('secret fixture')));
  for(const job of report.jobs){
    verifyJobIdentity(job);
    const other=job.role==='SelfModel'?'metacognition':'self-model';
    assert.ok(!job.files.some(f=>f.path.startsWith('cognition/'+other+'/')));
    const output=execFileSync(process.execPath,['development/amee-fixture/worker.mjs'],{
      input:JSON.stringify(job),timeout:3000,maxBuffer:2*1024*1024});
    const result=JSON.parse(output),candidate=validateWorkerResult(job,result);
    assert.equal(candidate.status,'candidate-only');
    assert.equal(candidate.changes.length,1);
    assert.equal(candidate.mergeAuthorized,false);
    assert.equal(candidate.acceptance,'not-run');
    assert.throws(()=>validateWorkerResult(job,{...result,role:'Memory'}),/envelope/);
    assert.throws(()=>validateWorkerResult(job,{...result,jobId:'wrong'}),/envelope/);
    assert.throws(()=>validateWorkerResult(job,{...result,changes:[{...result.changes[0],path:'agents/OWNERSHIP.yaml'}]}),/scope/);
    assert.throws(()=>validateWorkerResult(job,{...result,changes:[{...result.changes[0],baseSha256:null}]}),/stale/);
    assert.throws(()=>validateWorkerResult(job,{...result,changes:[{...result.changes[0],text:'x'.repeat(512*1024+1)}]}),/oversized/);
    assert.throws(()=>validateWorkerResult(job,{...result,changes:[{...result.changes[0],text:'bad\0text'}]}),/Invalid/);
    assert.throws(()=>validateWorkerResult(job,{...result,acceptance:true}),/envelope/);
    assert.throws(()=>verifyJobIdentity({...job,task:'tampered'}),/digest/);
    const args=sandboxRunArgs(job,{imageId:'sha256:'+'a'.repeat(64),name:'amee-'+'b'.repeat(32)});
    for(const flag of ['--network=none','--read-only','--cap-drop=ALL','--pull=never','--memory=128m','--memory-swap=128m','--pids-limit=64','--cpus=1','--user=65534:65534'])assert.ok(args.includes(flag),flag);
    assert.ok(!args.some(x=>x==='-v'||x.startsWith('--mount')||x.startsWith('--privileged')));
    assert.throws(()=>sandboxRunArgs(job,{imageId:'latest',name:'amee-'+'b'.repeat(32)}),/immutable/);
  }
  assert.equal(prepareWorkerJobs({...request,maxExperts:1},registry,{root,simulation:true}).jobs.length,0);
  assert.equal(prepareWorkerJobs({...request,paths:['agents/OWNERSHIP.yaml']},registry,{root,simulation:true}).jobs.length,0);
  assert.throws(()=>prepareWorkerJobs(request,registry,{root}),/trust configuration/);

  // Synthetic review signatures exercise the real cryptographic verification;
  // they are not measurements and never enter a committed real registry.
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const reviewed=evidence.map(e=>{
    const keys=['profileId','role','providerId','modelId','modelRevision','configurationRevision','skill','suite','sourceCommit'];
    const artifact={version:1,...Object.fromEntries(keys.map(k=>[k,e[k]])),trials:Array.from({length:5},(_,i)=>({id:'trial-'+i,passed:true}))};
    const bytes=Buffer.from(JSON.stringify(artifact));fs.writeFileSync(path.join(artifacts,e.id+'.json'),bytes);
    return {...e,kind:'reviewed',artifactSha256:sha256(bytes)};
  });
  const attested={...registry,evidence:reviewed};
  const evidenceTrust={trustAnchors:{observer:publicKey.export({type:'spki',format:'pem'})},artifactRoot:artifacts,
    attestations:reviewed.map(e=>({evidenceId:e.id,reviewerId:'observer',signature:crypto.sign(null,evidencePayload(e),privateKey).toString('base64'),artifactPath:e.id+'.json'}))};
  assert.equal(admitReviewedRegistry(attested,{agents,...evidenceTrust}).evidence.length,2);
  const real=prepareWorkerJobs(request,attested,{root,evidenceTrust});
  assert.equal(real.jobs.length,2);
  assert.throws(()=>verifyJobIdentity(real.jobs[0]),/fixture jobs/);
  assert.throws(()=>prepareWorkerJobs(request,{...attested,evidence:[{...reviewed[0],passed:4},reviewed[1]]},{root,evidenceTrust}),/signature mismatch/);
  assert.throws(()=>admitReviewedRegistry(attested,{agents,...evidenceTrust,trustAnchors:{}}),/trusted attestation/);
  fs.appendFileSync(path.join(artifacts,reviewed[0].id+'.json'),' ');
  assert.throws(()=>admitReviewedRegistry(attested,{agents,...evidenceTrust}),/digest mismatch/);
  assert.equal(fs.readFileSync(path.join(root,'cognition/self-model/v0.mjs'),'utf8'),'// self source\n');
  console.log('AMEE worker job composition, signed evidence, scope validation, fixture process and sandbox command controls passed.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
