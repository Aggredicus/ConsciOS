import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createJobDispatch,receiveJobDispatch,createResultDispatch,receiveResultDispatch,readDispatchEnvelope} from './amee-dispatch.mjs';

const fail=m=>{throw new Error(m)};
const MAX=12*1024*1024;
function read(file,max=MAX,privateFile=false){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>max)fail('Invalid input file: '+file);
  if(privateFile&&process.platform!=='win32'&&((stat.mode&0o077)!==0||stat.uid!==process.getuid()))fail('Peer configuration must be private and user-owned');
  return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(fs.readFileSync(file)));
}
function config(file){
  const c=read(file,65536,true);
  if(!c||typeof c!=='object'||!/^([0-9a-f]{64})$/.test(c.encryptionKeyHex)||
    typeof c.localId!=='string'||typeof c.peerId!=='string')fail('Invalid peer configuration');
  return {...c,encryptionKey:Buffer.from(c.encryptionKeyHex,'hex')};
}
function sending(c){return {sender:c.localId,recipient:c.peerId,encryptionKey:c.encryptionKey,signingKey:c.privateKeyPem}}
function receiving(c){return {sender:c.peerId,recipient:c.localId,encryptionKey:c.encryptionKey,verificationKey:c.peerPublicKeyPem,replayDirectory:c.replayDirectory}}
function candidateResult(candidate){
  if(candidate?.status!=='candidate-only'||candidate.mergeAuthorized!==false||candidate.acceptance!=='not-run'||!Array.isArray(candidate.changes))fail('Expected validated candidate-only output');
  return {version:1,jobId:candidate.jobId,role:candidate.role,sourceCommit:candidate.sourceCommit,summary:candidate.summary,
    changes:candidate.changes.map(c=>({path:c.path,baseSha256:c.baseSha256,text:c.text}))};
}
export function dispatchCLI(args){
  const [command,...params]=args;
  if(command==='send-job'&&params.length===2){
    const [jobFile,peerFile]=params,c=config(peerFile);
    return createJobDispatch(read(jobFile),{...sending(c),ttl:c.ttlMs??300000});
  }
  if(command==='receive-job'&&params.length===2){
    const [envelopeFile,peerFile]=params,c=config(peerFile);
    return receiveJobDispatch(readDispatchEnvelope(envelopeFile),{...receiving(c),allowedProfiles:c.allowedProfiles});
  }
  if(command==='send-result'&&params.length===3){
    const [receiptFile,candidateFile,peerFile]=params,c=config(peerFile);
    return createResultDispatch(read(receiptFile),candidateResult(read(candidateFile)),sending(c));
  }
  if(command==='receive-result'&&params.length===4){
    const [envelopeFile,originalFile,jobFile,peerFile]=params,c=config(peerFile);
    return receiveResultDispatch(readDispatchEnvelope(envelopeFile),{...receiving(c),originalDispatch:readDispatchEnvelope(originalFile),job:read(jobFile)});
  }
  fail('Usage: amee-dispatch-cli.mjs send-job JOB PEER | receive-job ENVELOPE PEER | send-result RECEIPT CANDIDATE PEER | receive-result ENVELOPE ORIGINAL JOB PEER');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.stdout.write(JSON.stringify(dispatchCLI(process.argv.slice(2)),null,2)+'\n');
}
