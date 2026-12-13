import assert from 'node:assert/strict';
import {buildTestReceipt} from '../../../local/workbench/test-receipt.mjs';
import {COMPACT_MODELS} from '../../../runtime/models/compact-models.mjs';
import {GGUF_MODELS} from '../../../runtime/models/gguf-models.mjs';
const scope={isSecureContext:true,crossOriginIsolated:false,navigator:{deviceMemory:8,hardwareConcurrency:8,userAgent:'PRIVATE-UA'},innerWidth:412,innerHeight:915};
for(const m of [...COMPACT_MODELS,...GGUF_MODELS]){
 const row={status:'ok',recordedAt:'2026-12-13T10:00:00.000Z',requestId:'chat-controlled-test',provider:{modelId:m.model,revision:m.revision,remoteInference:false,device:'wasm',dtype:m.wasmDtype||'Q4_K_M',endpoint:'PRIVATE-ENDPOINT',loadElapsedMs:36000},timing:{elapsedMs:3000,ttftMs:null,outputTokenCount:4,inferenceBoundary:{inputHash:'PRIVATE-HASH'}},context:{selectedMessages:2,selectedBytes:50,content:'PRIVATE-TEXT'},output:'PRIVATE-OUTPUT'};
 const receipt=buildTestReceipt(row,scope);
 assert.equal(receipt.model.id,m.id);assert.equal(receipt.timing.firstTokenMs,null);assert.equal(receipt.timing.elapsedMs,3000);
 assert.equal(receipt.exportEnvironment.browserReportedMemoryGB,8);
 assert.equal(receipt.evidenceClass,'operator-exported-client-telemetry');
 assert.ok(!JSON.stringify(receipt).includes('PRIVATE-'));
 assert.throws(()=>buildTestReceipt({...row,status:undefined},scope),/new inference/);
 assert.throws(()=>buildTestReceipt({...row,provider:{...row.provider,remoteInference:true}},scope),/browser-local/);
 assert.throws(()=>buildTestReceipt({...row,provider:{...row.provider,revision:'wrong'}},scope),/browser-local/);
 const cancelled=buildTestReceipt({...row,status:'cancelled',timing:{elapsedMs:10}},scope);assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.timing.firstTokenMs,null);
}
assert.throws(()=>buildTestReceipt(null),/new inference/);
console.log('Test receipt contract passed for ten actual model manifests with controlled telemetry fixtures: privacy allowlist, explicit missing metrics, local provenance and cancellation. No model executed in this contract test.');
