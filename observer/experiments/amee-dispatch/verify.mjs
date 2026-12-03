import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {sha256} from '../../../scripts/amee-worker-jobs.mjs';
import {verifyScopedJob,createJobDispatch,receiveJobDispatch,createResultDispatch,receiveResultDispatch,readDispatchEnvelope} from '../../../scripts/amee-dispatch.mjs';
import {dispatchCLI} from '../../../scripts/amee-dispatch-cli.mjs';
import {verifyModelApproval,validateModelEnvelope} from '../../../scripts/amee-local-worker.mjs';

const root=fs.mkdtempSync(path.join(os.tmpdir(),'amee-dispatch-test-'));
try{
  const workerReplay=path.join(root,'worker'),coordinatorReplay=path.join(root,'coordinator');
  fs.mkdirSync(workerReplay,{mode:0o700});fs.mkdirSync(coordinatorReplay,{mode:0o700});
  const key=()=>{const k=crypto.generateKeyPairSync('ed25519');return {private:k.privateKey.export({type:'pkcs8',format:'pem'}),public:k.publicKey.export({type:'spki',format:'pem'})}};
  const coordinator=key(),worker=key(),unknown=key(),encryptionKey=crypto.randomBytes(32),now=1700000000000;
  const original='// scoped implementation\n',file='cognition/self-model/v0.mjs';
  const expert={profileId:'local-self',providerId:'gguf-local',modelId:'test-model',modelRevision:'sha256:'+'a'.repeat(64),configurationRevision:'v1'};
  const body={version:1,role:'SelfModel',sourceCommit:'b'.repeat(40),contextId:'CTX-'+'c'.repeat(16),task:'Private scoped task',
    expert,limits:{memoryMiB:128,tokens:100,milliseconds:1000,maxResultBytes:2*1024*1024},
    assignedPaths:[{path:file,baseSha256:sha256(original)}],files:[{path:file,sha256:sha256(original),text:original}],mode:'reviewed-proposal'};
  const makeJob=b=>({...b,jobId:'JOB-'+sha256(JSON.stringify(b))});
  const job=makeJob(body);
  verifyScopedJob(job);
  const send={sender:'coordinator',recipient:'worker-one',encryptionKey,signingKey:coordinator.private,now,ttl:60000};
  const receive={sender:'coordinator',recipient:'worker-one',encryptionKey,verificationKey:coordinator.public,now,
    allowedProfiles:[{role:'SelfModel',...expert}],replayDirectory:workerReplay};
  const envelope=createJobDispatch(job,send);
  assert.ok(!JSON.stringify(envelope).includes(original));
  assert.ok(!JSON.stringify(envelope).includes(body.task));
  const wire=path.join(root,'job.json');fs.writeFileSync(wire,JSON.stringify(envelope));
  assert.deepEqual(readDispatchEnvelope(wire),envelope);
  assert.throws(()=>receiveJobDispatch(envelope,{...receive,recipient:'other-worker'}),/peer/);
  assert.throws(()=>receiveJobDispatch(envelope,{...receive,verificationKey:unknown.public}),/signature/);
  assert.throws(()=>receiveJobDispatch(envelope,{...receive,encryptionKey:crypto.randomBytes(32)}));
  assert.throws(()=>receiveJobDispatch(envelope,{...receive,now:now+60000}),/expired/);
  assert.throws(()=>receiveJobDispatch(envelope,{...receive,allowedProfiles:[]}),/provisioned/);
  assert.throws(()=>receiveJobDispatch({...envelope,header:{...envelope.header,expiresAt:now+61000}},receive),/signature/);
  const ciphertext=Buffer.from(envelope.ciphertext,'base64');ciphertext[0]^=1;
  assert.throws(()=>receiveJobDispatch({...envelope,ciphertext:ciphertext.toString('base64')},receive),/signature/);
  const receipt=receiveJobDispatch(envelope,receive);
  assert.deepEqual(receipt.job,job);assert.equal(receipt.executionAuthorized,false);
  assert.throws(()=>receiveJobDispatch(envelope,receive),/replay/);
  assert.throws(()=>verifyScopedJob(makeJob({...body,files:[{...body.files[0],text:'tamper'}]})),/digest/);
  assert.throws(()=>verifyScopedJob(makeJob({...body,assignedPaths:[{path:'../outside',baseSha256:null}]})),/assigned/);
  const result={version:1,jobId:job.jobId,role:job.role,sourceCommit:job.sourceCommit,summary:'candidate',
    changes:[{path:file,baseSha256:sha256(original),text:original+'// proposed\n'}]};
  const replyOptions={sender:'worker-one',recipient:'coordinator',encryptionKey,signingKey:worker.private,now:now+1};
  const reply=createResultDispatch(receipt,result,replyOptions);
  const replyReceive={originalDispatch:envelope,job,sender:'worker-one',recipient:'coordinator',encryptionKey,
    verificationKey:worker.public,replayDirectory:coordinatorReplay,now:now+2};
  assert.throws(()=>receiveResultDispatch(reply,{...replyReceive,originalDispatch:createJobDispatch(job,send)}),/binding/);
  assert.throws(()=>receiveResultDispatch(reply,{...replyReceive,verificationKey:unknown.public}),/signature/);
  assert.throws(()=>createResultDispatch(receipt,{...result,changes:[{...result.changes[0],path:'agents/OWNERSHIP.yaml'}]},replyOptions),/scope/);
  assert.equal(receiveResultDispatch(reply,replyReceive).mergeAuthorized,false);
  assert.throws(()=>receiveResultDispatch(reply,replyReceive),/replay/);
  const imageId='sha256:'+'d'.repeat(64),configSha='e'.repeat(64);
  const options={imageId,approval:{jobId:job.jobId,imageId,configurationSha256:configSha,
    isolationSmokeTestSha256:'f'.repeat(64),allowProposalInference:true}};
  assert.throws(()=>verifyModelApproval(job,{imageId}),/approval/);
  assert.throws(()=>verifyModelApproval(job,{...options,approval:{...options.approval,jobId:'wrong'}}),/approval/);
  verifyModelApproval(job,options);
  const modelEnvelope={result,telemetry:{promptTokens:60,completionTokens:20,totalTokens:80,modelSha256:'a'.repeat(64),
    configurationSha256:configSha,accounting:'trusted-local-tokenizer-and-backend'}};
  assert.equal(validateModelEnvelope(job,modelEnvelope,options).acceptance,'not-run');
  assert.throws(()=>validateModelEnvelope(job,{...modelEnvelope,telemetry:{...modelEnvelope.telemetry,totalTokens:101}},options),/accounting/);
  assert.throws(()=>validateModelEnvelope(job,{...modelEnvelope,telemetry:{...modelEnvelope.telemetry,modelSha256:'x'}},options),/identity/);
  assert.throws(()=>validateModelEnvelope(job,{...modelEnvelope,telemetry:{...modelEnvelope.telemetry,configurationSha256:'x'}},options),/identity/);
  const write=(name,value)=>{const f=path.join(root,name);fs.writeFileSync(f,JSON.stringify(value),{mode:0o600});return f};
  const peerA=write('peer-a.json',{localId:'coordinator',peerId:'worker-one',encryptionKeyHex:encryptionKey.toString('hex'),
    privateKeyPem:coordinator.private,peerPublicKeyPem:worker.public,replayDirectory:coordinatorReplay});
  const peerB=write('peer-b.json',{localId:'worker-one',peerId:'coordinator',encryptionKeyHex:encryptionKey.toString('hex'),
    privateKeyPem:worker.private,peerPublicKeyPem:coordinator.public,replayDirectory:workerReplay,allowedProfiles:receive.allowedProfiles});
  const jobFile=write('job-input.json',job);
  const dispatched=write('cli-ticket.json',dispatchCLI(['send-job',jobFile,peerA]));
  const cliReceipt=write('cli-receipt.json',dispatchCLI(['receive-job',dispatched,peerB]));
  const candidateFile=write('cli-candidate.json',validateModelEnvelope(job,modelEnvelope,options));
  const returned=write('cli-result.json',dispatchCLI(['send-result',cliReceipt,candidateFile,peerB]));
  assert.equal(dispatchCLI(['receive-result',returned,dispatched,jobFile,peerA]).status,'candidate-only');
  execFileSync('python3',['-B','observer/experiments/amee-dispatch/verify-model.py'],{stdio:'inherit',timeout:10000});
  console.log('AMEE encrypted dispatch, peer authentication, durable replay rejection, model approval and telemetry controls passed.');
}finally{fs.rmSync(root,{recursive:true,force:true})}
