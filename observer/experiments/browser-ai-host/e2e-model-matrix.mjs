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

const manifests=[...COMPACT_MODELS,...GGUF_MODELS],ids=process.argv.slice(2).filter(x=>!x.startsWith('--'));
const selected=process.argv.includes('--all')?manifests:manifests.filter(m=>(ids.length?ids:['qwen3.5-4b']).includes(m.id));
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
 res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'credentialless','Cache-Control':'no-store'});res.end(readFileSync(file));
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
 assert.equal(await evaluate('crossOriginIsolated'),true);
 await evaluate(`(()=>{document.querySelector('[data-tab="runtime"]').click();const s=document.getElementById('browserModel');s.value=${JSON.stringify(m.id)};s.dispatchEvent(new Event('change'));document.getElementById('largeModelConsent').checked=true;document.getElementById('loadBrowser').click()})()`);
 let previous='';
 await until(async()=>{const s=await evaluate("document.getElementById('browserStatus').textContent"),bad=await evaluate("document.getElementById('browserStatus').classList.contains('bad')");if(bad)throw Error(s);if(s!==previous){previous=s;if(!s.includes('%'))console.log(m.id+' '+s)}return s.includes('ready on')},Number(process.env.CONSCIOS_MODEL_LOAD_TIMEOUT_MS)||600000,'actual model load');
 const marker=randomBytes(5).toString('hex'),prompt='What is 17 + 25? Answer briefly. Include this unique marker exactly: '+marker;
 await evaluate(`(()=>{document.querySelector('[data-tab="chat"]').click();document.getElementById('prompt').value=${JSON.stringify(prompt)};document.getElementById('composer').requestSubmit()})()`);
 await until(()=>evaluate("document.querySelectorAll('.msg.assistant').length>0&&document.getElementById('messages').getAttribute('aria-busy')==='false'"),180000,'actual generation');
 const result=await evaluate(`({text:document.querySelector('.msg.assistant:last-of-type .bubble')?.textContent||document.querySelector('.msg.assistant .bubble')?.textContent,provenance:JSON.parse(localStorage.getItem('conscios-lite-v1')||'{}').lastProvenance})`);
 assert.ok(result.text&&!/^Runtime error:|^Stopped\.$/.test(result.text),'no successful generated output');
 assert.equal(result.provenance?.provider?.modelId,m.model);assert.equal(result.provenance?.provider?.revision,m.revision);assert.equal(result.provenance?.provider?.remoteInference,false);
 assert.ok(result.provenance.requestId&&Number.isFinite(result.provenance.timing?.elapsedMs));
 const receipt={id:m.id,status:'generated',model:result.provenance.provider,elapsedMs:result.provenance.timing.elapsedMs,output:result.text,outputSha256:createHash('sha256').update(result.text).digest('hex'),arithmeticCorrect:/\b42\b/.test(result.text),markerRetained:result.text.includes(marker)};
 console.log('REAL_MODEL_RECEIPT '+JSON.stringify(receipt));return receipt;
 }finally{for(const p of pending.values()){clearTimeout(p.timer);p.no(Error('Browser closed'))}pending.clear();ws?.close();child.kill('SIGTERM');await new Promise(ok=>{if(child.exitCode!==null||child.signalCode!==null)ok();else{child.once('exit',ok);setTimeout(()=>{child.kill('SIGKILL');ok()},2000).unref()}});rmSync(dir,{recursive:true,force:true})}
}
try{
 for(const m of selected){try{receipts.push(await run(m))}catch(e){const receipt={id:m.id,status:'failed-or-blocked',reason:String(e.message)};receipts.push(receipt);console.error('REAL_MODEL_RECEIPT '+JSON.stringify(receipt))}}
 console.log('REAL_MODEL_MATRIX '+JSON.stringify(receipts));
 assert.ok(receipts.every(x=>x.status==='generated'),'One or more models did not execute successfully');
}finally{await new Promise(ok=>server.close(ok));rmSync(root,{recursive:true,force:true})}
