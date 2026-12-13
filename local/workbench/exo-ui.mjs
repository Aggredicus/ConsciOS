import {fmt,modelText,benchmarkText,previewSummary} from './exo-format.mjs';
const $=id=>document.getElementById(id);
export function mountExoLibrary({provider,capabilities,onSelect=()=>{}}={}){
  const select=$('exoModel'),tools=$('exoTools'),metrics=$('exoMetrics'),status=$('exoStatus');
  if(!select||!tools)return null;
  tools.innerHTML='<div class="field"><label for="exoFilter">Filter models</label><input id="exoFilter" class="full" placeholder="Qwen, Llama, Gemma…"></div><div class="row" style="margin-top:8px"><button id="exoPreview" type="button">Preview fit</button><button id="exoPool" type="button">Pool test</button><button id="exoRefresh" type="button">Refresh</button></div><p id="exoPlacement" class="status">Select a model to inspect placement.</p>';
  const filter=$('exoFilter'),placement=$('exoPlacement'),previewButton=$('exoPreview'),poolButton=$('exoPool');
  const textCatalog=rows=>rows.filter(model=>!model.tasks?.length||model.tasks.some(task=>/TextGeneration/i.test(String(task)))).sort((a,b)=>Number(b.downloaded)-Number(a.downloaded)||(a.storageSizeBytes??Infinity)-(b.storageSizeBytes??Infinity)||a.id.localeCompare(b.id));
  let caps=capabilities,catalog=textCatalog(Array.isArray(caps?.modelCatalog)?caps.modelCatalog:[]);
  const showStatus=()=>{const v=caps?.versionCompatibility;status.textContent=`${caps?.cluster?.nodeCount??0} node(s) · ${catalog.length} model(s) · ${caps?.downloadedModels?.length??0} downloaded`;if(v?.status==='observed'&&v.deviceCount>0)status.textContent+=` · ${v.deviceCount} incompatible device(s): align exo versions/builds in native dashboard.`;status.className=v?.deviceCount>0?'status warn':'status ok'};
  const renderMetrics=()=>{
    const cluster=caps?.cluster??{},rows=[[cluster.nodeCount??0,'nodes'],[fmt(cluster.memory?.availableBytes)||'—','RAM available'],[(caps?.activeModels??[]).length,'active models']];
    metrics.innerHTML=rows.map(([value,label])=>`<div class="metric"><b>${value}</b><span>${label}</span></div>`).join('');
  };
  const renderModels=()=>{
    const query=(filter.value||'').trim().toLowerCase(),selected=provider.modelId;
    const rows=catalog.filter(model=>model.id===selected||!query||model.id.toLowerCase().includes(query)||String(model.family??'').toLowerCase().includes(query));
    select.innerHTML='<option value="">Choose a model explicitly</option>';
    if(!rows.length){select.innerHTML='<option value="">No matching models</option>';select.disabled=true;return}
    select.disabled=false;
    for(const model of rows){const option=document.createElement('option');option.value=model.id;option.textContent=modelText(model);select.append(option)}
    if(selected&&rows.some(model=>model.id===selected))select.value=selected;
    else select.value='';
  };
  const modelInfo=()=>{
    const model=catalog.find(item=>item.id===select.value);if(!model)return '';
    return [model.family,model.quantization,model.contextLength?`${model.contextLength.toLocaleString()} ctx`:'',model.supportsTensor?'tensor-capable':'',model.downloaded?'downloaded':'downloads on launch'].filter(Boolean).join(' · ');
  };
  const choose=()=>{if(select.value){try{provider.setModel(select.value);placement.textContent=modelInfo()||select.value;onSelect(select.value)}catch(e){placement.textContent=e.message;select.value=provider.modelId||''}}};
  filter.addEventListener('input',renderModels);
  select.addEventListener('change',choose);
  previewButton.addEventListener('click',async()=>{
    if(!select.value)return;previewButton.disabled=true;placement.textContent='Computing placements…';
    try{const previews=await provider.previewPlacements(select.value);placement.textContent=previewSummary(previews)}
    catch(error){placement.textContent=String(error?.message||error)}
    finally{previewButton.disabled=false}
  });
  poolButton.addEventListener('click',async()=>{
    if(!select.value||provider.busy)return;if(!confirm('Launch a pooled model instance and run a benchmark on the connected exo cluster? This may allocate memory or download model weights.'))return;poolButton.disabled=true;placement.textContent='Testing pooled placement…';
    try{
      const result=await provider.testPooling(select.value);
      if(result.status==='needs-second-worker')placement.textContent=`${result.nodeCount} exo worker detected. Add a second worker for compute pooling.`;
      else if(result.status==='active-instance-exists')placement.textContent='This model already has an active instance. Stop it in native exo, then retry Pool test.';
      else if(result.status==='no-multi-node-placement')placement.textContent='No valid multi-node placement for this model on the current cluster.';
      else if(result.status==='pooled')placement.textContent=`${result.placement.nodeCount}-node ${result.placement.sharding??'pooled'} test passed${benchmarkText(result.benchmark)?` · ${benchmarkText(result.benchmark)}`:''}`;
      else placement.textContent=String(result.status);
      caps=provider.capabilities??caps;renderMetrics();onSelect(provider.modelId);
    }catch(error){placement.textContent=String(error?.message||error)}
    finally{poolButton.disabled=false}
  });
  const update=next=>{caps=next;catalog=textCatalog(Array.isArray(next?.modelCatalog)?next.modelCatalog:catalog);renderMetrics();renderModels();showStatus()};
  $('exoRefresh').onclick=async()=>{if(provider.busy)return;const b=$('exoRefresh');b.disabled=true;try{update(await provider.refreshRuntime())}catch(e){status.textContent='Refresh failed: '+e.message;status.className='status bad'}finally{b.disabled=false}};
  renderMetrics();renderModels();choose();showStatus();return {update};
}
