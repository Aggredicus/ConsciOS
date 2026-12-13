// Explicit live exo acceptance probe. No simulation or fallback.
// EXO_ENDPOINT=http://127.0.0.1:52415 EXO_MODEL=<active model> node observer/experiments/exo-runtime-sim/live-probe.mjs
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {createExoInferenceProvider} from '../../../runtime/models/exo-provider.mjs';
const endpoint=process.env.EXO_ENDPOINT,modelId=process.env.EXO_MODEL;
if(!endpoint||!modelId)throw Error('Set EXO_ENDPOINT and EXO_MODEL explicitly; no cluster has been assumed');
const provider=createExoInferenceProvider({endpoint,modelId,allowPlacement:false});
const capabilities=await provider.connect();
assert.ok(capabilities.activeModels.includes(modelId),'Load the selected model in native exo first; probe will not place or download it');
const marker='EXO-'+randomBytes(5).toString('hex');
const request={requestId:'exo-live-'+randomBytes(8).toString('hex'),requestingModule:'ObserverScientist',inferenceType:'conversation-turn',contextManifest:[],causalSourceIds:[],maxResponseUnits:64,expectedEpistemicStatus:'inference',hiddenContextPolicy:'none',conversationMessages:[{role:'user',content:'What is 17 + 25? Reply with the number and this marker: '+marker}]};
const chunks=[],result=await provider.infer(request,{onText:c=>chunks.push(c)});
assert.equal(result.status,'ok',result.failure||'exo inference failed');
assert.equal(result.provider.modelId,modelId);assert.equal(result.provider.remoteInference,true);
assert.equal(chunks.join(''),result.content.text);
const receipt={format:'conscios-exo-live-probe/v1',environment:'operator-selected real endpoint; server authenticity not independently attested',modelId,nodeCount:capabilities.cluster.nodeCount,instanceCount:capabilities.cluster.instanceCount,arithmeticCorrect:/\b42\b/.test(result.content.text),markerRetained:result.content.text.includes(marker),outputSha256:createHash('sha256').update(result.content.text).digest('hex'),timing:result.timing,placementRequested:false,distributedExecutionVerified:false};
console.log(JSON.stringify(receipt,null,2));
assert.ok(receipt.arithmeticCorrect&&receipt.markerRetained,'Model output failed probe; see receipt');
