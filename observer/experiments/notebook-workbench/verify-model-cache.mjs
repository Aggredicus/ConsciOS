import assert from 'node:assert/strict';
import {inspectModelCache} from '../../../local/workbench/model-cache.mjs';
import {COMPACT_MODELS} from '../../../runtime/models/compact-models.mjs';
import {GGUF_MODELS} from '../../../runtime/models/gguf-models.mjs';
const u=m=>'https://huggingface.co/'+m.model+'/resolve/'+m.revision+'/'+(m.file||'config.json');
const urls=[u(COMPACT_MODELS[0]),'https://huggingface.co/other/model/resolve/main/config.json','https://example.org/private'];
const weights=[{name:'known',size:10,metadata:{originalURL:u(GGUF_MODELS[0])}},{name:'unrelated',size:50,metadata:{originalURL:'https://example.org/other.gguf'}},{name:'partial',size:3,metadata:{}}];
class CacheManager{async getNameFromURL(url){return url===u(GGUF_MODELS[1])?'partial':'known'}async list(){return weights.slice()}async deleteMany(fn){for(let i=weights.length-1;i>=0;i--)if(fn(weights[i]))weights.splice(i,1)}}
const scope={caches:{keys:async()=>['transformers-cache','unrelated-cache'],open:async key=>{assert.equal(key,'transformers-cache');return {keys:async()=>urls.map(url=>({url})),delete:async k=>{urls.splice(urls.indexOf(k.url),1);return true}}}},navigator:{storage:{getDirectory:async()=>{},persisted:async()=>false,estimate:async()=>({usage:100,quota:1000})}}};
const opts={scope,importGGUF:async()=>({CacheManager})};
const before=await inspectModelCache(opts);assert.equal(before.onnx.files,1);assert.equal(before.gguf.files,2);assert.equal(before.gguf.bytes,13);
const after=await inspectModelCache({...opts,clear:true});assert.equal(after.onnx.files,0);assert.equal(after.gguf.files,0);assert.equal(urls.length,2);assert.equal(weights.length,1);assert.equal(weights[0].name,'unrelated');
const unavailable=await inspectModelCache({scope:{}});assert.equal(unavailable.onnx.status,'unavailable');assert.equal(unavailable.gguf.status,'unavailable');
console.log('Model cache scope tests passed (controlled Cache API and Wllama storage fixtures, not actual downloads).');
