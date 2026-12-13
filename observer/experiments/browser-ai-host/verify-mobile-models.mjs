import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {COMPACT_MODELS,getCompactModel} from '../../../runtime/models/compact-models.mjs';
import {fetchPublicRepositories} from '../../../local/workbench/landscape-ui.mjs';
const rows=Array.from({length:237},(_,i)=>({id:i+1,full_name:'Aggredicus/repo-'+(i+1)}));
const pages=[];
const fetchPage=async url=>{const p=Number(new URL(url).searchParams.get('page'));pages.push(p);return rows.slice((p-1)*100,p*100)};
assert.equal((await fetchPublicRepositories('Aggredicus',{fetchPage})).length,237);
assert.deepEqual(pages,[1,2,3]);
const exact=await fetchPublicRepositories('Aggredicus',{fetchPage:async url=>new URL(url).searchParams.get('page')==='1'?rows.slice(0,100):[]});
assert.equal(exact.length,100);
await assert.rejects(fetchPublicRepositories('Aggredicus',{fetchPage:async()=>rows.slice(0,100)}),/repeated page/);
await assert.rejects(fetchPublicRepositories('Aggredicus',{fetchPage:async url=>{if(url.endsWith('page=1'))return rows.slice(0,100);throw Error('403 rate limit')}}),/403 rate limit/);
let current=true;
await assert.rejects(fetchPublicRepositories('Aggredicus',{isCurrent:()=>current,fetchPage:async()=>{current=false;return rows.slice(0,100)}}),/superseded/);
assert.equal(new Set(COMPACT_MODELS.map(m=>m.id)).size,COMPACT_MODELS.length);
for(const id of ['qwen2.5-1.5b-instruct','qwen3-1.7b']){
 const m=getCompactModel(id);assert.ok(m.experimentalMobile);assert.ok(m.approximatePrimaryWeightMB.webgpu>=1000);
 assert.match(m.revision,/^[a-f0-9]{40}$/);assert.equal(m.webgpuDtype,'q4f16');assert.equal(m.wasmDtype,'q4');
 assert.ok(readFileSync('local/workbench/app.mjs','utf8').includes(id));
}
console.log('Mobile model manifest and pagination regression passed; fixture repository responses only; no model downloaded or executed.');

await import('./verify-mobile-layout.mjs');
