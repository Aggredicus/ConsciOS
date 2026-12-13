import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,mkdir,symlink,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {buildPagesSite,assertPublishablePath,DEFAULT_MAX_BYTES} from '../../../scripts/build-pages-site.mjs';
import {assessStartup,assessModelSmoke} from '../browser-ai-host/quality-policy.mjs';

assert.equal(DEFAULT_MAX_BYTES,384000);
const row={catalogReadyMs:100,medianTabPaintMs:30,maxTabPaintMs:45,transferBytes:42000};
assert.equal(assessStartup(row,[row,row,row]).passed,true);
assert.equal(assessStartup({...row,catalogReadyMs:1501},[row,row,row]).passed,false);
assert.equal(assessStartup(row,[row,{...row,medianTabPaintMs:101,maxTabPaintMs:102},row]).passed,false);
assert.equal(assessStartup(row,[row,{...row,catalogReadyMs:501},{...row,catalogReadyMs:600}]).passed,false);
for(const bad of [null,{}, {...row,catalogReadyMs:NaN},{...row,transferBytes:-1},{...row,maxTabPaintMs:5}])assert.equal(assessStartup(bad,[row,row,row]).passed,false);
assert.equal(assessStartup(row,[row]).passed,false);
const marker='TAG-1234567890';
assert.equal(assessModelSmoke({text:'42 '+marker,marker,correction:'43'}).passed,true);
for(const v of [{text:'41 '+marker},{text:'42 '+marker+' extra'},{text:'42 TAG-0000000000'},{correction:'42'},{text:null}])assert.equal(assessModelSmoke({text:'42 '+marker,marker,correction:'43',...v}).passed,false);
assert.equal(assertPublishablePath('runtime/models/validation.mjs'),'runtime/models/validation.mjs');
for(const path of ['.git/config','../outside.mjs','local/workbench/../../genome/private.mjs','local/workbench/.env','runtime/models/secret.json','genome/policy.mjs','local/workbench/../workbench/app.mjs','local/workbench\\app.mjs'])assert.throws(()=>assertPublishablePath(path),/Unexpected deployment source/);

const dir=await mkdtemp(join(process.cwd(),'.quality-fixture-'));
try{
 const unowned=join(dir,'unowned'),link=join(dir,'link');await mkdir(unowned);await writeFile(join(unowned,'sentinel'),'retain');
 await assert.rejects(buildPagesSite({output:relative(process.cwd(),unowned)}),/nonempty unmarked/);
 assert.equal(await readFile(join(unowned,'sentinel'),'utf8'),'retain');
 await assert.rejects(buildPagesSite({output:'genome/quality-policy-test'}),/reserved repository paths/);
 await assert.rejects(buildPagesSite({output:'artifacts'}),/reserved repository paths/);
 await assert.rejects(buildPagesSite({output:'artifacts/pages-smoke/child'}),/reserved repository paths/);
 if(process.platform!=='win32'){
  await symlink(unowned,link,'dir');
  await assert.rejects(buildPagesSite({output:relative(process.cwd(),link)}),/Symlink/);
  await assert.rejects(buildPagesSite({output:relative(process.cwd(),join(link,'child'))}),/Symlink/);
 }
 assert.equal(await readFile(join(unowned,'sentinel'),'utf8'),'retain');
}finally{await rm(dir,{recursive:true,force:true})}
console.log('Quality policy fixture: measured-gate negative controls, smoke correctness, publication scope and output containment passed; not real inference or penetration testing.');
