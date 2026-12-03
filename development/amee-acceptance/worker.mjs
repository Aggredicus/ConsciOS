#!/usr/bin/env node
// Candidate modules are intentionally executed only inside the disposable
// container. Expected outputs and the test suite never enter this process.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
const MAX=8*1024*1024;
const fail=m=>{throw new Error(m)};
const safe=p=>typeof p==='string'&&p.length<=512&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&s.toLowerCase()!=='.git'&&s===s.trim()&&!s.endsWith('.')&&!/[\\:*?\[\]{}\x00-\x1f\x7f]/.test(s));
const chunks=[];let size=0;
for await(const chunk of process.stdin){size+=chunk.length;if(size>MAX)fail('Input too large');chunks.push(chunk)}
const input=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
if(input.version!==1||!safe(input.targetPath)||!input.targetPath.endsWith('.mjs')||!Array.isArray(input.files)||
   typeof input.exportName!=='string'||!/^[A-Za-z_$][A-Za-z0-9_$]{0,127}$/.test(input.exportName))fail('Invalid case');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'amee-acceptance-'));
try{
const seen=new Set();
for(const f of input.files){
  if(!safe(f.path)||seen.has(f.path)||typeof f.text!=='string'||Buffer.byteLength(f.text)>512*1024)fail('Invalid scoped file');
  seen.add(f.path);
  const file=path.join(root,f.path);fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});fs.writeFileSync(file,f.text,{flag:'wx',mode:0o600});
}
if(!seen.has(input.targetPath))fail('Missing scoped target');
const module=await import(pathToFileURL(path.join(root,input.targetPath)).href);
if(typeof module[input.exportName]!=='function')fail('Target export is not a function');
const value=await module[input.exportName](input.input);
const output=JSON.stringify({value});
if(typeof output!=='string'||Buffer.byteLength(output)>64*1024)fail('Invalid output');
process.stdout.write(output);
}finally{fs.rmSync(root,{recursive:true,force:true})}
