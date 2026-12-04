import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';

const within=(root,target)=>target===root||target.startsWith(root+path.sep);
export function canonical(value){
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
export function evidenceDigest(artifact){
  const {evidenceSha256,...payload}=artifact;
  return crypto.createHash('sha256').update(canonical(JSON.parse(JSON.stringify(payload)))).digest('hex');
}
// This is a content checksum, not an authenticated signature.
export function checkEvidence(artifact){
  return typeof artifact.evidenceSha256==='string'&&artifact.evidenceSha256===evidenceDigest(artifact);
}
// Canonical ancestors, independent of Git discovery environment variables.
// Conservatively reject repository markers, even malformed or dangling ones.
// This is an operator-side guard, not a race-proof OS filesystem sandbox.
export function assertOutsideGitRepository(directory){
  const canonical=fs.realpathSync(directory);
  if(canonical!==directory)throw Error('Private directory must be canonical');
  for(let ancestor=canonical;;ancestor=path.dirname(ancestor)){
    const marker=entry=>{try{fs.lstatSync(path.join(ancestor,entry));return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
    if(marker('.git')||(marker('HEAD')&&marker('objects')&&marker('refs')))throw Error('Private path must be outside any Git worktree or repository');
    if(path.dirname(ancestor)===ancestor)break;
  }
}
export function privateDestination(output,{cwd=process.cwd()}={}){
  if(process.platform==='win32'||typeof process.getuid!=='function')throw Error('Private export requires reviewed POSIX permissions; Windows ACL support is not implemented');
  const target=path.resolve(output),parent=fs.realpathSync(path.dirname(target));
  if(parent!==path.dirname(target))throw Error('Private output parent must be a canonical, non-symlink path');
  const st=fs.statSync(parent);
  if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077)!==0)throw Error('Private output requires an owner-only existing directory');
  const checkout=fs.realpathSync(execFileSync('git',['-C',cwd,'rev-parse','--show-toplevel'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim());
  if(within(checkout,target))throw Error('Private output must be outside the collector checkout');
  assertOutsideGitRepository(parent);
  if(fs.existsSync(target))throw Error('Private output must be a new file');
  return target;
}
export function writeArtifact(output,artifact,{privateOutput=false,cwd=process.cwd()}={}){
  const target=privateOutput?privateDestination(output,{cwd}):path.resolve(output);
  if(!privateOutput)fs.mkdirSync(path.dirname(target),{recursive:true});
  const tmp=path.join(path.dirname(target),'.landscape-'+crypto.randomUUID()+'.tmp');
  let fd;
  try{
    fd=fs.openSync(tmp,'wx',0o600);
    fs.writeFileSync(fd,JSON.stringify(artifact,null,2)+'\n');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    // Exclusive publish for private data. No replacement of existing names or symlinks.
    if(privateOutput){
      // Recheck the destination after serialization and immediately before publication.
      if(privateDestination(target,{cwd})!==target)throw Error('Private destination changed');
      fs.linkSync(tmp,target);
    }else fs.renameSync(tmp,target);
  }finally{if(fd!==undefined)fs.closeSync(fd);fs.rmSync(tmp,{force:true});}
}
export class RequestBudget{
  constructor(maxRequests,maxMs,clock=()=>performance.now()){
    if(!Number.isSafeInteger(maxRequests)||maxRequests<1||!Number.isSafeInteger(maxMs)||maxMs<1)throw Error('Invalid collection budget');
    this.maxRequests=maxRequests;this.maxMs=maxMs;this.clock=clock;this.start=clock();this.requests=0;this.exhausted=false;
  }
  take(){
    const remaining=Math.floor(this.maxMs-(this.clock()-this.start));
    if(this.requests>=this.maxRequests||remaining<=0){this.exhausted=true;throw Error('collection request or elapsed budget exhausted');}
    this.requests++;return Math.max(1,Math.min(30000,remaining));
  }
}
