// Published artifact sizes (decimal GB), not measurements of runtime RAM.
export const DESKTOP_MODELS=Object.freeze([
 ['Qwen3.5 9B','Qwen3.5-9B','Q5_K_M',7.11,'bartowski/Qwen_Qwen3.5-9B-GGUF','Dense'],
 ['GPT-OSS 20B','gpt-oss-20b','MXFP4',12.1,'ggml-org/gpt-oss-20b-GGUF','MoE'],
 ['Qwen3.5 27B','Qwen3.5-27B','Q4_K_M',17.98,'bartowski/Qwen_Qwen3.5-27B-GGUF','Dense'],
 ['Gemma 4 31B','gemma-4-31B-it','Q4_K_M',19.6,'bartowski/google_gemma-4-31B-it-GGUF','Dense'],
 ['Qwen3.6 35B-A3B','Qwen3.6-35B-A3B','Q4_K_M',22.29,'bartowski/Qwen_Qwen3.6-35B-A3B-GGUF','MoE · 3B active'],
 ['DeepSeek R1 Distill 70B','DeepSeek-R1-Distill-Llama-70B','Q4_K_M',42.52,'bartowski/DeepSeek-R1-Distill-Llama-70B-GGUF','Dense'],
 ['GPT-OSS 120B','gpt-oss-120b','MXFP4',63.4,'ggml-org/gpt-oss-120b-GGUF','MoE'],
 ['Qwen3.5 122B-A10B','Qwen3.5-122B-A10B','Q4_K_M',77.62,'bartowski/Qwen_Qwen3.5-122B-A10B-GGUF','MoE · 10B active']
].map(([name,search,quant,weightGB,repo,architecture])=>Object.freeze({name,search,quant,weightGB,repo,architecture})));
export function estimateDesktopFit(weightGB,ramGiB,reserveGiB=16){
 if(![weightGB,ramGiB,reserveGiB].every(Number.isFinite)||weightGB<=0||ramGiB<=0||reserveGiB<0||reserveGiB>=ramGiB)throw Error('Invalid memory budget');
 const weightGiB=weightGB*1e9/2**30,estimatedGiB=weightGiB*1.25+reserveGiB;
 return {weightGiB,estimatedGiB,remainingGiB:ramGiB-estimatedGiB,classification:estimatedGiB>ramGiB?'over estimate':estimatedGiB>ramGiB*.85?'tight estimate':'within estimate'};
}
export function mountDesktopLibrary(root){
 const doc=root.ownerDocument,el=(tag,text)=>{const n=doc.createElement(tag);if(text)n.textContent=text;return n};
 const note=el('p','Native desktop candidates, not browser downloads. GGUF sizes are published examples; exo formats may differ. Estimates reserve OS RAM and add 25% of weight size for runtime overhead. Context, GPU VRAM, architecture and backend can change actual fit. No device test yet.');
 note.className='small muted';root.append(note);
 const fields=el('div');fields.className='field';const input=(label,value,min,max)=>{const l=el('label',label),n=el('input');n.id=label.startsWith('Installed')?'desktopRam':'desktopReserve';n.type='number';n.min=min;n.max=max;n.step=1;n.value=value;n.className='full';l.append(n);fields.append(l);return n};
 const ram=input('Installed RAM (GiB)',128,16,2048),reserve=input('Reserve (GiB)',16,0,512);root.append(fields);
 const rows=el('div');rows.id='desktopModels';root.append(rows);
 const render=()=>{rows.replaceChildren();try{
 for(const m of DESKTOP_MODELS){const fit=estimateDesktopFit(m.weightGB,Number(ram.value),Number(reserve.value)),item=el('div'),title=el('b',m.name),source=el('a','Published weights');
 item.className='field';source.href='https://huggingface.co/'+m.repo;source.target='_blank';source.rel='noopener noreferrer';source.className='link';
 item.append(title,el('p',m.architecture+' · '+m.quant+' · '+m.weightGB+' GB weights · ~'+Math.ceil(fit.estimatedGiB)+' GiB total budget · '+fit.classification),source);
 const search=el('button','Find in connected exo');search.type='button';search.onclick=()=>{const filter=doc.getElementById('exoFilter');if(!filter||doc.getElementById('exoCard')?.hidden){alert('Open and connect to your desktop exo runtime first. Search for '+m.search+' in its native catalog.');return}filter.value=m.search;filter.dispatchEvent(new Event('input'));doc.getElementById('exoCard')?.scrollIntoView({block:'start'});};
 item.append(search);rows.append(item)}
 }catch(e){rows.textContent=e.message}};ram.oninput=reserve.oninput=render;render();
}
