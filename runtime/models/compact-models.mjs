import {assertValidModelManifest} from './model-manifest-validation.mjs';

export const COMPACT_MODELS=Object.freeze([
  Object.freeze({
    id:'smollm2-135m-instruct',label:'SmolLM2 135M · fastest',
    task:'text-generation',source:'hub',model:'onnx-community/SmolLM2-135M-Instruct-ONNX',
    revision:'b8a5c0f183b78c55955a5364f610c36668b5e681',webgpuDtype:'q4f16',wasmDtype:'q4',
    maxContextTokens:8192,defaultMaxNewTokens:192,remoteDownloadAllowed:true,
    approximatePrimaryWeightMB:{webgpu:117,wasm:181},
    provenance:{library:'@huggingface/transformers',libraryVersion:'4.3.0',format:'ONNX'},
    license:{name:'Apache-2.0',modelFamily:'SmolLM2'}
  }),
  Object.freeze({
    id:'qwen3-0.6b',label:'Qwen3 0.6B · stronger',
    task:'text-generation',source:'hub',model:'onnx-community/Qwen3-0.6B-ONNX',
    revision:'5587500',webgpuDtype:'q4f16',wasmDtype:'q4',
    maxContextTokens:40960,defaultMaxNewTokens:256,remoteDownloadAllowed:true,
    approximatePrimaryWeightMB:{webgpu:570,wasm:919},
    provenance:{library:'@huggingface/transformers',libraryVersion:'4.3.0',format:'ONNX'},
    license:{name:'See model repository',modelFamily:'Qwen3'}
  })
  ,Object.freeze({
    id:'qwen2.5-1.5b-instruct',label:'Qwen2.5 1.5B Instruct',
    task:'text-generation',source:'hub',model:'onnx-community/Qwen2.5-1.5B-Instruct',
    revision:'9f9c976052bfb08a20793f0c3013563dc095c966',webgpuDtype:'q4f16',wasmDtype:'q4',
    maxContextTokens:32768,defaultMaxNewTokens:256,remoteDownloadAllowed:true,
    approximatePrimaryWeightMB:{webgpu:1220,wasm:1790},experimentalMobile:true,
    provenance:{library:'@huggingface/transformers',libraryVersion:'4.3.0',format:'ONNX'},
    license:{name:'Apache-2.0 (upstream)',modelFamily:'Qwen2.5',url:'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct'}
  }),
  Object.freeze({
    id:'qwen3-1.7b',label:'Qwen3 1.7B',
    task:'text-generation',source:'hub',model:'onnx-community/Qwen3-1.7B-ONNX',
    revision:'e1da89f753284b95bd0971c64524f52edc5eb6e3',webgpuDtype:'q4f16',wasmDtype:'q4',
    maxContextTokens:40960,defaultMaxNewTokens:256,remoteDownloadAllowed:true,
    approximatePrimaryWeightMB:{webgpu:1430,wasm:2150},experimentalMobile:true,
    provenance:{library:'@huggingface/transformers',libraryVersion:'4.3.0',format:'ONNX'},
    license:{name:'Apache-2.0 (upstream)',modelFamily:'Qwen3',url:'https://huggingface.co/Qwen/Qwen3-1.7B'}
  })
,Object.freeze({
    id:'qwen3-4b-instruct-2507',label:'Qwen3 4B Instruct (2507)',
    task:'text-generation',source:'hub',model:'onnx-community/Qwen3-4B-Instruct-2507-ONNX',
    revision:'41a4dd4d147229f83043afb98a4d4c803b8bfcbb',webgpuDtype:'q4f16',wasmDtype:'q4',
    maxContextTokens:40960,defaultMaxNewTokens:256,remoteDownloadAllowed:true,
    approximatePrimaryWeightMB:{webgpu:2886,wasm:3971},experimentalMobile:true,
    provenance:{library:'@huggingface/transformers',libraryVersion:'4.3.0',format:'ONNX'},
    license:{name:'Apache-2.0 (upstream)',modelFamily:'Qwen3',url:'https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507'}
  })
]);
for(const model of COMPACT_MODELS)assertValidModelManifest(model);
export const getCompactModel=id=>COMPACT_MODELS.find(model=>model.id===id)||null;
