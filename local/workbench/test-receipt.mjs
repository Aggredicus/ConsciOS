import {COMPACT_MODELS} from '../../runtime/models/compact-models.mjs';
import {GGUF_MODELS} from '../../runtime/models/gguf-models.mjs';
const finite=n=>Number.isFinite(n)&&n>=0?n:null;
const allowed=(v,values)=>values.includes(v)?v:null;
const models=[...COMPACT_MODELS,...GGUF_MODELS];
export function buildTestReceipt(record,scope=globalThis){
 if(!record||!['ok','cancelled','error'].includes(record.status)||typeof record.recordedAt!=='string'||!Number.isFinite(Date.parse(record.recordedAt)))throw Error('Run a new inference before exporting a receipt.');
 const p=record.provider??{},m=models.find(x=>x.model===p.modelId&&x.revision===p.revision);
 if(!m||p.remoteInference!==false)throw Error('Only a recognized browser-local model can produce this receipt.');
 const t=record.timing??{},n=scope.navigator??{};
 return {format:'conscios-human-test-receipt/v1',evidenceClass:'operator-exported-client-telemetry',recordedAt:record.recordedAt,exportedAt:new Date().toISOString(),
 status:record.status,requestId:typeof record.requestId==='string'&&/^chat-[A-Za-z0-9-]{1,100}$/.test(record.requestId)?record.requestId:null,
 model:{id:m.id,repository:m.model,revision:m.revision,device:allowed(p.device,['wasm','webgpu']),dtype:allowed(p.dtype,['q4','q4f16','Q4_K_M']),runtime:allowed(p.runtime,['@wllama/wllama@4.0.0','@huggingface/transformers@4.3.0']),remoteInference:false},
 timing:{elapsedMs:finite(t.elapsedMs),firstTokenMs:finite(t.ttftMs),loadElapsedMs:finite(p.loadElapsedMs),outputTokens:finite(t.outputTokenCount),streamed:typeof t.streamed==='boolean'?t.streamed:null,finishReason:allowed(t.finishReason,['stop','length','eos','cancelled'])},
 context:{selectedMessages:finite(record.context?.selectedMessages),selectedBytes:finite(record.context?.selectedBytes)},
 exportEnvironment:{secureContext:!!scope.isSecureContext,crossOriginIsolated:!!scope.crossOriginIsolated,logicalCores:finite(n.hardwareConcurrency),browserReportedMemoryGB:finite(n.deviceMemory),viewportWidth:finite(scope.innerWidth),viewportHeight:finite(scope.innerHeight)},
 limitations:['No conversation text, output, endpoint, account identifier or browser user-agent included.','Environment sampled at export; browser-reported memory may be rounded.','Unsigned client report; not independent proof of inference or physical hardware.']};
}
export function downloadTestReceipt(record,scope=globalThis){
 const receipt=buildTestReceipt(record,scope);
 const url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='conscios-test-receipt.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 return receipt;
}
