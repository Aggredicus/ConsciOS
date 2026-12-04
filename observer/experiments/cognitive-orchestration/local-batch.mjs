import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {status} from '../../../scripts/conscios-control-plane.mjs';
import {privateDestination,writeArtifact} from '../../../scripts/development-landscape-integrity.mjs';
import {sha256,evidencePayload} from '../../../scripts/amee-worker-jobs.mjs';
import {prepareLocalBatch,preflightBatch,runLocalBatch,readOperatorBytes} from '../../../scripts/amee-cognitive-local-batch.mjs';

const {sourceCommit}=status();
const roles=['Counterfactual','Executive'];
const input={sourceCommit,request:{task:'Synthetic local batch preflight',originRole:'Executive',paths:['cognition/executive/v0.mjs','cognition/counterfactual/v0.mjs'],skills:['general-engineering']},frames:[[]],capacity:1,consultationBudget:0};
const selection={benchmarkSuite:'local-batch-fixture',budget:{memoryMiB:256,tokens:1000,milliseconds:10000}};
const profiles=roles.map(role=>({id:'fixture-'+role,role,providerId:'fixture',modelId:'fixture-model',modelRevision:'sha256:'+'b'.repeat(64),configurationRevision:'fixture-cfg',execution:'local',skills:['general-engineering'],estimate:{memoryMiB:128,tokens:100,milliseconds:1000}}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'amee-batch-test-'));
try{
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
 const evidence=profiles.map(p=>{
  const artifact={version:1,profileId:p.id,role:p.role,providerId:p.providerId,modelId:p.modelId,modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,skill:'general-engineering',suite:selection.benchmarkSuite,sourceCommit,trials:Array.from({length:5},(_,i)=>({id:'trial-'+i,passed:true}))};
  const bytes=Buffer.from(JSON.stringify(artifact));
  const id='E-'+p.role;
  fs.writeFileSync(path.join(dir,id+'.json'),bytes,{mode:0o600});
  const {version,trials,...identity}=artifact;
  return {...identity,id,artifactSha256:sha256(bytes),trials:5,passed:5,kind:'reviewed'};
 });
 // Synthetic keys and artifacts test verification; not real expert measurements.
 const registry={version:1,profiles,evidence};
 const evidenceTrust={trustAnchors:{fixture:publicKey.export({type:'spki',format:'pem'})},artifactRoot:dir,attestations:evidence.map(e=>({evidenceId:e.id,reviewerId:'fixture',signature:crypto.sign(null,evidencePayload(e),privateKey).toString('base64'),artifactPath:e.id+'.json'}))};
 const config={input,selection,registry,evidenceTrust};
 const prepared=prepareLocalBatch(config);
 assert.deepEqual(prepared.jobSet.jobs.map(j=>j.role).sort(),roles);
 assert.ok(prepared.jobSet.jobs.every(j=>j.mode==='reviewed-proposal'));
 assert.throws(()=>prepareLocalBatch({...config,simulation:true}),/Invalid operator/);
 assert.throws(()=>prepareLocalBatch({...config,evidenceTrust:{...evidenceTrust,trustAnchors:{}}}),/trusted attestation/);
 if(process.platform==='linux'){
  const smokeTestFile=path.join(dir,'smoke.txt'),bytes=Buffer.from('Synthetic isolation evidence; not a real smoke test');
  fs.writeFileSync(smokeTestFile,bytes,{mode:0o600});
  assert.deepEqual(readOperatorBytes(smokeTestFile),bytes);
  // Independent Codex regression: owner-only inputs in another worktree must fail.
  const other=path.join(dir,'other-repo');
  fs.mkdirSync(other,{mode:0o700});
  execFileSync('git',['init','-q',other]);
  const nested=path.join(other,'private');
  fs.mkdirSync(nested,{mode:0o700});
  const unsafe=path.join(nested,'operator.json');
  fs.writeFileSync(unsafe,'{}',{mode:0o600});
  assert.throws(()=>readOperatorBytes(unsafe),/outside any Git worktree/);
  const unsafeOutput=path.join(nested,'new-output.json');
  const assertPrivateOutputRejected=output=>{
   assert.throws(()=>privateDestination(output),/outside any Git worktree/);
   assert.throws(()=>writeArtifact(output,{private:true},{privateOutput:true}),/outside any Git worktree/);
   assert.equal(fs.existsSync(output),false);
  };
  assertPrivateOutputRejected(unsafeOutput);
  const ceiling=process.env.GIT_CEILING_DIRECTORIES;
  try{
   for(const ceilingDir of [other,nested]){
    process.env.GIT_CEILING_DIRECTORIES=ceilingDir;
    assert.throws(()=>readOperatorBytes(unsafe),/outside any Git worktree/);
    assertPrivateOutputRejected(unsafeOutput);
   }
  }finally{if(ceiling===undefined)delete process.env.GIT_CEILING_DIRECTORIES;else process.env.GIT_CEILING_DIRECTORIES=ceiling}
  const linked=path.join(dir,'linked-worktree');
  fs.mkdirSync(linked,{mode:0o700});
  fs.writeFileSync(path.join(linked,'.git'),'gitdir: '+path.join(other,'.git')+'\n');
  const linkedInput=path.join(linked,'operator.json');
  fs.writeFileSync(linkedInput,'{}',{mode:0o600});
  assert.throws(()=>readOperatorBytes(linkedInput),/outside any Git worktree/);
  const bare=path.join(dir,'bare-repo');
  execFileSync('git',['init','--bare','-q',bare]);
  fs.chmodSync(bare,0o700);
  const bareInput=path.join(bare,'operator.json');
  fs.writeFileSync(bareInput,'{}',{mode:0o600});
  assert.throws(()=>readOperatorBytes(bareInput),/outside any Git worktree/);
  assertPrivateOutputRejected(path.join(linked,'new-output.json'));
  assertPrivateOutputRejected(path.join(bare,'new-output.json'));
  const safeOutput=path.join(dir,'safe-output.json');
  writeArtifact(safeOutput,{private:true},{privateOutput:true});
  assert.equal(JSON.parse(readOperatorBytes(safeOutput)).private,true);
  assert.equal(fs.statSync(safeOutput).mode&0o777,0o600);
  assert.throws(()=>writeArtifact(safeOutput,{private:false},{privateOutput:true}),/new file/);
  // A repository marker appearing during serialization must prevent publication.
  const changed=path.join(dir,'changed-output-parent');
  fs.mkdirSync(changed,{mode:0o700});
  const changedOutput=path.join(changed,'output.json');
  assert.throws(()=>writeArtifact(changedOutput,{toJSON(){
   fs.mkdirSync(path.join(changed,'.git'));
   return {private:true};
  }},{privateOutput:true}),/outside any Git worktree/);
  assert.equal(fs.existsSync(changedOutput),false);
  assert.deepEqual(fs.readdirSync(changed),['.git']);
  const execution={dockerBinary:path.join(dir,'nonexistent-docker'),socketPath:path.join(dir,'nonexistent-socket'),approvals:prepared.jobSet.jobs.map(j=>({approval:{jobId:j.jobId,imageId:'sha256:'+'c'.repeat(64),configurationSha256:'d'.repeat(64),isolationSmokeTestSha256:sha256(bytes),allowProposalInference:true},smokeTestFile}))};
  const work=preflightBatch(prepared,execution);
  assert.equal(work.length,2);
  assert.deepEqual(work.map(x=>x.job.jobId),prepared.jobSet.jobs.map(j=>j.jobId));
  assert.throws(()=>preflightBatch(prepared,{...execution,approvals:execution.approvals.slice(1)}),/approval per job/);
  assert.throws(()=>preflightBatch(prepared,{...execution,approvals:[execution.approvals[0],execution.approvals[0]]}),/Duplicate/);
  const bad={...execution,approvals:execution.approvals.map((a,i)=>i? a:{...a,approval:{...a.approval,allowProposalInference:false}})};
  assert.throws(()=>runLocalBatch(config,bad),/operator model approval/);
  assert.throws(()=>preflightBatch({...prepared,deliberation:{...prepared.deliberation,mandatoryRoles:['Executive']}},execution),/Incomplete mandatory/);
  const symlink=path.join(dir,'symlink');fs.symlinkSync(smokeTestFile,symlink);
  assert.throws(()=>readOperatorBytes(symlink));
  fs.chmodSync(smokeTestFile,0o644);assert.throws(()=>readOperatorBytes(smokeTestFile),/Invalid private/);fs.chmodSync(smokeTestFile,0o600);
  fs.appendFileSync(smokeTestFile,'tampered');assert.throws(()=>preflightBatch(prepared,execution),/digest mismatch/);
  fs.writeFileSync(smokeTestFile,bytes,{mode:0o600});
  // Nonexistent Docker/socket: no actual model/container is executed.
  const halted=runLocalBatch(config,execution);
  assert.equal(halted.status,'halted');assert.equal(halted.completed,0);
  assert.equal(halted.planned,2);assert.equal(halted.independentAcceptance,'not-run');
  assert.equal(halted.mergeAuthorized,false);assert.equal(halted.benchmarkAdmission,false);
 }
 console.log('Local cognitive batch: signed synthetic evidence, mandatory team, exact approvals, private artifact and cross-worktree checks and fail-closed unavailable worker passed.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
