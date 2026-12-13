import {getGgufModel} from '../../runtime/models/gguf-models.mjs';
const version='4.0.0',cdn='https://cdn.jsdelivr.net/npm/@wllama/wllama@'+version+'/esm/';
const clock=()=>performance.now();
export async function loadGgufProvider({modelId,ggufContext=2048,cacheOnly=false,onProgress=()=>{}}={},scope=globalThis,importRuntime=url=>import(url)){
 const m=getGgufModel(modelId);
 if(!m)throw Error('Unknown GGUF model');
 if(!Number.isSafeInteger(ggufContext)||ggufContext<1024||ggufContext>32768)throw Error('Invalid GGUF context allocation');
 if(!scope.isSecureContext||!scope.WebAssembly||!scope.Worker||!scope.navigator?.storage?.getDirectory)throw Error('GGUF requires a secure browser with WebAssembly, workers and OPFS.');
 if(m.requiresIsolation&&!scope.crossOriginIsolated)throw Error('This model requires COOP/COEP isolation. Use the isolated test host; ordinary GitHub Pages cannot load it safely.');
 if(scope.navigator.storage.estimate){const s=await scope.navigator.storage.estimate();if(Number.isFinite(s.quota)&&Number.isFinite(s.usage)&&s.quota-s.usage<m.mb*1000000)onProgress({status:'Storage may be insufficient; existing cached weights may still be usable.'})}
 const {Wllama}=await importRuntime(cdn+'index.js');
 const engine=new Wllama({default:cdn+'wasm/wllama.wasm'},{parallelDownloads:1});
 const started=clock(),url='https://huggingface.co/'+m.model+'/resolve/'+m.revision+'/'+m.file;
 let weightSource='download-or-resume';
 try{
 const params={n_ctx:ggufContext,n_gpu_layers:0,n_threads:scope.crossOriginIsolated?Math.min(4,scope.navigator.hardwareConcurrency||2):1,connections:2,progressCallback:({loaded,total})=>onProgress({file:m.file,loaded,total,progress:total>0?loaded/total*100:null})};
 const cached=(await engine.modelManager.getModels()).find(x=>x.url===url&&!x.mmprojUrl&&!x.draftUrl&&!x.loraUrls?.length);
 if(cached){weightSource='cached-model';onProgress({status:'Loading cached weights'});await engine.loadModel(cached,params)}else if(cacheOnly)throw Error('Complete cached model not found. Disable cache-only to download.');else await engine.loadModelFromUrl(url,{...params,useCache:true});
 if(!engine.isModelLoaded())throw Error('GGUF runtime did not report a loaded model');
 }catch(e){await engine.exit().catch(()=>{});throw e}
 let closed=false,controller=null;
 const p={kind:'browser-gguf-local',modelId:m.model,revision:m.revision,file:m.file,dtype:'Q4_K_M',device:'wasm',runtime:'@wllama/wllama@'+version,executionThread:'runtime-worker',inferenceLocation:'browser-local',remoteInference:false,contextTokens:ggufContext,weightSource,loadElapsedMs:Math.round(clock()-started)};
 const provider={id:'browser-gguf',provenance:()=>({...p}),cancel:()=>controller?.abort(),async dispose(){closed=true;controller?.abort();await engine.exit()},async infer(input,{onText=()=>{}}={}){
 if(closed||controller)throw Error('GGUF runtime closed or busy');
 const ac=new AbortController();controller=ac;const start=clock();
 try{
 const messages=[{role:'system',content:'Answer the current user directly using the visible conversation and declared context. Do not claim hidden access or external authority.'},...(input.contextManifest?.length?[{role:'system',content:'Declared context: '+JSON.stringify(input.contextManifest)}]:[]),...(input.conversationMessages||[]).map(({role,content})=>({role,content:String(content)}))];
 if(messages.at(-1)?.role!=='user')throw Error('Missing current user turn');
 const result=await engine.createChatCompletion({messages,temperature:0,max_tokens:Math.min(8192,ggufContext-256,input.maxResponseUnits||256),chat_template_kwargs:{enable_thinking:false},stream:false,cache_prompt:false,abortSignal:ac.signal});
 const choice=result?.choices?.[0],text=choice?.message?.content?.trim();
 if(ac.signal.aborted)return {requestId:input.requestId,provider:p,status:'cancelled',content:null,timing:{elapsedMs:Math.round(clock()-start)},causalSourceIds:input.causalSourceIds||[],failure:'Cancelled'};
 if(!text)throw Error('Empty GGUF response');
 onText(text);
 return {requestId:input.requestId,provider:p,status:'ok',content:{text},causalSourceIds:input.causalSourceIds||[],timing:{elapsedMs:Math.round(clock()-start),ttftMs:null,streamed:false,outputTokenCount:result.usage?.completion_tokens??null,finishReason:choice.finish_reason??null},failure:null};
 }catch(e){if(ac.signal.aborted)return {requestId:input.requestId,provider:p,status:'cancelled',content:null,timing:{elapsedMs:Math.round(clock()-start)},failure:'Cancelled'};throw e}
 finally{controller=null}
 }};
 return {provider,manifest:{id:m.id,label:m.label,model:m.model},execution:{device:'wasm',reason:'GGUF · local CPU'},capabilities:{crossOriginIsolated:!!scope.crossOriginIsolated}};
}
