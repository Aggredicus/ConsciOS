// Pinned model artifacts; weights are estimates, not measured resident memory.
const entries=[
 ['gemma4-e2b','Gemma 4 E2B','gemma-4-E2B-it-GGUF','gemma-4-E2B-it','0314792d7f1f7e229411f620751375812bb9faf2',3110],
 ['gemma4-e4b','Gemma 4 E4B','gemma-4-E4B-it-GGUF','gemma-4-E4B-it','bfc15c382204943c3a8fff0c750b94ae2364d7a3',4980],
 ['qwen3.5-4b','Qwen3.5 4B','Qwen3.5-4B-GGUF','Qwen3.5-4B','720bb031aae5488eae5d6a78768e6d826662b2ae',2740],
 ['qwen3.5-9b','Qwen3.5 9B','Qwen3.5-9B-GGUF','Qwen3.5-9B','99a1b2185534379e6e8b5ec869da25d3e7b3f73c',5680],
 ['gemma4-12b','Gemma 4 12B','gemma-4-12b-it-GGUF','gemma-4-12b-it','7c573db4693fee7cf927cd8e2ebb1c2f87599e96',7120]
];
export const GGUF_MODELS=Object.freeze(entries.map(([id,label,repo,file,revision,mb])=>Object.freeze({id,label,large:true,backend:'gguf',model:'unsloth/'+repo,revision,file:file+'-Q4_K_M.gguf',mb,license:'Apache-2.0',requiresIsolation:mb>=3800})));
export const getGgufModel=id=>GGUF_MODELS.find(m=>m.id===id)||null;
