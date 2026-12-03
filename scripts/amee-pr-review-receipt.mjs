import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(x);
const repo=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const checks=['quality','security','governance','regression'];
const scopeKeys=['repository','pullRequest','baseSha','headSha'];
const scopeValid=x=>repo(x.repository)&&positive(x.pullRequest)&&sha(x.baseSha)&&sha(x.headSha)&&x.baseSha!==x.headSha;
function canonical(x){
  if(x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x))return JSON.stringify(x);
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x)))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  throw Error('Expected bounded JSON data');
}
function validateReceipt(r){
  if(!exact(r,['version',...scopeKeys,'reviewerId','reviewedAt','verdict','checks','evidenceSha256'])||r.version!==1||!scopeValid(r)||!id(r.reviewerId)||!['accept','reject','inconclusive'].includes(r.verdict)||!digest(r.evidenceSha256)||!exact(r.checks,checks)||!checks.every(k=>['pass','fail','inconclusive'].includes(r.checks[k]))||typeof r.reviewedAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.reviewedAt)||!Number.isFinite(Date.parse(r.reviewedAt))||new Date(r.reviewedAt).toISOString()!==r.reviewedAt)throw Error('Invalid review receipt');
  if(r.verdict==='accept'&&!checks.every(k=>r.checks[k]==='pass'))throw Error('Acceptance requires all checks to pass');
}
export function receiptPayload(r){validateReceipt(r);return Buffer.from('ConsciOS PR review receipt v1\0'+canonical(r));}
export function verifyReceipt(packet,expected,trust,evidenceBytes){
  if(!exact(packet,['receipt','signature']))throw Error('Invalid signed packet');
  const r=packet.receipt,payload=receiptPayload(r);
  if(!exact(expected,[...scopeKeys,'producerIds','reviewNotBefore','reviewNotAfter'])||!scopeValid(expected)||!Array.isArray(expected.producerIds)||!expected.producerIds.length||expected.producerIds.length>64||!expected.producerIds.every(id)||new Set(expected.producerIds).size!==expected.producerIds.length||!Number.isSafeInteger(expected.reviewNotBefore)||!Number.isSafeInteger(expected.reviewNotAfter)||expected.reviewNotBefore<0||expected.reviewNotAfter<expected.reviewNotBefore)throw Error('Invalid operator scope');
  if(!scopeKeys.every(k=>expected[k]===r[k]))throw Error('Review scope mismatch');
  if(expected.producerIds.some(x=>x.toLowerCase()===r.reviewerId.toLowerCase()))throw Error('Reviewer is a declared producer');
  const time=Date.parse(r.reviewedAt);
  if(time<expected.reviewNotBefore||time>expected.reviewNotAfter)throw Error('Review outside operator-approved time window');
  if(!trust||typeof trust!=='object'||Array.isArray(trust)||!Object.hasOwn(trust,r.reviewerId)||typeof trust[r.reviewerId]!=='string'||trust[r.reviewerId].length>4096)throw Error('Reviewer trust anchor missing');
  const key=crypto.createPublicKey(trust[r.reviewerId]);
  if(key.asymmetricKeyType!=='ed25519')throw Error('Ed25519 reviewer key required');
  if(typeof packet.signature!=='string'||! /^[A-Za-z0-9+/]{86}==$/.test(packet.signature))throw Error('Invalid signature encoding');
  const sig=Buffer.from(packet.signature,'base64');
  if(sig.length!==64||sig.toString('base64')!==packet.signature||!crypto.verify(null,payload,key,sig))throw Error('Invalid reviewer signature');
  if(!Buffer.isBuffer(evidenceBytes)||!evidenceBytes.length||evidenceBytes.length>16*1024*1024||crypto.createHash('sha256').update(evidenceBytes).digest('hex')!==r.evidenceSha256)throw Error('Evidence digest mismatch');
  return {version:1,kind:'conscios-pr-review-verification',repository:r.repository,pullRequest:r.pullRequest,baseSha:r.baseSha,headSha:r.headSha,reviewerId:r.reviewerId,verdict:r.verdict,checks:r.checks,evidenceSha256:r.evidenceSha256,receiptSha256:crypto.createHash('sha256').update(payload).digest('hex'),signatureVerified:true,independenceVerified:false,requiresOperatorIndependenceConfirmation:true,mergeAuthorized:false,benchmarkAdmission:false};
}
function readBounded(file,cap){
  const fd=fs.openSync(file,'r');try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size<1||st.size>cap)throw Error('Invalid bounded input file');const bytes=Buffer.alloc(st.size+1);let n=0;while(n<bytes.length){const k=fs.readSync(fd,bytes,n,bytes.length-n,null);if(!k)break;n+=k;}if(n!==st.size)throw Error('Input size changed');return bytes.subarray(0,n);}finally{fs.closeSync(fd);}
}
const readJSON=file=>JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(readBounded(file,128*1024)));
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [packet,expected,trust,evidence,...rest]=process.argv.slice(2);
  if(!packet||!expected||!trust||!evidence||rest.length)throw Error('Usage: node scripts/amee-pr-review-receipt.mjs PACKET EXPECTED TRUST EVIDENCE');
  const result=verifyReceipt(readJSON(packet),readJSON(expected),readJSON(trust),readBounded(evidence,16*1024*1024));
  console.log(JSON.stringify(result,null,2));if(result.verdict!=='accept')process.exitCode=2;
}
