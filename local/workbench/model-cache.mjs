import {COMPACT_MODELS} from '../../runtime/models/compact-models.mjs';
import {GGUF_MODELS} from '../../runtime/models/gguf-models.mjs';
const hub='https://huggingface.co/',onnxCache='transformers-cache';
const ggufUrl=m=>hub+m.model+'/resolve/'+m.revision+'/'+m.file;
const ggufURLs=GGUF_MODELS.map(ggufUrl);
const isOnnx=url=>COMPACT_MODELS.some(m=>url.startsWith(hub+m.model+'/resolve/'+encodeURIComponent(m.revision)+'/'));
const defaultImport=()=>import('https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/index.js');
// Use existing caches: do not copy gigabyte weights into an application-specific duplicate.
export async function inspectModelCache({scope=globalThis,importGGUF=defaultImport,clear=false}={}){
 const report={onnx:{status:'unavailable',files:0},gguf:{status:'unavailable',files:0,bytes:0},errors:[]};
 if(scope.caches)try{
  if((await scope.caches.keys()).includes(onnxCache)){
   const c=await scope.caches.open(onnxCache),keys=(await c.keys()).filter(k=>isOnnx(k.url));
   if(clear)for(const k of keys)await c.delete(k);
   report.onnx.files=(await c.keys()).filter(k=>isOnnx(k.url)).length;
  }
  report.onnx.status='observed';
 }catch(e){report.errors.push('ONNX: '+String(e.message||e))}
 if(scope.navigator?.storage?.getDirectory)try{
  const {CacheManager}=await importGGUF(),manager=new CacheManager();
  const names=new Set(await Promise.all(ggufURLs.map(url=>manager.getNameFromURL(url))));
  const known=e=>ggufURLs.includes(e.metadata?.originalURL)||names.has(e.name);
  if(clear)await manager.deleteMany(known);
  const files=(await manager.list()).filter(known);
  report.gguf={status:'observed',files:files.length,bytes:files.reduce((n,f)=>n+(Number.isFinite(f.size)?f.size:0),0)};
 }catch(e){report.errors.push('GGUF: '+String(e.message||e))}
 try{const s=scope.navigator?.storage;report.persistent=typeof s?.persisted==='function'?await s.persisted():null;const est=await s?.estimate?.();report.originUsageBytes=Number.isFinite(est?.usage)?est.usage:null;report.originQuotaBytes=Number.isFinite(est?.quota)?est.quota:null}catch{}
 return report;
}
export function mountModelCache({state,lock,onUnloaded,log}){
 const doc=document,$=id=>doc.getElementById(id),anchor=$('browserStatus'),section=doc.createElement('details');section.innerHTML='<summary>Model cache</summary><p class="small muted">Model files are reused automatically on this browser and site. Loading into RAM still takes time. Cache storage is not guaranteed; another site or private browser uses a separate cache. No conversation or diagnostic logs are removed.</p>';
 const only=doc.createElement('label');only.innerHTML='<input id="modelCacheOnly" type="checkbox"> Cache-only loading (no missing model weight downloads)';section.append(only);
 const status=doc.createElement('p');status.id='modelCacheStatus';status.className='small';status.setAttribute('role','status');
 const size=n=>Number.isFinite(n)?(n/1e9).toFixed(2)+' GB':'unknown';
 const show=r=>{status.textContent='ONNX: '+(r.onnx.status==='observed'?r.onnx.files+' recognized files':r.onnx.status)+' · GGUF: '+(r.gguf.status==='observed'?r.gguf.files+' recognized files ('+size(r.gguf.bytes)+')':r.gguf.status)+' · Site storage: '+size(r.originUsageBytes)+' / '+size(r.originQuotaBytes)+' · Persistent storage: '+(r.persistent===true?'granted':r.persistent===false?'not granted':'unknown')+'. File presence does not guarantee a complete model.'+(r.errors.length?' '+r.errors.join('; '):'');status.dataset.result=JSON.stringify(r)};
 const action=(id,label,fn)=>{const b=doc.createElement('button');b.id=id;b.type='button';b.textContent=label;b.onclick=async()=>{if(state.busy||$('loadBrowser').disabled)return;lock(true);status.textContent='Working…';delete status.dataset.result;try{await fn()}catch(e){status.textContent=String(e.message||e);log?.('model-cache',e.message||e)}finally{lock(false)}};section.append(b)};
 action('inspectModelCache','Check cached models',async()=>show(await inspectModelCache()));
 action('persistModelCache','Protect cached models',async()=>{if(!navigator.storage?.persist)throw Error('Persistent storage request unavailable');await navigator.storage.persist();show(await inspectModelCache())});
 action('clearModelCache','Clear model cache',async()=>{
  if(!confirm('Unload the browser model and delete cached files for all ten catalog models on this site? Other apps sharing the same site and exact weights may need to download them again. Conversations and logs stay intact.'))return;
  const p=state.browserProvider;state.browserProvider=null;state.loadedModelId=null;if(state.providerKind==='browser')state.provider=null;
  await p?.dispose?.();onUnloaded();const r=await inspectModelCache({clear:true});show(r);if(r.errors.length)log?.('model-cache',r.errors.join('; '));
 });
 section.append(status);anchor.after(section);
}
