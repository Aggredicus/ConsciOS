import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {sha256,validateWorkerResult} from './amee-worker-jobs.mjs';

const fail=m=>{throw new Error(m)};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[0-9a-f]+$/.test(x);
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const MAX=8*1024*1024,MAX_WIRE=12*1024*1024,TTL=3600000;
const headerKeys=['version','kind','sender','recipient','ticketId','jobId','issuedAt','expiresAt'];
const expertKeys=['profileId','providerId','modelId','modelRevision','configurationRevision'];
const decoder=new TextDecoder('utf8',{fatal:true,ignoreBOM:true});
const textBytes=s=>{if(typeof s!=='string')fail('Expected text');const b=Buffer.from(s,'utf8');if(decoder.decode(b)!==s)fail('Invalid Unicode');return b};
const canonicalHeader=h=>Buffer.from(JSON.stringify(Object.fromEntries(headerKeys.map(k=>[k,h[k]]))));
const signatureBytes=(h,nonce,ciphertext,tag)=>Buffer.concat([Buffer.from('ConsciOS AMEE envelope v1\0'),canonicalHeader(h),nonce,ciphertext,tag]);
function strictB64(s,max){
  if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))fail('Invalid base64');
  const b=Buffer.from(s,'base64');if(b.length>max||b.toString('base64')!==s)fail('Invalid base64 encoding');return b;
}
function pairKey(key){
  if(!Buffer.isBuffer(key)||key.length!==32)fail('Pair-specific 256-bit encryption key required');
  return key;
}
function privateKey(k){const key=crypto.createPrivateKey(k);if(key.asymmetricKeyType!=='ed25519')fail('Ed25519 private key required');return key}
function publicKey(k){const key=crypto.createPublicKey(k);if(key.asymmetricKeyType!=='ed25519')fail('Ed25519 public key required');return key}
function verifyHeader(h,now){
  if(!exact(h,headerKeys)||h.version!==1||!['job','result'].includes(h.kind)||!id(h.sender)||!id(h.recipient)||h.sender===h.recipient||
    !hex(h.ticketId,32)||typeof h.jobId!=='string'||!/^JOB-[0-9a-f]{64}$/.test(h.jobId)||
    !integer(now,0,Number.MAX_SAFE_INTEGER)||!integer(h.issuedAt,0,now)||!integer(h.expiresAt,now+1,Number.MAX_SAFE_INTEGER)||
    h.expiresAt-h.issuedAt>TTL)fail('Invalid or expired dispatch header');
}
function seal(h,payload,{encryptionKey,signingKey,now}){
  verifyHeader(h,now);
  const bytes=Buffer.from(JSON.stringify(payload));if(bytes.length>MAX)fail('Dispatch payload exceeds limit');
  const nonce=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',pairKey(encryptionKey),nonce);
  cipher.setAAD(canonicalHeader(h));
  const ciphertext=Buffer.concat([cipher.update(bytes),cipher.final()]),tag=cipher.getAuthTag();
  const signature=crypto.sign(null,signatureBytes(h,nonce,ciphertext,tag),privateKey(signingKey));
  return {header:h,nonce:nonce.toString('base64'),ciphertext:ciphertext.toString('base64'),tag:tag.toString('base64'),signature:signature.toString('base64')};
}
function open(envelope,{sender,recipient,encryptionKey,verificationKey,now}){
  if(!exact(envelope,['header','nonce','ciphertext','tag','signature']))fail('Invalid dispatch envelope');
  const h=envelope.header;verifyHeader(h,now);
  if(h.sender!==sender||h.recipient!==recipient)fail('Dispatch peer mismatch');
  const nonce=strictB64(envelope.nonce,12),ciphertext=strictB64(envelope.ciphertext,MAX),
    tag=strictB64(envelope.tag,16),signature=strictB64(envelope.signature,64);
  if(nonce.length!==12||tag.length!==16||signature.length!==64||
    !crypto.verify(null,signatureBytes(h,nonce,ciphertext,tag),publicKey(verificationKey),signature))fail('Dispatch signature mismatch');
  const decipher=crypto.createDecipheriv('aes-256-gcm',pairKey(encryptionKey),nonce);
  decipher.setAAD(canonicalHeader(h));decipher.setAuthTag(tag);
  return {header:h,payload:JSON.parse(decoder.decode(Buffer.concat([decipher.update(ciphertext),decipher.final()])))};
}
export function readDispatchEnvelope(file){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>MAX_WIRE)fail('Invalid dispatch file');
  return JSON.parse(decoder.decode(fs.readFileSync(file)));
}
function safePath(p){
  return typeof p==='string'&&p.length<=512&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&s.toLowerCase()!=='.git'&&
    !/[\\:*?\[\]{}\x00-\x1f\x7f]/.test(s)&&s===s.trim()&&!s.endsWith('.'));
}
export function verifyScopedJob(job){
  if(!exact(job,['version','role','sourceCommit','contextId','task','expert','limits','assignedPaths','files','mode','jobId']))fail('Invalid scoped job');
  const {jobId,...body}=job;
  if(jobId!=='JOB-'+sha256(JSON.stringify(body))||job.version!==1||!id(job.role)||
    !hex(job.sourceCommit,40)||!/^CTX-[a-f0-9]{16}$/.test(job.contextId)||
    !['reviewed-proposal','fixture-simulation'].includes(job.mode)||typeof job.task!=='string'||!job.task.trim()||
    !exact(job.expert,expertKeys)||!expertKeys.every(k=>typeof job.expert[k]==='string'&&job.expert[k].length>0&&job.expert[k].length<=256)||
    !exact(job.limits,['memoryMiB','tokens','milliseconds','maxResultBytes'])||
    !integer(job.limits.memoryMiB,32,8192)||!integer(job.limits.tokens,1,1000000)||
    !integer(job.limits.milliseconds,1,120000)||job.limits.maxResultBytes!==2*1024*1024||
    !Array.isArray(job.files)||!Array.isArray(job.assignedPaths)||!job.assignedPaths.length||
    Buffer.byteLength(JSON.stringify(job))>MAX)fail('Scoped job identity or limits invalid');
  const files=new Map(),assigned=new Set();
  for(const f of job.files){
    if(!exact(f,['path','sha256','text'])||!safePath(f.path)||files.has(f.path)||!hex(f.sha256,64))fail('Invalid context file');
    const bytes=textBytes(f.text);
    if(bytes.length>512*1024||sha256(bytes)!==f.sha256)fail('Context file digest mismatch');
    files.set(f.path,f.sha256);
  }
  for(const a of job.assignedPaths){
    if(!exact(a,['path','baseSha256'])||!safePath(a.path)||assigned.has(a.path)||
      a.baseSha256!==(files.get(a.path)??null))fail('Invalid assigned path or base digest');
    assigned.add(a.path);
  }
  return job;
}
// Persistent one-use ticket claim. The directory is private to the trusted
// local operator; create it separately and never share it with model workers.
function claim(replayDirectory,kind,ticketId){
  if(typeof replayDirectory!=='string'||!path.isAbsolute(replayDirectory))fail('Absolute replay directory required');
  const stat=fs.lstatSync(replayDirectory);
  if(!stat.isDirectory()||stat.isSymbolicLink()||(process.platform!=='win32'&&((stat.mode&0o077)!==0||stat.uid!==process.getuid())))fail('Private replay directory required');
  const file=path.join(replayDirectory,kind+'-'+ticketId);
  let fd;
  try{fd=fs.openSync(file,'wx',0o600)}catch(e){if(e.code==='EEXIST')fail('Dispatch replay rejected');throw e}
  try{fs.writeFileSync(fd,'consumed\n');fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function allowProfile(job,allowedProfiles){
  if(!Array.isArray(allowedProfiles)||!allowedProfiles.some(p=>exact(p,['role',...expertKeys])&&p.role===job.role&&expertKeys.every(k=>p[k]===job.expert[k])))fail('Worker profile not explicitly provisioned');
}
export function createJobDispatch(job,{sender,recipient,encryptionKey,signingKey,now=Date.now(),ttl=300000}){
  verifyScopedJob(job);
  if(!integer(ttl,1,TTL))fail('Invalid dispatch lifetime');
  const h={version:1,kind:'job',sender,recipient,ticketId:crypto.randomBytes(16).toString('hex'),jobId:job.jobId,issuedAt:now,expiresAt:now+ttl};
  return seal(h,job,{encryptionKey,signingKey,now});
}
export function receiveJobDispatch(envelope,{sender,recipient,encryptionKey,verificationKey,allowedProfiles,replayDirectory,now=Date.now()}){
  const {header,payload:job}=open(envelope,{sender,recipient,encryptionKey,verificationKey,now});
  if(header.kind!=='job'||header.jobId!==job?.jobId)fail('Job dispatch binding mismatch');
  verifyScopedJob(job);allowProfile(job,allowedProfiles);
  claim(replayDirectory,'job',header.ticketId);
  // Receipt is NOT an execution grant. Local operator still approves job/image.
  return {header,job,executionAuthorized:false};
}
export function createResultDispatch(receipt,result,{sender,recipient,encryptionKey,signingKey,now=Date.now()}){
  const {header:original,job}=receipt;
  verifyHeader(original,now);verifyScopedJob(job);
  if(original.kind!=='job'||original.jobId!==job.jobId||original.sender!==recipient||original.recipient!==sender)fail('Result peer or job mismatch');
  validateWorkerResult(job,result);
  const h={version:1,kind:'result',sender,recipient,ticketId:original.ticketId,jobId:job.jobId,issuedAt:now,expiresAt:original.expiresAt};
  return seal(h,result,{encryptionKey,signingKey,now});
}
export function receiveResultDispatch(envelope,{originalDispatch,job,sender,recipient,encryptionKey,verificationKey,replayDirectory,now=Date.now()}){
  const {header,payload:result}=open(envelope,{sender,recipient,encryptionKey,verificationKey,now});
  const original=originalDispatch.header;
  verifyHeader(original,now);verifyScopedJob(job);
  if(header.kind!=='result'||original.kind!=='job'||original.sender!==recipient||original.recipient!==sender||
    header.ticketId!==original.ticketId||header.jobId!==original.jobId||header.jobId!==job.jobId||header.expiresAt!==original.expiresAt)fail('Result dispatch binding mismatch');
  const candidate=validateWorkerResult(job,result);
  claim(replayDirectory,'result',header.ticketId);
  return candidate;
}
