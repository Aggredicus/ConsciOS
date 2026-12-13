import {COMPACT_MODELS} from '../../runtime/models/compact-models.mjs';
import {GGUF_MODELS} from '../../runtime/models/gguf-models.mjs';
export const browserModels=[...COMPACT_MODELS.map(m=>({id:m.id,label:m.label,large:!!m.experimentalMobile,weights:m.approximatePrimaryWeightMB})),...GGUF_MODELS];
const size=mb=>mb>=1000?(mb/1000).toFixed(2)+' GB':mb+' MB';
export function mountModelCatalog(select,load,preferred){
 const doc=select.ownerDocument,notice=doc.createElement('div');
 const desktop=doc.createElement('details');desktop.id='desktopLibrary';desktop.className='card';desktop.innerHTML='<summary>Desktop model library · 128 GiB</summary>';doc.getElementById('runtimeStatus').closest('section').after(desktop);desktop.addEventListener('toggle',async()=>{if(!desktop.open||desktop.dataset.loaded)return;desktop.dataset.loaded='1';try{(await import('./desktop-library.mjs')).mountDesktopLibrary(desktop)}catch(e){desktop.dataset.loaded='';desktop.append(doc.createTextNode(String(e.message||e)))}});
 notice.innerHTML='<p class="small muted" id="modelNoticeText"></p><label class="small" id="largeModelNotice" hidden><input type="checkbox" id="largeModelConsent"> Approve experimental download.</label>';
 select.parentElement.after(notice);
 select.replaceChildren();for(const backend of ['onnx','gguf']){
 const group=doc.createElement('optgroup');group.label=backend==='onnx'?'ONNX · browser':'GGUF · experimental browser CPU';
 for(const m of browserModels.filter(m=>(m.backend||'onnx')===backend)){const opt=doc.createElement('option');opt.value=m.id;opt.textContent=m.label+' · '+(m.mb?size(m.mb):size(m.weights.webgpu)+' GPU / '+size(m.weights.wasm)+' CPU');group.append(opt)}select.append(group)}
 if(browserModels.some(m=>m.id===preferred))select.value=preferred;
 const refresh=()=>{const m=browserModels.find(x=>x.id===select.value);doc.getElementById('largeModelNotice').hidden=!m?.large;doc.getElementById('largeModelConsent').checked=false;doc.getElementById('modelNoticeText').textContent=m?.requiresIsolation&&!globalThis.crossOriginIsolated?'Requires isolated test host (COOP/COEP).':m?.large?'Experimental: download size is not RAM required. Use Wi-Fi. Loading may fail.':'Local inference.';load.disabled=!m};
 select.addEventListener('change',refresh);refresh();return {models:browserModels,isBrowser:()=>browserModels.some(m=>m.id===select.value)};
}
