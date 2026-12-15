import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
const chrome=[process.env.CONSCIOS_BROWSER_BINARY,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(existsSync);
if(!chrome){console.log('Mobile layout BLOCKED: Chrome unavailable');if(process.env.GITHUB_ACTIONS==='true')throw Error('Chrome required in CI');}
else{
 const dir=mkdtempSync(join(tmpdir(),'conscios-mobile-'));
 const html=readFileSync('local/workbench/index.html','utf8'),css=readFileSync('local/workbench/app.css','utf8'),app=readFileSync('local/workbench/app.mjs','utf8');
 // Actual DOM, CSS and Workbench render functions. Text is a controlled layout fixture; no model calls.
 const fixture=html.replace('<link rel="stylesheet" href="./app.css">',()=>'<style>'+css+'</style>').replace('<script type="module" src="./app.mjs"></script>',()=>'<script>'+app+'\nwindow.layoutFixture=()=>{state.messages=[{role:"user",content:"Long observation ".repeat(30)+"A".repeat(500)},{role:"assistant",content:"Long response ".repeat(30)+"B".repeat(500),provider:"onnx-community/Qwen3-1.7B-ONNX"}];renderMessages();setHeader("onnx-community/Qwen3-1.7B-ONNX · 2.1s first · 3.0s total","ok")};</script>');
 const model='fixture/exo-model',second='fixture/second-model';let chatRequests=0,offline=false;
 const server=createServer((q,s)=>{
 const url=new URL(q.url,'http://localhost'),json=(status,value)=>{s.writeHead(status,{'Content-Type':'application/json'});s.end(JSON.stringify(value))};
 if(url.pathname==='/state')return offline?json(503,{error:'controlled offline'}):json(200,{nodes:{fixture:{id:'fixture'}},instances:{},nodeIdentities:{}});
 if(url.pathname==='/v1/models')return json(200,{data:[{id:model},{id:second}]});
 if(url.pathname==='/v1/devices-on-other-versions')return json(200,{wireVersion:7,buildId:'fixture-build',devices:[{reason:'build',addresses:['fixture-address']}]});
 if(url.pathname.includes('/chat/completions')){chatRequests++;return json(500,{error:'unexpected generation'})}
 if(url.pathname==='/app.webmanifest'){s.writeHead(200,{'Content-Type':'application/manifest+json'});return s.end(readFileSync('local/workbench/app.webmanifest'))}
 if(/^\/icon-(192|512)\.png$/.test(url.pathname)){s.writeHead(200,{'Content-Type':'image/png'});return s.end(readFileSync('local/workbench'+url.pathname))}
 const files={'/exo-runtime.mjs':'local/workbench/exo-runtime.mjs','/exo-ui.mjs':'local/workbench/exo-ui.mjs','/exo-format.mjs':'local/workbench/exo-format.mjs','/runtime/models/exo-provider.mjs':'runtime/models/exo-provider.mjs','/runtime/models/inference-provider.mjs':'runtime/models/inference-provider.mjs','/runtime/models/validation.mjs':'runtime/models/validation.mjs','/resource-settings.mjs':'local/workbench/resource-settings.mjs','/conversation-input.mjs':'local/workbench/conversation-input.mjs','/session-logs.mjs':'local/workbench/session-logs.mjs','/model-catalog.mjs':'local/workbench/model-catalog.mjs','/runtime/models/compact-models.mjs':'runtime/models/compact-models.mjs','/runtime/models/gguf-models.mjs':'runtime/models/gguf-models.mjs','/runtime/models/model-manifest-validation.mjs':'runtime/models/model-manifest-validation.mjs'};if(files[q.url]){s.writeHead(200,{'Content-Type':'text/javascript'});return s.end(readFileSync(files[q.url]))}if(!q.url.startsWith('/?'))return s.writeHead(404).end();s.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});s.end(fixture)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
 let ws,id=0;const pending=new Map();
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 async function until(fn){for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Chrome exited');const v=await fn();if(v)return v;await delay(100)}throw Error('Chrome startup timeout')}
 try{
  const port=await until(()=>{try{return Number(readFileSync(join(dir,'DevToolsActivePort'),'utf8').split('\n')[0])||null}catch{return null}});
  const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.t);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)});
  function call(method,params={}){return new Promise((resolve,reject)=>{const k=++id,t=setTimeout(()=>{pending.delete(k);reject(Error('CDP timeout '+method))},10000);pending.set(k,{resolve,reject,t});ws.send(JSON.stringify({id:k,method,params}))})}
  async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?provider=browser'});
  await until(()=>evaluate('typeof window.layoutFixture==="function"&&document.getElementById("browserModel").options.length===10'));
  const manifest=await call('Page.getAppManifest');assert.equal(JSON.parse(manifest.data).display,'standalone');assert.equal(JSON.parse(manifest.data).icons.length,2);
  const decoded=await evaluate("(async()=>Promise.all([192,512].map(async n=>{const image=new Image();image.src='./icon-'+n+'.png';await image.decode();return [image.naturalWidth,image.naturalHeight]})))()");
  assert.deepEqual(decoded,[[192,192],[512,512]]);
  const errors=await call('Page.getInstallabilityErrors');
  console.log('INSTALLABILITY_RECEIPT '+JSON.stringify({errors:errors.installabilityErrors,decoded,transport:'loopback Chrome',physicalAndroid:false}));
  assert.deepEqual(errors.installabilityErrors,[],'Chrome installability errors');
  console.log('Actual Chrome installability check and icon decoding passed; Android installation not exercised.');
  await evaluate('window.layoutFixture()');
  const native=await evaluate(`(()=>{const s=document.getElementById('browserModel');s.value='gemma4-e4b';s.dispatchEvent(new Event('change'));const ggufEnabled=!document.getElementById('loadBrowser').disabled,requiresIsolation=document.getElementById('modelNoticeText').textContent.includes('isolated');s.value='qwen3-4b-instruct-2507';s.dispatchEvent(new Event('change'));return {ggufEnabled,requiresIsolation,enabled:!document.getElementById('loadBrowser').disabled,consentVisible:!document.getElementById('largeModelNotice').hidden}})()`);assert.deepEqual(native,{ggufEnabled:true,requiresIsolation:true,enabled:true,consentVisible:true});
  for(const [width,height] of [[320,740],[360,800],[412,915],[412,370],[915,412],[360,800]]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height});
   const result=await evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const v=document.documentElement.clientWidth;
    function check(selector){const r=document.querySelector(selector).getBoundingClientRect();if(r.left<-.5||r.right>v+.5||r.width<=0)throw Error(selector+' clipped '+JSON.stringify({left:r.left,right:r.right,width:r.width,viewport:v}));}
    tab('chat');for(const s of ['.top','.tabs','.tab[data-tab="landscape"]','.messages','.msg.user .bubble','.msg.assistant .bubble','#prompt','#send'])check(s);
    document.getElementById('prompt').value='Long draft '.repeat(50);resizePrompt();check('#send');check('#prompt');
    tab('runtime');check('#browserModel');check('#loadBrowser');tab('chat');
    if(document.documentElement.scrollWidth>v+1)throw Error('Document overflow');
    return {width:v,height:innerHeight};})()`);
   assert.equal(result.width,width);console.log('Actual Chrome mobile layout passed '+JSON.stringify(result));
  }
  await evaluate("(()=>{tab('runtime');document.getElementById('chooseExo').click();document.getElementById('exoEndpoint').value=location.origin;document.getElementById('connectExo').click()})()");
  await until(()=>evaluate("!state.busy&&!!state.exoProvider"));
  assert.match(await evaluate("document.getElementById('exoStatus').textContent"),/1 incompatible device/);
  await evaluate("(()=>{const el=document.getElementById('exoModel');el.value="+JSON.stringify(model)+";el.dispatchEvent(new Event('change'))})()");
  assert.equal(await evaluate("state.provider===state.exoProvider&&state.provider.modelId"),model);
  offline=true;
  await evaluate("document.getElementById('connectExo').click()");
  await until(()=>evaluate("!state.busy&&document.getElementById('runtimeLabel').textContent==='exo offline'"));
  const disconnected=await evaluate("({provider:state.provider===null,exo:state.exoProvider===null})");assert.deepEqual(disconnected,{provider:true,exo:true});
  await evaluate("sendMessage('Controlled negative reconnect probe')");assert.equal(chatRequests,0);
  console.log('Actual Chrome exo connection guard passed: simulated HTTP catalog, explicit selection, failed reconnect invalidates old destination. No real exo model executed.');
 }finally{for(const p of pending.values()){clearTimeout(p.t);p.reject(Error('Closed'))}ws?.close();child.kill();await new Promise(resolve=>server.close(resolve));await delay(500);rmSync(dir,{recursive:true,force:true})}
}
