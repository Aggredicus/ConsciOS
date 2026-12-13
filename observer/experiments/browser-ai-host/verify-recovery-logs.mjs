import assert from 'node:assert/strict';
import {fitConversationBudget} from '../../../runtime/models/conversation-budget.mjs';
import {createJournal,buildSessionExport} from '../../../local/workbench/session-logs.mjs';
// Controlled tokenizer fixture exercises the budget algorithm, not neural inference.
const tokenizer=async prompt=>({input_ids:{size:prompt.split(' ').length}});
tokenizer.apply_chat_template=messages=>messages.map(x=>x.content).join(' ');
const messages=[{role:'system',content:'system'},{role:'user',content:'old question'},{role:'assistant',content:'old answer'},{role:'user',content:'latest complete turn'}];
const fit=await fitConversationBudget(tokenizer,messages,4);
assert.deepEqual(fit.messages,[messages[0],messages[3]]);assert.equal(fit.omittedMessages,2);assert.equal(fit.inputTokens,4);
await assert.rejects(fitConversationBudget(tokenizer,messages,3),/CONSCIOS_CONTEXT_LIMIT/);
assert.equal(messages.length,4);
const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},now=()=> '2026-12-13T10:00:00Z';
const j=createJournal(storage,now);j.begin({requestId:'chat-test',model:'test-model',selectedBytes:500});j.error('fixture','sample failure');
const reloaded=createJournal(storage,now);assert.equal(reloaded.interrupted.requestId,'chat-test');assert.equal(reloaded.snapshot().pending,null);
assert.equal(reloaded.snapshot().errors.at(-1).kind,'interrupted-session');
const bundle=buildSessionExport(reloaded,[{role:'user',content:'private test text'}],null,{});
assert.equal(bundle.conversation[0].content,'private test text');assert.equal(bundle.diagnostics.errors.length,2);
reloaded.clearConversation();assert.equal(reloaded.snapshot().errors.length,2);reloaded.clearAll();assert.equal(reloaded.snapshot().errors.length,0);
console.log('Recovery and session logs: controlled tokenizer and storage contract passed; no actual crash or model inference in these fixture tests.');

const {validateSettings,effectiveSettings}=await import('../../../local/workbench/resource-settings.mjs');
const {conversationInput}=await import('../../../local/workbench/conversation-input.mjs');
assert.equal(effectiveSettings({}, {large:true}).inputTokens,1536);
assert.equal(effectiveSettings({inputTokens:4096,outputTokens:1024,historyPairs:0,contextBytes:8192},{large:true}).inputTokens,4096);
assert.throws(()=>validateSettings({inputTokens:Infinity}));
assert.throws(()=>validateSettings({ggufContext:99999}));
const request=conversationInput({messages},effectiveSettings({historyPairs:0,inputTokens:4096,outputTokens:1024}),()=> 'fixture');
assert.equal(request.input.maxInputTokens,4096);assert.equal(request.input.maxResponseUnits,1024);assert.equal(request.input.conversationMessages.length,1);
assert.throws(()=>conversationInput({messages:[{role:'user',content:'x'.repeat(1025)}]},effectiveSettings({contextBytes:1024}),()=> 'fixture'),/CONSCIOS_CONTEXT_LIMIT/);
console.log('Resource settings contract passed: custom budgets, history selection, byte guard and validation.');

const noErrorContext=conversationInput({messages:[{role:'user',content:'failed'},{role:'assistant',content:'Runtime error: test',provider:'system'},{role:'user',content:'retry'}]},effectiveSettings({}),()=> 'fixture');assert.equal(noErrorContext.input.conversationMessages.length,1);
