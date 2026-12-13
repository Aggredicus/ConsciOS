import {fitConversationBudget} from './conversation-budget.mjs';
import {assertValidModelManifest} from './model-manifest-validation.mjs';

export const TRANSFORMERS_JS_VERSION='4.3.0';
export const TRANSFORMERS_JS_BROWSER_URL=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_JS_VERSION}`;

const now=()=>globalThis.performance?.now?.()??Date.now();
const stableJson=value=>JSON.stringify(value);
async function sha256Text(text){
  const bytes=new TextEncoder().encode(String(text));
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}

export function serializeDeclaredContext(contextManifest=[]){
  if(!Array.isArray(contextManifest))throw new TypeError('contextManifest must be an array');
  return contextManifest.map(({artifactId,epistemicStatus,content})=>({artifactId,epistemicStatus,content}));
}

export class BrowserTransformersHost {
  constructor({manifest,device='webgpu',dtype,importTransformers=url=>import(url),onProgress=()=>{}}={}){
    this.manifest=assertValidModelManifest(manifest);
    if(!['webgpu','wasm'].includes(device))throw new TypeError('device must be webgpu or wasm');
    this.device=device;
    this.dtype=dtype||(device==='webgpu'?manifest.webgpuDtype:manifest.wasmDtype);
    this.importTransformers=importTransformers;
    this.onProgress=onProgress;
    this.generator=null;
    this.module=null;
    this.state='idle';
    this.cancelRequested=false;
    this.loadTelemetry=null;
  }

  provenance(extra={}){
    return {
      provider:'transformers-js-browser-local',modelId:this.manifest.model,revision:this.manifest.revision||null,
      dtype:this.dtype,device:this.device,runtime:`@huggingface/transformers@${TRANSFORMERS_JS_VERSION}`,
      inferenceLocation:'browser-local',remoteInference:false,...extra
    };
  }

  async load({cacheOnly=false}={}){
    if(this.generator)return this.loadTelemetry;
    if(this.state==='loading')throw new Error('model load already in progress');
    this.state='loading';
    const started=now();
    try{
      this.module=await this.importTransformers(TRANSFORMERS_JS_BROWSER_URL);
      if(typeof this.module?.pipeline!=='function')throw new Error('Transformers.js pipeline export unavailable');
      if(this.module.env&&globalThis.caches){this.module.env.useBrowserCache=true;this.module.env.cacheKey='transformers-cache'}
      const progress_callback=event=>this.onProgress({phase:'download-load',...event});
      this.generator=await this.module.pipeline(this.manifest.task,this.manifest.model,{
        device:this.device,dtype:this.dtype,revision:this.manifest.revision,progress_callback,...(cacheOnly?{local_files_only:true}:{})
      });
      this.state='ready';
      this.loadTelemetry=this.provenance({weightSource:cacheOnly?'cache-only':'cache-or-download',loadElapsedMs:Math.round(now()-started)});
      return this.loadTelemetry;
    }catch(error){
      this.state='error';this.generator=null;
      throw new Error(`local model load failed: ${error?.message||error}`);
    }
  }

  cancel(){this.cancelRequested=true}

  async generate({userText,messages:providedMessages=null,contextManifest=[],maxNewTokens=this.manifest.defaultMaxNewTokens,onText=()=>{},doSample=false,measureBoundary=true,maxInputTokens=null}={}){
    if(providedMessages!==null&&!Array.isArray(providedMessages))throw new TypeError('messages must be an array');
    if(!this.generator)await this.load();
    if(providedMessages===null&&(typeof userText!=='string'||!userText.trim()))throw new TypeError('userText is required');
    const declared=serializeDeclaredContext(contextManifest);
    let messages=providedMessages?providedMessages.map(x=>({role:x.role,content:String(x.content??'')})):[];
    if(declared.length){
      const contextMessage={role:'system',content:`Declared ConsciOS context artifacts (and only these artifacts):\n${JSON.stringify(declared)}`};
      let insertAt=0;while(messages[insertAt]?.role==='system')insertAt++;
      messages.splice(insertAt,0,contextMessage);
    }
    if(providedMessages===null)messages.push({role:'user',content:userText});
    this.cancelRequested=false;
    let contextBudget=null;
    if(maxInputTokens!==null){
      const fit=await fitConversationBudget(this.generator.tokenizer,messages,maxInputTokens);
      messages=fit.messages;
      contextBudget={inputTokens:fit.inputTokens,omittedMessages:fit.omittedMessages,maxInputTokens:fit.maxInputTokens};
    }
    let inputHash=null,renderedPrompt=null,inputTokenCount=null,renderedPromptHash=null;
    if(measureBoundary){
      inputHash=await sha256Text(stableJson(messages));
      try{
        if(this.generator?.tokenizer?.apply_chat_template){
          renderedPrompt=this.generator.tokenizer.apply_chat_template(messages,{tokenize:false,add_generation_prompt:true});
          renderedPromptHash=await sha256Text(renderedPrompt);
          const encoded=await this.generator.tokenizer(renderedPrompt,{add_special_tokens:false});
          inputTokenCount=encoded?.input_ids?.size??encoded?.input_ids?.data?.length??encoded?.input_ids?.length??null;
        }
      }catch{}
    }
    const started=now();let firstChunkAt=null;let streamedText='';
    const callback=text=>{
      if(this.cancelRequested)return;
      if(firstChunkAt===null)firstChunkAt=now();
      streamedText+=text;onText(text);
    };
    const streamer=this.module?.TextStreamer?new this.module.TextStreamer(this.generator.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:callback}):undefined;
    const stoppingCriteria=this.module?.InterruptableStoppingCriteria?new this.module.InterruptableStoppingCriteria():null;
    const cancelPoll=stoppingCriteria?setInterval(()=>{if(this.cancelRequested)stoppingCriteria.interrupt?.()},10):null;
    try{
      const output=await this.generator(messages,{max_new_tokens:maxNewTokens,do_sample:doSample,streamer,stopping_criteria:stoppingCriteria?[stoppingCriteria]:undefined});
      const ended=now();
      const generated=output?.[0]?.generated_text;
      const finalText=streamedText||((Array.isArray(generated)?generated.at(-1)?.content:generated)||'');
      let outputTokenCount=null;
      try{
        const encoded=await this.generator.tokenizer(finalText,{add_special_tokens:false});
        outputTokenCount=encoded?.input_ids?.size??encoded?.input_ids?.data?.length??encoded?.input_ids?.length??null;
      }catch{}
      const finishReason=this.cancelRequested?'cancelled':outputTokenCount!==null&&outputTokenCount>=maxNewTokens-2?'length':'stop';
      const outputHash=measureBoundary?await sha256Text(finalText):null;
      const result={
        status:this.cancelRequested?'cancelled':'ok',text:finalText,
        contextArtifactIds:declared.map(x=>x.artifactId),
        provenance:this.provenance(),
        telemetry:{elapsedMs:Math.round(ended-started),ttftMs:firstChunkAt===null?null:Math.round(firstChunkAt-started),streamed:Boolean(streamer),outputTokenCount,finishReason,
          inferenceBoundary:{messageCount:messages.length,inputHash,renderedPromptHash,inputTokenCount,outputHash}}
      };
      result.telemetry.inferenceBoundary.contextBudget=contextBudget;
      return result;
    }catch(error){
      if(/destroy/i.test(String(error?.message||error))){this.generator=null;this.state='idle';throw new Error(`WebGPU generation resource reset required: ${error?.message||error}`)}
      throw error;
    }finally{if(cancelPoll)clearInterval(cancelPoll)}
  }
}

export function createBrowserTransformersHost(options){return new BrowserTransformersHost(options)}
