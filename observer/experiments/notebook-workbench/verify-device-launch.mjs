import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
const read=p=>readFileSync(p,'utf8');
const manifest=JSON.parse(read('local/workbench/app.webmanifest'));
assert.equal(manifest.name,'ConsciOS');assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./?provider=browser');
assert.deepEqual(manifest.icons.map(i=>i.sizes),['192x192','512x512']);
for(const {src,sizes} of manifest.icons){assert.match(src,/^\.\/icon-(192|512)\.png$/);const b=readFileSync('local/workbench/'+src),n=Number(sizes.split('x')[0]);assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(b.readUInt32BE(16),n);assert.equal(b.readUInt32BE(20),n)}
const sh=read('scripts/Launch-ConsciOS.sh'),bat=read('scripts/Launch-ConsciOS.bat'),help=read('local/launch/index.html');
assert.ok(sh.includes('run-isolated-model-host.mjs'));assert.ok(sh.includes('--connect-only --lan --qr'));assert.ok(sh.includes('Enable LAN access? [y/N]'));
assert.ok(bat.includes('wsl.exe --exec bash ./scripts/Launch-ConsciOS.sh'));assert.ok(help.includes('not installing a native APK'));
if(process.platform!=='win32'){
 execFileSync('bash',['-n','scripts/Launch-ConsciOS.sh']);
 // Exercise negative choice: must exit before invoking any server/installer.
 const declined=spawnSync('bash',['scripts/Launch-ConsciOS.sh'],{input:'2\nn\n',encoding:'utf8',timeout:5000});
 assert.equal(declined.status,0);assert.match(declined.stdout,/Enable LAN access/);assert.ok(!declined.stdout.includes('Cloning exo'));
 const invalid=spawnSync('bash',['scripts/Launch-ConsciOS.sh'],{input:'9\n',encoding:'utf8',timeout:5000});
 assert.equal(invalid.status,2);
}
console.log('Device launch contracts passed; no WSL/native Android installation or real LAN launch claimed.');
