// Real browser model matrix. No mocks, no remote inference, no fabricated receipts.
// Run: node observer/experiments/browser-ai-host/e2e-model-matrix.mjs --all
// Or pass a list of model IDs. Each model gets an isolated profile and bounded time.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {buildPagesSite} from '../../../scripts/build-pages-site.mjs';
import {spawn} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {COMPACT_MODELS} from '../../../runtime/models/compact-models.mjs';
import {GGUF_MODELS} from '../../../runtime/models/gguf-models.mjs';

const isolated=!process.argv.includes('--unisolated'),startupOnly=process.argv.includes('--startup-only');
const manifests=[...COMPACT_MODELS,...GGUF_MODELS],ids=process.argv.slice(2).filter(x=>!x.startsWith('--'));
const selected=process.argv.includes('--all')?manifests:manifests.filter(m=>(ids.length?ids:['qwen3.5-4b','smollm2-135m-instruct']).includes(m.id));
assert.ok(selected.length&&(!ids.length||selected.length===new Set(ids).size),'Unknown or missing model IDs');
const chrome=[process.env.CONSCIOS_BROWSER_BINARY,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(existsSync);
if(!chrome)throw Error('Real model matrix blocked: Chrome unavailable');
const root=mkdtempSync(join(resolve('.'),'.model-matrix-site-'));
try{console.log('ACTUAL DEPLOYMENT BUILD '+JSON.stringify(await buildPagesSite({output:basename(root)})))}catch(error){rmSync(root,{recursive:true,force:true});throw error}
const server=createServer((req,res)=>{
 try{
 const u=new URL(req.url,'http://localhost'),p=u.pathname==='/'?'local/workbench/index.html':decodeURIComponent(u.pathname).slice(1),file=resolve(root,p);
 if(!file.startsWith(root+sep)||! /^(local\/workbench\/|runtime\/models\/)/.test(p)||! /\.(html|css|mjs)$/.test(p))return res.writeHead(404).end();
 const mime=p.endsWith('.html')?'text/html':p.endsWith('.css')?'text/css':'text/javascript';
 res.writeHead(200,{'Content-Type':mime+'; charset=utf-8',...(isolated?{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'credentialless'}:{}),'Cache-Control':'public, max-age=600'});res.end(readFileSync(file));
 }catch{res.writeHead(404).end()}
});
await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
const origin='http://127.0.0.1:'+server.address().port,delay=ms=>new Promise(r=>setTimeout(r,ms));
const receipts=[];
async function run(m){
 const dir=mkdtempSync(join(tmpdir(),'conscios-real-model-'));
 const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});
 let ws,stderr='',id=0;const pending=new Map();child.stderr.on('data',b=>stderr=(stderr+b).slice(-2000));
 async function until(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){if(child.exitCode!==null||child.signalCode!==null)throw Error('Chrome exited: '+stderr);const v=await fn();if(v)return v;await delay(500)}throw Error('Timeout: '+label)}
 try{
 const port=await until(()=>{try{return Number(readFileSync(join(dir,'DevToolsActivePort'),'utf8').split('\n')[0])||null}catch{return null}},15000,'Chrome startup');
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
 await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data),p=pending.get(x.id);if(!p)return;pending.delete(x.id);clearTimeout(p.timer);x.error?p.no(Error(x.error.message)):p.ok(x.result)});
 function cdp(method,params={}){return new Promise((ok,no)=>{const n=++id,timer=setTimeout(()=>{pending.delete(n);no(Error('CDP timeout: '+method))},15000);pending.set(n,{ok,no,timer});ws.send(JSON.stringify({id:n,method,params}))})}
 async function evaluate(expression){const x=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description||x.exceptionDetails.text);return x.result.value}
 await cdp('Page.navigate',{url:origin+'/local/workbench/index.html?provider=browser'});
 await until(()=>evaluate("document.readyState==='complete'&&document.getElementById('browserModel')?.options.length===10"),20000,'model catalog');
 assert.equal(await evaluate('crossOriginIsolated'),isolated);
 async function measureStartup(){
  return evaluate("(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const ready=performance.getEntriesByName('conscios-catalog-ready').at(-1),nav=performance.getEntriesByType('navigation')[0],resources=performance.getEntriesByType('resource');if(!ready||!nav)throw Error('Missing startup measurement');if(resources.some(r=>r.name.includes('huggingface.co')||r.name.includes('cdn.jsdelivr.net')))throw Error('Unexpected external model/runtime fetch before consent');const delays=[];for(let i=0;i<8;i++){const t=performance.now();document.querySelector('[data-tab=runtime]').click();document.querySelector('[data-tab=chat]').click();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));delays.push(performance.now()-t)}return {catalogReadyMs:ready.startTime,firstContentfulPaintMs:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,transferBytes:nav.transferSize+resources.reduce((a,r)=>a+r.transferSize,0),maxTabPaintMs:Math.max(...delays),medianTabPaintMs:delays.sort((a,b)=>a-b)[4]};})()");
 }
 const cold=await measureStartup(),warm=[];
 for(let i=0;i<3;i++){
  const previousOrigin=await evaluate('performance.timeOrigin');
  await cdp('Page.navigate',{url:origin+'/local/workbench/index.html?provider=browser&repeat='+i});
  await until(()=>evaluate("performance.timeOrigin!=="+JSON.stringify(previousOrigin)+"&&document.readyState==='complete'&&performance.getEntriesByName('conscios-catalog-ready').length>0"),20000,'repeat startup');
  warm.push(await measureStartup());
 }
 const perf={cold,warm,isolated,environment:'headless Chrome loopback; repeat visits with warm static cache; not physical Android',thresholds:{coldCatalogMs:1500,warmMedianCatalogMs:500,medianTabPaintMs:100}};
 console.log('STARTUP_PERFORMANCE_RECEIPT '+JSON.stringify(perf));
 assert.ok(cold.catalogReadyMs<=1500,'Cold catalog readiness exceeds 1500 ms');
 assert.ok(warm.map(x=>x.catalogReadyMs).sort((a,b)=>a-b)[1]<=500,'Median repeat catalog readiness exceeds 500 ms');
 assert.ok([cold,...warm].every(x=>x.medianTabPaintMs<=100),'Median tab paint exceeds 100 ms on controlled CI runner');
 if(startupOnly)return {id:m.id,status:'startup-only',performance:perf};
 await evaluate(`(()=>{document.querySelector('[data-tab="runtime"]').click();const s=document.getElementById('browserModel');s.value=${JSON.stringify(m.id)};s.dispatchEvent(new Event('change'));document.getElementById('largeModelConsent').checked=true;document.getElementById('loadBrowser').click()})()`);
 let previous='';
 await until(async()=>{const s=await evaluate("document.getElementById('browserStatus').textContent"),bad=await evaluate("document.getElementById('browserStatus').classList.contains('bad')");if(bad)throw Error(s);if(s!==previous){previous=s;if(!s.includes('%'))console.log(m.id+' '+s)}return s.includes('ready on')},Number(process.env.CONSCIOS_MODEL_LOAD_TIMEOUT_MS)||600000,'actual model load');
 if(!m.file)await evaluate("(()=>{const old=window.confirm;window.confirm=()=>true;try{document.getElementById('resource-outputTokens').value='128';document.getElementById('applyResources').click()}finally{window.confirm=old}})()");
 const marker='TAG-'+randomBytes(5).toString('hex'),prompt='What is 17 + 25? Reply with the number, a space, then this exact marker: '+marker;
 await evaluate(`(()=>{document.querySelector('[data-tab="chat"]').click();document.getElementById('prompt').value=${JSON.stringify(prompt)};document.getElementById('composer').requestSubmit()})()`);
 await until(()=>evaluate("document.querySelectorAll('.msg.assistant').length>0&&document.getElementById('messages').getAttribute('aria-busy')==='false'"),180000,'actual generation');
 const result=await evaluate(`({text:document.querySelector('.msg.assistant:last-of-type .bubble')?.textContent||document.querySelector('.msg.assistant .bubble')?.textContent,provenance:JSON.parse(localStorage.getItem('conscios-lite-v1')||'{}').lastProvenance})`);
 assert.ok(result.text&&!/^Runtime error:|^Stopped\.$/.test(result.text),'no successful generated output');
 assert.equal(result.provenance?.provider?.modelId,m.model);assert.equal(result.provenance?.provider?.revision,m.revision);assert.equal(result.provenance?.provider?.remoteInference,false);
 assert.ok(result.provenance.requestId&&Number.isFinite(result.provenance.timing?.elapsedMs));
 const receipt={id:m.id,status:'generated',model:result.provenance.provider,elapsedMs:result.provenance.timing.elapsedMs,output:result.text,outputSha256:createHash('sha256').update(result.text).digest('hex'),arithmeticCorrect:/\b42\b/.test(result.text),markerRetained:result.text.includes(marker)};
 console.log('REAL_MODEL_RECEIPT '+JSON.stringify(receipt));
 const correction='Correction: calculate 17 + 26 instead. Reply with the number only.';
 await evaluate("(()=>{document.getElementById('prompt').value="+JSON.stringify(correction)+";document.getElementById('composer').requestSubmit()})()");
 await until(()=>evaluate("document.querySelectorAll('.msg.assistant').length>=2&&document.getElementById('messages').getAttribute('aria-busy')==='false'"),180000,'correction generation');
 const second=await evaluate("({text:[...document.querySelectorAll('.msg.assistant .bubble')].at(-1)?.textContent,provenance:JSON.parse(localStorage.getItem('conscios-lite-v1')||'{}').lastProvenance})");
 assert.ok(second.text&&!/^Runtime error:|^Stopped\.$/.test(second.text));assert.notEqual(second.provenance?.requestId,result.provenance.requestId);assert.equal(second.provenance?.provider?.modelId,m.model);
 receipt.correction={output:second.text,correct:/^43[.!]?$/.test(second.text.trim()),changed:second.text!==result.text,elapsedMs:second.provenance.timing.elapsedMs};receipt.performance=perf;
 console.log('REAL_MODEL_CORRECTION '+JSON.stringify(receipt.correction));
 // Actual browser settings/clear/reload controls. Interruption marker is an explicitly controlled fixture.
 const settings=await evaluate("(()=>{const old=window.confirm;window.confirm=()=>true;try{document.querySelector('[data-tab=runtime]').click();document.getElementById('resource-inputTokens').value='1024';document.getElementById('resource-outputTokens').value='256';document.getElementById('applyResources').click();return JSON.parse(localStorage.getItem('conscios-resource-settings-v1'))}finally{window.confirm=old}})()");
 assert.equal(settings.inputTokens,1024);assert.equal(settings.outputTokens,256);
 const before=await evaluate("JSON.parse(localStorage.getItem('conscios-lite-v1')).messages.length");
 const rejected=await evaluate("(()=>{const old=window.confirm;window.confirm=()=>false;try{document.getElementById('clearChat').click();return JSON.parse(localStorage.getItem('conscios-lite-v1')).messages.length}finally{window.confirm=old}})()");
 assert.equal(rejected,before);
 const exported=await evaluate("(async()=>{let blob;const old=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return old.call(URL,b)};HTMLAnchorElement.prototype.click=function(){};try{document.getElementById('exportSession').click();return JSON.parse(await blob.text())}finally{URL.createObjectURL=old;HTMLAnchorElement.prototype.click=click}})()");
 assert.equal(exported.format,'conscios-session-log/v1');assert.equal(exported.conversation.length,before);assert.equal(exported.lastProvenance.provider.modelId,m.model);
 const cleared=await evaluate("(()=>{const old=window.confirm;window.confirm=()=>true;try{document.getElementById('clearChat').click();return JSON.parse(localStorage.getItem('conscios-lite-v1'))}finally{window.confirm=old}})()");
 assert.equal(cleared.messages.length,0);assert.equal(cleared.lastProvenance,null);
 await evaluate("(()=>{const s=JSON.parse(localStorage.getItem('conscios-lite-v1'));s.messages=[{role:'user',content:'Controlled interruption marker'}];localStorage.setItem('conscios-lite-v1',JSON.stringify(s));const j=JSON.parse(localStorage.getItem('conscios-diagnostics-v1'));j.pending={requestId:'controlled-reload-fixture',model:'fixture',selectedBytes:30};localStorage.setItem('conscios-diagnostics-v1',JSON.stringify(j))})()");
 const oldOrigin=await evaluate('performance.timeOrigin');await cdp('Page.reload');
 await until(()=>evaluate("performance.timeOrigin!=="+JSON.stringify(oldOrigin)+"&&performance.getEntriesByName('conscios-catalog-ready').length>0"),20000,'recovery reload');
 const recovered=await evaluate("({journal:JSON.parse(localStorage.getItem('conscios-diagnostics-v1')),session:JSON.parse(localStorage.getItem('conscios-lite-v1')),settings:JSON.parse(localStorage.getItem('conscios-resource-settings-v1')),retry:!!document.getElementById('retryUnfinished')})");
 assert.equal(recovered.journal.pending,null);assert.ok(recovered.journal.errors.some(e=>e.kind==='interrupted-session'));assert.equal(recovered.session.messages[0].content,'Controlled interruption marker');assert.equal(recovered.settings.inputTokens,1024);assert.ok(recovered.retry);
 console.log('SESSION_UI_RECEIPT '+JSON.stringify({actualBrowser:true,settingsPersisted:true,clearCancelPreserved:true,clearConfirmed:true,exportBlobVerified:true,recoveryFromControlledMarker:true,actualCrash:false}));
 // Real cache inventory, reload and targeted deletion in the same Chrome profile.
 await evaluate("(()=>{document.querySelector('[data-tab=runtime]').click();document.getElementById('inspectModelCache').click()})()");
 const cacheBefore=await until(async()=>{const r=await evaluate("document.getElementById('modelCacheStatus').dataset.result||null");return r&&JSON.parse(r)},60000,'cache inventory');
 console.log('MODEL_CACHE_INVENTORY '+JSON.stringify({id:m.id,report:cacheBefore}));
 const kind=m.file?'gguf':'onnx';assert.equal(cacheBefore[kind].status,'observed');assert.ok(cacheBefore[kind].files>0,'No recognized cached model files');
 await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://huggingface.co/'+m.model+'/resolve/*']});
 await evaluate("(()=>{const s=document.getElementById('browserModel');s.value="+JSON.stringify(m.id)+";s.dispatchEvent(new Event('change'));document.getElementById('largeModelConsent').checked=true;document.getElementById('modelCacheOnly').checked=true;document.getElementById('loadBrowser').click()})()");
 await until(async()=>{const s=await evaluate("document.getElementById('browserStatus').textContent"),bad=await evaluate("document.getElementById('browserStatus').classList.contains('bad')");if(bad)throw Error(s);return s.includes('ready on')},600000,'reload cached model');
 assert.match(await evaluate("document.getElementById('browserStatus').textContent"),/cached weights/);
 await cdp('Network.setBlockedURLs',{urls:[]});
 await evaluate("(()=>{const old=window.confirm;window.confirm=()=>true;try{document.getElementById('clearModelCache').click()}finally{window.confirm=old}})()");
 const cacheAfter=await until(async()=>{const r=await evaluate("document.getElementById('modelCacheStatus').dataset.result||null");return r&&JSON.parse(r)},60000,'clear cache');
 assert.equal(cacheAfter[kind].status,'observed');assert.equal(cacheAfter[kind].files,0);
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('conscios-lite-v1')).messages[0].content"),'Controlled interruption marker');
 console.log('MODEL_CACHE_RECEIPT '+JSON.stringify({backend:kind,filesBefore:cacheBefore[kind].files,filesAfter:cacheAfter[kind].files,reloaded:true,explicitCachedModelPath:true,cacheOnlyRequested:true,pageTargetModelURLBlocked:true,workerNetworkCoverageNotEstablished:true,conversationPreserved:true}));return receipt;
 }catch(error){console.error('MODEL_MATRIX_PRIMARY_FAILURE '+JSON.stringify({id:m.id,reason:String(error.message),stack:error.stack}));throw error}finally{for(const p of pending.values()){clearTimeout(p.timer);p.no(Error('Browser closed'))}pending.clear();ws?.close();child.kill('SIGTERM');await new Promise(ok=>{if(child.exitCode!==null||child.signalCode!==null)ok();else{child.once('exit',ok);setTimeout(()=>{child.kill('SIGKILL');ok()},2000).unref()}});rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:250})}
}
try{
 for(const m of selected){try{receipts.push(await run(m))}catch(e){const receipt={id:m.id,status:'failed-or-blocked',reason:String(e.message)};receipts.push(receipt);console.error('REAL_MODEL_RECEIPT '+JSON.stringify(receipt))}}
 console.log('REAL_MODEL_MATRIX '+JSON.stringify(receipts));
 assert.ok(receipts.every(x=>x.status===(startupOnly?'startup-only':'generated')),'One or more models did not execute successfully');
}finally{await new Promise(ok=>server.close(ok));rmSync(root,{recursive:true,force:true})}
