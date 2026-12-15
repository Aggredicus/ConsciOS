import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {existsSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';

const chrome=[process.env.CONSCIOS_BROWSER_BINARY,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean).find(existsSync);
if(!chrome)throw Error('REAL MODEL TEST BLOCKED: Chrome not installed');
const dir=mkdtempSync(join(tmpdir(),'conscios-neural-')),artifact=readFileSync('local/cognitive-preview/standalone.html');
const server=createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(artifact)});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='',ws;child.stderr.on('data',d=>{stderr=(stderr+d.toString()).slice(-4000)});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){if(child.exitCode!==null)throw Error('Chrome exited: '+stderr);const result=await fn();if(result)return result;await delay(500)}throw Error('Timed out: '+label)}
let id=0;const pending=new Map();
try{
 const port=await until(()=>{try{return Number(readFileSync(join(dir,'DevToolsActivePort'),'utf8').split('\n')[0])||null}catch{return null}},15000,'browser startup');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const target=targets.find(t=>t.type==='page');assert.ok(target,'No browser page');
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',()=>reject(Error('CDP WebSocket failed')),{once:true})});
 ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(!m.id)return;const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)});
 function cdp(method,params={}){return new Promise((resolve,reject)=>{const key=++id;const timer=setTimeout(()=>{pending.delete(key);reject(Error('CDP timeout: '+method))},15000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}))})}
 async function evaluate(expression){const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text+' '+(r.exceptionDetails.exception?.description||''));return r.result?.value}
 await cdp('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await until(()=>evaluate("document.readyState==='complete'&&!!document.getElementById('modelLoad')"),15000,'preview document');
 // Actual UI path. First check a bad model ID in the real worker; no network should be needed.
 await evaluate("document.getElementById('modelChoice').value='';document.getElementById('modelLoad').click()");
 await until(async()=>{const status=await evaluate("document.getElementById('modelStatus').textContent");return status.includes('Load failed')?status:null},15000,'worker invalid-model rejection');
 console.log('Real Chrome worker negative control passed; starting pinned SmolLM2 model download and CPU inference.');
 await evaluate("document.getElementById('modelChoice').value='smollm2-135m-instruct';document.getElementById('backendChoice').value='wasm';document.getElementById('modelLoad').click()");
 let lastStatus='';
 await until(async()=>{const s=await evaluate("document.getElementById('modelStatus').textContent");if(s!==lastStatus){lastStatus=s;if(s.includes('Load failed'))throw Error(s);if(!s.startsWith('Loading'))console.log('Model status: '+s)}return s.includes('Model loaded on wasm')},240000,'pinned model load');
 const marker='The greenhouse contains a blue watering can.';
 await evaluate("document.getElementById('observations').value="+JSON.stringify(marker)+";document.getElementById('neuralRun').click()");
 await until(async()=>{const s=await evaluate("document.getElementById('modelStatus').textContent");if(s.includes('No successful neural output')||s.includes('Execution failed'))throw Error(s+' '+await evaluate("document.getElementById('neuralResult').textContent"));return s.includes('Local worker returned a model execution receipt')},180000,'actual model generation');
 const receipt=JSON.parse(await evaluate("document.getElementById('neuralEvidence').textContent")),n=receipt.neural;
 assert.equal(n.status,'ok');assert.equal(n.evidenceClass,'browser-worker');assert.equal(n.modelInvoked,true);
 assert.equal(n.receipt.provenance.executionThread,'dedicated-worker');assert.equal(n.receipt.provenance.device,'wasm');assert.equal(n.receipt.provenance.remoteInference,false);assert.match(n.receipt.provenance.modelId,/SmolLM2-135M-Instruct-ONNX/);
 assert.equal(receipt.state.guardian.decision,'allow');assert.equal(receipt.stages.length,11);assert.ok(n.text.trim());
 const hash=s=>createHash('sha256').update(s).digest('hex');
 const msg=[...n.request.messages];msg.splice(1,0,{role:'system',content:'Declared ConsciOS context artifacts (and only these artifacts):\n'+JSON.stringify(n.request.contextManifest)});
 assert.equal(n.receipt.telemetry.inferenceBoundary.inputHash,hash(JSON.stringify(msg)));
 assert.equal(n.receipt.telemetry.inferenceBoundary.outputHash,hash(n.receipt.text));
 assert.ok(n.request.contextManifest.some(x=>x.content.includes(marker)));
 console.log('REAL NEURAL PREVIEW PASS '+JSON.stringify({model:n.receipt.provenance,output:n.text,timing:n.receipt.telemetry,causalParents:n.causalParents}));
}catch(error){console.error('REAL NEURAL PREVIEW FAILED OR BLOCKED: '+error.message);throw error}
finally{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Browser closed'))}pending.clear();ws?.close();child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else{child.once('exit',resolve);setTimeout(()=>{child.kill('SIGKILL');resolve()},2000).unref()}});await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true})}
