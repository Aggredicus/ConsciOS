import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sha256,validateWorkerResult} from './amee-worker-jobs.mjs';
import {verifyScopedJob} from './amee-dispatch.mjs';

const fail=message=>{throw new Error(message)};
const maxOutput=2*1024*1024;
const maxInput=8*1024*1024;
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;

export function verifyJobIdentity(job){
  if(!job||typeof job!=='object'||typeof job.jobId!=='string')fail('Invalid job');
  const {jobId,...body}=job;
  if(jobId!=='JOB-'+sha256(JSON.stringify(body)))fail('Worker job digest mismatch');
  if(job.version!==1||job.mode!=='fixture-simulation')fail('Only fixture jobs may execute in v0.4');
  if(!integer(job.limits?.memoryMiB,32,8192)||!integer(job.limits?.milliseconds,1,120000)||
     !integer(job.limits?.tokens,1,1000000)||job.limits?.maxResultBytes!==maxOutput)fail('Worker resource limits outside sandbox policy');
  if(Buffer.byteLength(JSON.stringify(job))>maxInput)fail('Worker job exceeds input cap');
}

// Pure command construction, with no mount of the repository, credentials,
// Docker socket, sibling context, or output directory.
export function sandboxRunArgs(job,{imageId,name}){
  verifyJobIdentity(job);
  return containerArgs(job,{imageId,name});
}
function containerArgs(job,{imageId,name}){
  if(!/^sha256:[a-f0-9]{64}$/.test(imageId)||!/^amee-[a-f0-9]{32}$/.test(name))fail('Invalid immutable image ID or container name');
  return ['run','--rm','-i','--name',name,'--pull=never','--network=none',
    '--read-only','--log-driver=none','--no-healthcheck','--cap-drop=ALL','--security-opt=no-new-privileges=true',
    '--user=65534:65534','--ipc=none','--pids-limit=64','--cpus=1',
    '--memory='+job.limits.memoryMiB+'m','--memory-swap='+job.limits.memoryMiB+'m',
    '--ulimit=nofile=256:256','--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m',
    '--entrypoint=/amee-worker',imageId];
}

// Trusted local coordinator invokes a pinned, preinstalled fixture image.
// The Docker daemon and image are operator-controlled trust boundaries.
// No registry pull, no remote daemon, no arbitrary command, no live model.
export function runLocalFixture(job,options={}){
  verifyJobIdentity(job);
  const {raw,durationMs,imageId}=runContainer(job,options);
  const result=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(raw));
  return {...validateWorkerResult(job,result),execution:{kind:'rootless-container-fixture',imageId,durationMs,tokensMeasured:false,acceptanceTestsRun:false}};
}

function runContainer(job,{dockerBinary,socketPath,imageId}={}){
  if(process.platform!=='linux')fail('Rootless Docker worker runner requires Linux');
  if(typeof dockerBinary!=='string'||!path.isAbsolute(dockerBinary)||
     !fs.statSync(dockerBinary).isFile())fail('Explicit trusted Docker binary required');
  if(typeof socketPath!=='string'||!path.isAbsolute(socketPath)||
     !fs.lstatSync(socketPath).isSocket()||fs.lstatSync(socketPath).uid!==process.getuid())
    fail('Explicit user-owned local Docker Unix socket required');
  const socket=fs.realpathSync(socketPath);
  if(!/^sha256:[a-f0-9]{64}$/.test(imageId))fail('Immutable local image ID required');
  const config=fs.mkdtempSync(path.join(os.tmpdir(),'amee-docker-config-'));
  const name='amee-'+crypto.randomBytes(16).toString('hex');
  const prefix=['--config',config,'--host','unix://'+socket];
  const env={PATH:'/usr/bin:/bin',HOME:config};
  const call=(args,options={})=>execFileSync(dockerBinary,[...prefix,...args],{
    env,timeout:10000,maxBuffer:maxOutput,killSignal:'SIGKILL',stdio:['pipe','pipe','pipe'],...options});
  let attempted=false;
  try{
    const daemon=JSON.parse(call(['info','--format','{{json .}}']).toString('utf8'));
    const security=daemon.SecurityOptions;
    if(daemon.CgroupVersion!=='2'||!['MemoryLimit','SwapLimit','CpuCfsQuota','PidsLimit'].every(k=>daemon[k]===true))
      fail('Rootless cgroup v2 memory, swap, CPU and PID enforcement required');
    if(!Array.isArray(security)||!security.some(x=>typeof x==='string'&&x.split(',').includes('name=rootless'))||
       !security.some(x=>typeof x==='string'&&x.split(',').includes('name=seccomp')))
      fail('Rootless Docker with seccomp required; no fallback');
    const info=JSON.parse(call(['image','inspect',imageId]).toString('utf8'));
    if(info.length!==1||info[0].Id!==imageId||info[0].Os!=='linux'||
       Object.keys(info[0].Config?.Volumes??{}).length||
       info[0].Config?.Healthcheck?.Test?.some(x=>x!=='NONE'))
      fail('Unexpected local image identity, volumes or healthcheck');
    attempted=true;
    const started=performance.now();
    const raw=call(containerArgs(job,{imageId,name}),{
      input:Buffer.from(JSON.stringify(job),'utf8'),timeout:job.limits.milliseconds,maxBuffer:maxOutput});
    const durationMs=Math.round(performance.now()-started);
    if(raw.length>maxOutput)fail('Worker output exceeds limit');
    return {raw,durationMs,imageId};
  }finally{
    // Even when a client times out, terminate any corresponding container.
    // Failure to confirm cleanup is an execution failure, not a success.
    try{
      if(attempted){
        const running=call(['ps','-aq','--filter','name=^/'+name+'$']).toString('utf8').trim();
        if(running)call(['rm','-f',name]);
        if(call(['ps','-aq','--filter','name=^/'+name+'$']).toString('utf8').trim())fail('Worker container cleanup not confirmed');
      }
    }finally{fs.rmSync(config,{recursive:true,force:true})}
  }
}

const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function verifyModelApproval(job,{imageId,approval}={}){
  verifyScopedJob(job);
  if(job.mode!=='reviewed-proposal'||!/^sha256:[a-f0-9]{64}$/.test(job.expert.modelRevision))fail('Reviewed digest-pinned model job required');
  if(!/^sha256:[a-f0-9]{64}$/.test(imageId)||
     !exact(approval,['jobId','imageId','configurationSha256','isolationSmokeTestSha256','allowProposalInference'])||
     approval.jobId!==job.jobId||approval.imageId!==imageId||
     !/^[a-f0-9]{64}$/.test(approval.configurationSha256)||!/^[a-f0-9]{64}$/.test(approval.isolationSmokeTestSha256)||
     approval.allowProposalInference!==true)fail('Explicit local operator model approval and isolation attestation required');
  // This is a trusted-operator assertion, not a verification of smoke-test
  // evidence or authorization derived from a remote ticket.
}
export function validateModelEnvelope(job,envelope,options){
  verifyModelApproval(job,options);
  if(!exact(envelope,['result','telemetry']))fail('Invalid model envelope');
  const t=envelope.telemetry;
  if(!exact(t,['promptTokens','completionTokens','totalTokens','modelSha256','configurationSha256','accounting'])||
    !integer(t.promptTokens,1,job.limits.tokens)||!integer(t.completionTokens,0,job.limits.tokens)||
    t.totalTokens!==t.promptTokens+t.completionTokens||t.totalTokens>job.limits.tokens||
    'sha256:'+t.modelSha256!==job.expert.modelRevision||t.configurationSha256!==options.approval.configurationSha256||
    t.accounting!=='trusted-local-tokenizer-and-backend')fail('Model token accounting or artifact identity mismatch');
  return {...validateWorkerResult(job,envelope.result),telemetry:t};
}
export function runLocalModel(job,options={}){
  verifyModelApproval(job,options);
  const {raw,durationMs,imageId}=runContainer(job,options);
  const envelope=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(raw));
  return {...validateModelEnvelope(job,envelope,options),execution:{kind:'rootless-container-model-proposal',imageId,
    durationMs,tokensMeasuredBy:'trusted-image-backend',acceptanceTestsRun:false}};
}

// Low-level trusted coordinator primitive; acceptance policy and signed suite
// verification are performed by amee-acceptance.mjs before invocation.
// This is not an exposed remote service or a shell command interface.
export function runLocalAcceptanceCase(payload,options={}){
  if(!exact(payload,['version','targetPath','exportName','files','input','limits'])||
    payload.version!==1||typeof payload.targetPath!=='string'||!payload.targetPath.endsWith('.mjs')||
    typeof payload.exportName!=='string'||!/^[A-Za-z_$][A-Za-z0-9_$]{0,127}$/.test(payload.exportName)||
    !Array.isArray(payload.files)||!exact(payload.limits,['memoryMiB','milliseconds'])||
    !integer(payload.limits.memoryMiB,32,8192)||!integer(payload.limits.milliseconds,1,30000)||
    Buffer.byteLength(JSON.stringify(payload))>maxInput)fail('Invalid acceptance case payload');
  return runContainer(payload,options).raw;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [jobFile,dockerBinary,socketPath,imageId,approvalFile,...rest]=process.argv.slice(2);
  if(!jobFile||!dockerBinary||!socketPath||!imageId||rest.length)
    fail('Usage: node scripts/amee-local-worker.mjs job.json /absolute/docker /absolute/socket sha256:... [local-approval.json]');
  const stat=fs.statSync(jobFile);
  if(!stat.isFile()||stat.size>maxInput)fail('Invalid job input file');
  const job=JSON.parse(fs.readFileSync(jobFile,'utf8'));
  const result=approvalFile?runLocalModel(job,{dockerBinary,socketPath,imageId,approval:JSON.parse(fs.readFileSync(approvalFile,'utf8'))}):runLocalFixture(job,{dockerBinary,socketPath,imageId});
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
