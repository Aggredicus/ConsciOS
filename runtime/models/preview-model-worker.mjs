import {detectBrowserAICapabilities,chooseBrowserExecution} from './browser-capabilities.mjs';
import {getCompactModel} from './compact-models.mjs';
import {createBrowserTransformersHost} from './browser-transformers-host.mjs';

export function installPreviewModelWorker(scope=globalThis){
  let host=null,busy=false;
  const send=(type,id,data={})=>scope.postMessage({type,id,...data});
  scope.onmessage=async({data:m})=>{
    if(m?.type==='cancel'){host?.cancel();return}
    const id=m?.id;
    if(busy){send('error',id,{message:'Model worker busy'});return}
    busy=true;
    try{
      if(m.type==='load'){
        const manifest=getCompactModel(m.modelId);
        if(!manifest)throw new Error('Unknown model');
        if(!['webgpu','wasm'].includes(m.prefer))throw new Error('Select a backend');
        const capabilities=await detectBrowserAICapabilities(scope);
        const execution=chooseBrowserExecution(capabilities,{prefer:m.prefer});
        if(execution.device!==m.prefer)throw new Error('Requested backend unavailable; choose CPU explicitly.');
        host=null;
        const next=createBrowserTransformersHost({manifest,device:execution.device,dtype:execution.dtype,
          onProgress:e=>send('progress',id,{message:String(e?.file||e?.status||'Loading').slice(0,200),progress:Number.isFinite(e?.progress)?e.progress:null})});
        const loadTelemetry=await next.load();host=next;
        send('ready',id,{loadTelemetry,execution});return;
      }
      if(m.type!=='infer'||!host)throw new Error('Load a model first');
      const q=m.request;
      if(q?.requestingModule!=='Expression'||q?.inferenceType!=='experimental-neural-summary'||q?.hiddenContextPolicy!=='none'||q?.maxNewTokens!==96||
         !Array.isArray(q.contextManifest)||q.contextManifest.length<1||q.contextManifest.length>2)throw new Error('Invalid preview inference request');
      const result=await host.generate({messages:q.messages,contextManifest:q.contextManifest,maxNewTokens:q.maxNewTokens,doSample:false,measureBoundary:true});
      send('result',id,{result:{...result,requestId:q.requestId,causalSourceIds:q.causalSourceIds,
        provenance:{...result.provenance,executionThread:'dedicated-worker'}}});
    }catch(error){send('error',id,{message:String(error?.message||error).slice(0,1000)})}
    finally{busy=false}
  };
}
