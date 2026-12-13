// Operator resource settings; not proof of hardware capacity.
export const SETTINGS_KEY='conscios-resource-settings-v1';
const ranges={inputTokens:[256,32768],outputTokens:[128,8192],historyPairs:[0,11],contextBytes:[1024,262144],ggufContext:[1024,32768]};
export function validateSettings(value={}){
 const out={};for(const [key,[min,max]] of Object.entries(ranges)){const v=value?.[key];if(v===null||v===undefined||v==='')continue;if(!Number.isSafeInteger(v)||v<min||v>max)throw Error(key+' must be an integer from '+min+' to '+max);out[key]=v}return out;
}
export function effectiveSettings(value,{large=false,exo=false,smallQwen=false}={}){
 const v=validateSettings(value);
 return {inputTokens:v.inputTokens??(large?1536:4096),outputTokens:v.outputTokens??(large?512:exo||smallQwen?8192:4096),historyPairs:v.historyPairs??(exo?5:3),contextBytes:v.contextBytes??(exo?16000:6000),ggufContext:v.ggufContext??2048};
}
export function mountResourceSettings(anchor,storage,state){
 let settings={};try{settings=validateSettings(JSON.parse(storage.getItem(SETTINGS_KEY)||'{}'))}catch{}
 const doc=anchor.ownerDocument,box=doc.createElement('details');box.innerHTML='<summary>Resource limits</summary><p class="small muted">Empty fields use automatic defaults. Larger limits may exhaust memory. GGUF allocation changes require model reload. ONNX limits apply to the next request; actual model capacity still applies. exo uses history, byte and response limits; input tokens depend on its runtime.</p>';
 const fields={inputTokens:'Maximum ONNX input tokens',outputTokens:'Maximum response tokens',historyPairs:'Previous conversation pairs supplied to model',contextBytes:'Maximum conversation context bytes',ggufContext:'GGUF allocated context tokens (reload required)'};
 const inputs={};for(const [k,label] of Object.entries(fields)){const l=doc.createElement('label'),n=doc.createElement('input');n.id='resource-'+k;n.type='number';n.min=ranges[k][0];n.max=ranges[k][1];n.step=1;n.placeholder='Auto';n.value=settings[k]??'';l.textContent=label;l.append(n);box.append(l);inputs[k]=n}
 const status=doc.createElement('p');status.className='small';status.setAttribute('role','status');
 const apply=doc.createElement('button');apply.type='button';apply.id='applyResources';apply.textContent='Apply resource limits';apply.onclick=()=>{if(state.busy)return;try{const next=validateSettings(Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.value===''?null:Number(n.value)])));if(Object.keys(next).length&&!confirm('Custom limits may exhaust memory, omit earlier context or crash the browser. Apply?'))return;storage.setItem(SETTINGS_KEY,JSON.stringify(next));settings=next;status.textContent='Saved. New requests use these limits; reload GGUF for allocation changes.'}catch(e){status.textContent=e.message}};
 const reset=doc.createElement('button');reset.type='button';reset.textContent='Restore automatic limits';reset.onclick=()=>{if(state.busy)return;try{storage.removeItem(SETTINGS_KEY);settings={};Object.values(inputs).forEach(n=>n.value='');status.textContent='Automatic limits restored; reload GGUF if needed.'}catch(e){status.textContent=e.message}};
 box.append(apply,reset,status);anchor.after(box);return ()=>settings;
}
