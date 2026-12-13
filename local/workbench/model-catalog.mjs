import {COMPACT_MODELS} from '../../runtime/models/compact-models.mjs';
export const browserModels=COMPACT_MODELS.map(m=>({id:m.id,label:m.label,large:!!m.experimentalMobile,weights:m.approximatePrimaryWeightMB}));
export const nativeModels=Object.freeze([
 {id:'gemma4-e2b',label:'Gemma 4 E2B · LiteRT',source:'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm'},
 {id:'gemma4-e4b',label:'Gemma 4 E4B · LiteRT',source:'https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm'},
 {id:'qwen3.5-4b',label:'Qwen3.5 4B · GGUF',source:'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF'},
 {id:'qwen3.5-9b',label:'Qwen3.5 9B · GGUF',source:'https://huggingface.co/unsloth/Qwen3.5-9B-GGUF'},
 {id:'gemma4-12b',label:'Gemma 4 12B · GGUF',source:'https://huggingface.co/ggml-org/gemma-4-12B-it-GGUF'}
]);
const size=mb=>mb>=1000?(mb/1000).toFixed(2)+' GB':mb+' MB';
export function mountModelCatalog(select,load,preferred){
 const doc=select.ownerDocument;
 const notice=doc.createElement('div');
 notice.innerHTML='<p class="small muted" id="modelNoticeText"></p><label class="small" id="largeModelNotice" hidden><input type="checkbox" id="largeModelConsent"> I approve the experimental larger model download.</label><p id="nativeModelNotice" hidden><a class="link" id="nativeModelSource" target="_blank" rel="noopener noreferrer">View native model source</a></p>';
 select.parentElement.after(notice);
 const add=(name,models,native)=>{const group=doc.createElement('optgroup');group.label=name;for(const m of models){const opt=doc.createElement('option');opt.value=m.id;opt.textContent=native?m.label:m.label+' · '+size(m.weights.webgpu)+' GPU / '+size(m.weights.wasm)+' CPU'+(m.large?' (experimental)':'');group.append(opt)}select.append(group)};
 select.replaceChildren();add('Browser loading',browserModels,false);add('Native runtime · not integrated',nativeModels,true);
 if(browserModels.some(m=>m.id===preferred))select.value=preferred;
 const refresh=()=>{const m=browserModels.find(x=>x.id===select.value),n=nativeModels.find(x=>x.id===select.value);doc.getElementById('largeModelNotice').hidden=!m?.large;doc.getElementById('largeModelConsent').checked=false;doc.getElementById('nativeModelNotice').hidden=!n;if(n)doc.getElementById('nativeModelSource').href=n.source;doc.getElementById('modelNoticeText').textContent=n?'Requires a separate installed native runtime. ConsciOS cannot load this model in the browser yet.':m?.large?'Experimental: weights are download estimates, not RAM requirements. Use Wi-Fi; loading may fail.':'Local inference on this device.';load.disabled=!m};
 select.addEventListener('change',refresh);refresh();return {models:browserModels,isBrowser:()=>browserModels.some(m=>m.id===select.value)};
}
