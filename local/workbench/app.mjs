const $=id=>document.getElementById(id);
const STORE='conscios-lite-v1';
let readLimits=()=>({}),limitsFor,makeInput;
let models=[],isBrowserModel=()=>false,journal;
const saved=loadSaved();
const state={
messages:Array.isArray(saved.messages)?saved.messages.slice(-24):[],
provider:null,providerKind:null,busy:false,lastProvenance:saved.lastProvenance??null,
browserProvider:null,exoProvider:null,exoUI:null
};
function loadSaved(){try{return JSON.parse(localStorage.getItem(STORE)||'{}')}catch{return {}}}
function save(){
try{localStorage.setItem(STORE,JSON.stringify({
  messages:state.messages.slice(-24),
  preferredProvider:state.providerKind??saved.preferredProvider??'auto',
  browserModel:$('browserModel')?.value||saved.browserModel||models[0]?.id,
  exoEndpoint:$('exoEndpoint')?.value||saved.exoEndpoint||null,
  exoModel:$('exoModel')?.value||saved.exoModel||null,
  lastProvenance:state.lastProvenance
}))}catch{}
}
const safeId=()=>crypto.randomUUID?.()??`${Date.now()}-${Math.random().toString(16).slice(2)}`;
function safeHttpOrigin(value){try{const url=new URL(String(value??'').trim());return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.origin:null}catch{return null}}
function pushMessage(message){state.messages.push(message);if(state.messages.length>24)state.messages.splice(0,state.messages.length-24)}
function tone(el,text,tone=''){el.textContent=text;el.className=`status ${tone}`.trim()}
function setHeader(text,tone=''){
$('runtimeLabel').textContent=text;$('runtimeDot').className=`dot ${tone}`.trim();
}
function setBusy(value){
state.busy=value;$('exoEndpoint').disabled=value;$('loadBrowser').disabled=value||!isBrowserModel();$('chooseBrowser').disabled=value;$('chooseExo').disabled=value;$('connectExo').disabled=value;$('send').textContent=value?'Stop':'Send';$('send').classList.toggle('danger',value);$('prompt').disabled=value;
$('messages').setAttribute('aria-busy',String(value));
}
let landscapeMounted=false;
function ensureLandscape(){if(landscapeMounted)return;landscapeMounted=true;import('./landscape-ui.mjs').then(m=>m.mountLandscape($('landscapeMount'),repos=>{state.publicRepos=repos})).catch(e=>{landscapeMounted=false;$('landscapeMount').textContent='Landscape error: '+(e?.message||e)})}
function tab(name){
document.querySelectorAll('.tab').forEach(button=>{const selected=button.dataset.tab===name;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1});
$('chatView').classList.toggle('active',name==='chat');$('runtimeView').classList.toggle('active',name==='runtime');$('landscapeView').classList.toggle('active',name==='landscape');
if(name==='chat')requestAnimationFrame(()=>$('prompt').focus());
if(name==='landscape')ensureLandscape();
}
function renderMessages(){
const root=$('messages');root.innerHTML='';
if(!state.messages.length){
  const empty=document.createElement('div');empty.className='empty';empty.id='emptyState';
  empty.innerHTML='<h1>One conversation. One runtime.</h1><p>Run here or connect exo.</p>';
  root.append(empty);return;
}
for(const message of state.messages){
  const row=document.createElement('article');row.className=`msg ${message.role}`;
  const bubble=document.createElement('div');bubble.className='bubble';bubble.textContent=message.content;
  const meta=document.createElement('div');meta.className='meta';meta.textContent=message.role==='user'?'You':message.provider||'ConsciOS';
  row.append(bubble,meta);root.append(row);
}
requestAnimationFrame(()=>root.scrollTop=root.scrollHeight);
}
function providerLabel(){
if(state.providerKind==='browser')return state.browserProvider?.provenance?.().modelId||'browser';
if(state.providerKind==='exo')return state.exoProvider?.provenance?.().modelId||'exo';
return 'off';
}
function chooseProvider(kind,provider=null){
state.providerKind=kind;state.provider=provider;
$('chooseBrowser').classList.toggle('active',kind==='browser');
$('chooseExo').classList.toggle('active',kind==='exo');
$('browserCard').hidden=kind!=='browser';$('exoCard').hidden=kind!=='exo';
if(provider)setHeader(providerLabel(),'ok');
else setHeader(kind==='browser'?'browser':'exo · connect','warn');
save();
}
function latencyLabel(timing){
const first=timing?.ttftMs,total=timing?.elapsedMs;
if(Number.isFinite(first))return `${(first/1000).toFixed(first<1000?2:1)}s first · ${(total/1000).toFixed(total<1000?2:1)}s total`;
if(Number.isFinite(total))return `${(total/1000).toFixed(total<1000?2:1)}s total`;
return '';
}
function streamBubble(){
const root=$('messages'),row=document.createElement('article'),bubble=document.createElement('div'),meta=document.createElement('div');
row.className='msg assistant';bubble.className='bubble';bubble.textContent='Thinking…';meta.className='meta';meta.textContent=providerLabel();row.append(bubble,meta);root.append(row);root.scrollTop=root.scrollHeight;
let text='',frame=0;const draw=()=>{bubble.textContent=text||'Thinking…';root.scrollTop=root.scrollHeight;frame=0};
return {push(chunk){text+=chunk;if(!frame)frame=requestAnimationFrame(draw)},remove(){if(frame)cancelAnimationFrame(frame);row.remove()}};
}
async function sendMessage(text,{retry=false}={}){
if(state.busy||state.provider?.busy)return;
const prompt=String(text??'').trim();if(!prompt)return;
if(!state.provider){
  tab('runtime');
  tone($('runtimeStatus'),state.providerKind==='exo'?'Connect exo.':'Load a model first.','warn');
  return;
}
if(!retry)pushMessage({role:'user',content:prompt});else if(state.messages.at(-1)?.role!=='user'||state.messages.at(-1)?.content!==prompt)return;
state.lastProvenance=null;$('provenance').textContent='Running…';save();renderMessages();$('prompt').value='';resizePrompt();setBusy(true);
const live=streamBubble();setHeader('responding…','warn');
try{
  const loaded=state.provider?.provenance?.().modelId,selected=models.find(m=>m.id===state.loadedModelId),prefs=readLimits();const request=makeInput(state,limitsFor(prefs,{large:state.providerKind==='browser'&&!!selected?.large,exo:state.providerKind==='exo',smallQwen:state.providerKind==='browser'&&state.loadedModelId==='qwen3-0.6b'}),safeId);journal?.begin({...request.context,requestId:request.input.requestId,model:loaded||providerLabel()});
  const result=await state.provider.infer(request.input,{onText:chunk=>live.push(String(chunk??''))});live.remove();
  if(result.status==='cancelled'){
    pushMessage({role:'assistant',content:'Stopped.',provider:'system'});
    state.lastProvenance={provider:result.provider,timing:result.timing,requestId:result.requestId,status:'cancelled',context:request.context};
    $('provenance').textContent=JSON.stringify(state.lastProvenance,null,2);save();renderMessages();setHeader(providerLabel(),'ok');return;
  }
  if(result.status!=='ok')throw new Error(result.failure||`Inference ${result.status}`);
  const content=String(result.content?.text??result.content?.result??'').trim();
  if(!content)throw new Error('Empty response.');
  const p=result.provider??state.provider.provenance?.()??{};const cb=result.timing?.inferenceBoundary?.contextBudget;if(cb?.omittedMessages)journal?.event('context-compacted',cb);
  pushMessage({role:'assistant',content,provider:p.modelId||p.kind||'ConsciOS'});
  state.lastProvenance={provider:p,timing:result.timing,requestId:result.requestId,causalSourceIds:result.causalSourceIds,context:request.context};
  $('provenance').textContent=JSON.stringify(state.lastProvenance,null,2);
  setHeader(`${providerLabel()}${latencyLabel(result.timing)?` · ${latencyLabel(result.timing)}`:''}`,'ok');save();renderMessages();
}catch(error){
  live.remove();journal?.error('inference',error?.message||error);$('provenance').textContent='Request failed; see session diagnostics.';save();alert(`Runtime error: ${error?.message||error}`);
  if(state.providerKind==='browser'&&!String(error?.message).includes('CONSCIOS_CONTEXT_LIMIT')){const failed=state.browserProvider;state.browserProvider=state.provider=null;await Promise.resolve(failed?.dispose?.()).catch(e=>journal?.error('inference',e?.message||e));}
  setHeader('error','bad');renderMessages();
}finally{journal?.end();setBusy(false);$('prompt').focus()}
}
const browserRuntime=()=>import('./browser-runtime.mjs');
const exoRuntime=()=>import('./exo-runtime.mjs');
function progressValue(e){const n=Number(e?.progress);return Number.isFinite(n)?Math.max(0,Math.min(100,n<=1?n*100:n)):null}
async function loadBrowser(){
if(state.busy||$('loadBrowser').disabled)return;
const modelId=$('browserModel').value;
if(!isBrowserModel())return;
if(models.find(m=>m.id===modelId)?.large&&!$('largeModelConsent').checked){tone($('browserStatus'),'Acknowledge the experimental download and memory requirements first.','warn');return;}
$('loadBrowser').disabled=true;$('browserModel').disabled=true;$('chooseBrowser').disabled=true;$('chooseExo').disabled=true;$('connectExo').disabled=true;$('browserProgress').hidden=false;tone($('browserStatus'),'Starting…','warn');
try{
  const prior=state.browserProvider;if(state.providerKind==='browser')state.provider=null;state.browserProvider=null;await prior?.dispose?.();
  const runtime=await browserRuntime();
  const loaded=await runtime.loadBrowserProvider({
    modelId,ggufContext:limitsFor(readLimits()).ggufContext,
    onProgress:event=>{
      const pct=progressValue(event);if(pct!==null)$('browserProgress').value=pct;
      const file=event?.file||event?.name||event?.status||'model';
      tone($('browserStatus'),`Loading ${file}${pct!==null?` · ${Math.round(pct)}%`:''}`,'warn');
    }
  });
  $('browserBackend').textContent=loaded.execution.reason;
  state.loadedModelId=modelId;state.browserProvider=loaded.provider;state.provider=loaded.provider;state.providerKind='browser';
  tone($('browserStatus'),`${loaded.manifest.label} ready on ${loaded.execution.device} · local runtime.`,'ok');
  tone($('runtimeStatus'),'Worker ready.','ok');setHeader(providerLabel(),'ok');save();
}finally{$('loadBrowser').disabled=false;$('browserModel').disabled=false;$('chooseBrowser').disabled=false;$('chooseExo').disabled=false;$('connectExo').disabled=false}
}
function defaultExoEndpoint(){
const params=new URLSearchParams(location.search),explicit=params.get('endpoint');
if(explicit)return explicit.replace(/\/$/,'');
if(saved.exoEndpoint)return String(saved.exoEndpoint).replace(/\/$/,'');
if(location.protocol==='https:')return 'http://localhost:52415';
return `http://${location.hostname||'localhost'}:52415`;
}
function disconnectExo(){
state.exoProvider=state.exoUI=null;if(state.providerKind==='exo'){state.provider=null;setHeader('exo · connect','warn')}
for(const id of ['exoModel','exoTools','exoMetrics'])$(id).innerHTML='';
}
async function connectExo({quiet=false}={}){
if(state.busy||state.exoProvider?.busy)return;
const modelId=state.exoProvider?.modelId||$('exoModel').value||saved.exoModel;
disconnectExo();chooseProvider('exo');setBusy(true);
try{
  const runtime=await exoRuntime(),endpoint=runtime.normalizeExoEndpoint($('exoEndpoint').value);$('exoEndpoint').value=endpoint;$('openExo').href=endpoint;
  if(runtime.isMixedExoContent(endpoint))throw Error('HTTPS cannot call local exo. Use the LAN launcher.');
  if(!quiet)tone($('exoStatus'),'Connecting…','warn');
  const {provider,capabilities}=await runtime.connectExoProvider({endpoint,modelId});
  state.exoProvider=provider;
  state.exoUI=runtime.mountExoLibrary({provider,capabilities,onSelect:id=>{if(state.exoProvider!==provider||state.providerKind!=='exo')return;state.provider=id?provider:null;setHeader(providerLabel(),id?'ok':'warn');save()}});
  state.provider=provider.modelId?provider:null;
  tone($('runtimeStatus'),'exo connected.','ok');setHeader(providerLabel(),state.provider?'ok':'warn');
  save();return capabilities;
}catch(e){disconnectExo();throw e}finally{setBusy(false)}
}
function resizePrompt(){
const el=$('prompt');el.style.height='auto';el.style.height=`${Math.min(180,Math.max(44,el.scrollHeight))}px`;
}
async function init(){
const catalog=await import('./model-catalog.mjs');
({models,isBrowser:isBrowserModel}=catalog.mountModelCatalog($('browserModel'),$('loadBrowser'),saved.browserModel));
$('exoEndpoint').value=defaultExoEndpoint();const safeExo=safeHttpOrigin($('exoEndpoint').value);if(safeExo)$('openExo').href=safeExo;else $('openExo').removeAttribute('href');
if(state.lastProvenance)$('provenance').textContent=JSON.stringify(state.lastProvenance,null,2);
renderMessages();
$('browserBackend').textContent='Auto · WebGPU / WASM';
const params=new URLSearchParams(location.search);
const requested=params.get('provider')||saved.preferredProvider||'auto';
const settings=await import('./resource-settings.mjs');limitsFor=settings.effectiveSettings;readLimits=settings.mountResourceSettings($('clearChat').parentElement,localStorage,state);makeInput=(await import('./conversation-input.mjs')).conversationInput;
journal=(await import('./session-logs.mjs')).mountSessionLogs({state,save,render:renderMessages,tone,setBusy,readLimits,retry:()=>{const m=state.messages.at(-1);if(m?.role==='user')sendMessage(m.content,{retry:true})}});
performance.mark('conscios-catalog-ready');
if(requested==='exo'){
  chooseProvider('exo');
  try{await connectExo({quiet:true})}catch(error){tone($('exoStatus'),String(error?.message||error),'warn');tone($('runtimeStatus'),'exo unavailable · no fallback.','warn')}
  return;
}
if(requested==='auto'&&location.protocol==='http:'){
  chooseProvider('exo');
  try{await connectExo({quiet:true});return}catch(error){tone($('exoStatus'),String(error?.message||error),'warn')}
}
chooseProvider('browser');
tone($('runtimeStatus'),journal.interrupted?'Previous request interrupted. History retained; reload model.':'Load a model.','warn');
}
document.querySelectorAll('.tab').forEach(button=>{
button.addEventListener('click',()=>tab(button.dataset.tab));
button.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
  const tabs=[...document.querySelectorAll('.tab')],index=tabs.indexOf(button),delta=event.key==='ArrowRight'?1:-1,next=tabs[(index+delta+tabs.length)%tabs.length];
  event.preventDefault();next.focus();tab(next.dataset.tab);
});
});
$('chooseBrowser').addEventListener('click',()=>chooseProvider('browser',state.browserProvider));
$('chooseExo').addEventListener('click',()=>chooseProvider('exo',state.exoProvider?.modelId?state.exoProvider:null));
$('loadBrowser').addEventListener('click',()=>loadBrowser().catch(error=>{journal?.error('model-load',error?.message||error);tone($('browserStatus'),String(error?.message||error),'bad');setHeader('error','bad');$('loadBrowser').disabled=false}));
$('connectExo').addEventListener('click',()=>connectExo().catch(error=>{tone($('exoStatus'),String(error?.message||error),'bad');setHeader('exo offline','bad')}));
$('exoEndpoint').addEventListener('change',async()=>{if(state.busy||state.exoProvider?.busy){$('exoEndpoint').value=state.exoProvider?.endpoint||saved.exoEndpoint||'';return}disconnectExo();try{const runtime=await exoRuntime(),endpoint=runtime.normalizeExoEndpoint($('exoEndpoint').value);$('exoEndpoint').value=endpoint;$('openExo').href=endpoint;tone($('exoStatus'),'Address changed. Connect again.','warn');save()}catch(error){$('openExo').removeAttribute('href');tone($('exoStatus'),String(error?.message||error),'bad')}});
$('composer').addEventListener('submit',event=>{event.preventDefault();if(state.busy){state.provider?.cancel?.();return}sendMessage($('prompt').value)});
$('prompt').addEventListener('input',resizePrompt);
$('prompt').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('composer').requestSubmit()}});
window.addEventListener('online',()=>setHeader(providerLabel(),state.provider?'ok':'warn'));
window.addEventListener('offline',()=>setHeader('offline','warn'));
init().catch(error=>{tone($('runtimeStatus'),String(error?.message||error),'bad');setHeader('startup error','bad')});
