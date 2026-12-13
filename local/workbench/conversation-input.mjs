import {evidenceForChat} from './landscape-context.mjs';
const encoder=new TextEncoder;
function responseBudget(p,limits){
  const d=/\b(comprehensive|detailed|thorough|tutorial|step.?by.?step|analy[sz]e|implement|code|compare|research)\b/i.test(p),m=d||p.length>220||/[\n{}\[\]]/.test(p);
  return {initialLease:d?2048:m?1024:512,smallGrant:512,largeGrant:1536,hardLimit:limits.outputTokens};
}
export function conversationInput(state,limits,safeId){
  const maxMessages=limits.historyPairs*2+1,maxBytes=limits.contextBytes,source=state.messages,last=source.at(-1);
  let selected=last?.role==='user'?[last]:[],used=selected.length?encoder.encode(last.content).byteLength:0;
  if(used>maxBytes)throw Error('CONSCIOS_CONTEXT_LIMIT: newest message exceeds configured byte limit. Increase the limit or shorten the message.');
  const manifest=evidenceForChat(state,last?.content??'',Math.min(2500,Math.floor(maxBytes/2),Math.max(0,maxBytes-used)));
  const evidenceBytes=manifest.length?encoder.encode(JSON.stringify(manifest)).byteLength:0;
  for(let i=source.length-2;i>0&&selected.length+2<=maxMessages;i-=2){
    const user=source[i-1],assistant=source[i];if(user?.role!=='user'||assistant?.role!=='assistant'||assistant.provider==='system')break;
    const pairBytes=encoder.encode(user.content).byteLength+encoder.encode(assistant.content).byteLength;
    if(used+pairBytes+evidenceBytes>maxBytes)break;selected=[user,assistant,...selected];used+=pairBytes;
  }
  const budget=responseBudget(last?.content??'',limits);return {input:{requestId:`chat-${safeId()}`,requestingModule:'Expression',inferenceType:'conversation',contextManifest:manifest,causalSourceIds:[],conversationMessages:selected.map(({role,content})=>({role,content})),maxResponseUnits:budget.hardLimit,maxInputTokens:limits.inputTokens,outputBudget:budget,expectedEpistemicStatus:'inference',hiddenContextPolicy:'none'},context:{candidateMessages:source.length,selectedMessages:selected.length,selectedBytes:used+evidenceBytes,conversationBytes:used,evidenceBytes,contextArtifactIds:manifest.map(a=>a.artifactId),maxMessages,maxBytes,budget}};
}
