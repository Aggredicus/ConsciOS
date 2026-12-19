import assert from 'node:assert/strict';
import {prepareIsolatedSite,createIsolatedHost,isolationHeaders} from '../../../scripts/run-isolated-model-host.mjs';
import {readFile} from 'node:fs/promises';
const site=await prepareIsolatedSite();
let server;
try{
 const rules=await readFile(site.root+'/_headers','utf8');
 assert.ok(rules.startsWith('/*\n'));
 for(const [k,v] of Object.entries(isolationHeaders))assert.ok(rules.includes(k+': '+v));
 server=await createIsolatedHost({site});
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const f of site.report.files.filter(f=>/\.(html|mjs|js|css|webmanifest|svg|png)$/.test(f.path))){
  const res=await fetch(origin+'/'+f.path);
  assert.equal(res.status,200);
  for(const [k,v] of Object.entries(isolationHeaders))assert.equal(res.headers.get(k),v);
  assert.equal((await res.arrayBuffer()).byteLength,f.bytes);
 }
 for(const url of ['/README.md','/.git/config','/.env','/scripts/build-pages-site.mjs','/_headers','/%2e%2e/README.md','/local/workbench/%2f..%2f..%2fREADME.md']){
  const res=await fetch(origin+url);assert.equal(res.status,404);await res.arrayBuffer();
 }
 const manifestResponse=await fetch(origin+'/local/workbench/app.webmanifest');
 assert.match(manifestResponse.headers.get('content-type'),/application\/manifest\+json/);
 const appManifest=await manifestResponse.json();assert.equal(appManifest.display,'standalone');assert.equal(appManifest.start_url,'./?provider=browser');
 for(const icon of appManifest.icons){const response=await fetch(origin+'/local/workbench/'+icon.src.slice(2));assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');const size=Number(icon.sizes.split('x')[0]);assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size)}
 console.log('Installable manifest and both icon assets served with correct MIME types; Android installation not executed.');
 const head=await fetch(origin+'/local/workbench/',{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);
 const post=await fetch(origin+'/local/workbench/',{method:'POST',body:'test'});assert.equal(post.status,405);await post.arrayBuffer();
 console.log('ISOLATED_HOST_RECEIPT '+JSON.stringify({servedFiles:site.report.files.filter(f=>/\.(html|mjs|js|css|webmanifest|svg|png)$/.test(f.path)).length,headers:isolationHeaders,negativePaths:7,methodRejection:true,head:true,transport:'loopback HTTP; not public TLS or Android'}));
}finally{if(server)await new Promise(ok=>server.close(ok));await site.cleanup()}
