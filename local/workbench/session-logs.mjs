// User-owned local diagnostic journal. No automatic network transmission.
export const JOURNAL_KEY='conscios-diagnostics-v1';
const clean=v=>String(v??'').slice(0,1000);
export function createJournal(storage,now=()=>new Date().toISOString()){
 let data={errors:[],pending:null,events:[]},persisted=true;
 try{const raw=JSON.parse(storage.getItem(JOURNAL_KEY)||'null');if(raw&&Array.isArray(raw.errors)&&Array.isArray(raw.events))data={errors:raw.errors.slice(-100),pending:raw.pending||null,events:raw.events.slice(-100)}}catch{persisted=false}
 const write=()=>{try{storage.setItem(JOURNAL_KEY,JSON.stringify(data));persisted=true}catch{persisted=false}};
 const event=(kind,details={})=>{data.events.push({at:now(),kind,...details});data.events=data.events.slice(-100);write()};
 const error=(kind,message,details={})=>{data.errors.push({at:now(),kind,message:clean(message),...details});data.errors=data.errors.slice(-100);write()};
 const interrupted=data.pending;
 if(interrupted){data.pending=null;error('interrupted-session','Previous request did not record completion before reload. Cause unknown.',{request:interrupted})}
 return {interrupted,error,event,
 begin(request){data.pending={at:now(),requestId:clean(request.requestId),model:clean(request.model),selectedBytes:request.selectedBytes};write()},
 end(){data.pending=null;write()},
 snapshot(){return JSON.parse(JSON.stringify({...data,persisted}))},
 clearConversation(){data.pending=null;event('conversation-cleared')},
 clearAll(){data={errors:[],events:[],pending:null};write()}
 };
}
export function buildSessionExport(journal,messages,provenance,scope=globalThis){
 return {format:'conscios-session-log/v1',exportedAt:new Date().toISOString(),privacy:'Contains private conversation text and diagnostic error messages. Review before sharing. No automatic upload.',retention:'Most recent 24 displayed messages and 100 diagnostic errors/events each; not a complete lifetime archive.',conversation:messages.slice(-24).map(({role,content,provider})=>({role,content,provider})),lastProvenance:provenance??null,diagnostics:journal.snapshot(),environment:{secureContext:!!scope.isSecureContext,crossOriginIsolated:!!scope.crossOriginIsolated,logicalCores:scope.navigator?.hardwareConcurrency??null,browserReportedMemoryGB:scope.navigator?.deviceMemory??null}};
}
export function mountSessionLogs({state,save,render,tone,setBusy,readLimits,retry}){
 const $=id=>document.getElementById(id),j=createJournal(localStorage),clear=$('clearChat');
 const add=(id,label,handler)=>{const b=document.createElement('button');b.id=id;b.type='button';b.textContent=label;b.onclick=handler;clear.parentElement.after(b)};
 // Opt-in probe uses the selected model without changing conversation memory.
 const panel=document.createElement('details');panel.className='card';panel.innerHTML='<summary>Math reasoning evidence</summary><p>Run a fresh randomized multi-step arithmetic problem. Checks the answer and reported intermediate values separately. Does not establish consciousness or reveal private internal reasoning.</p>';
 const run=document.createElement('button');run.id='runMathProbe';run.type='button';run.textContent='Run math probe';
 const output=document.createElement('pre');output.className='small';output.style.whiteSpace='pre-wrap';output.style.overflowWrap='anywhere';output.setAttribute('role','status');output.textContent='No probe run.';
 let active=null,cancelled=false;
 run.onclick=async()=>{
  if(active){cancelled=true;active.cancel?.();return}
  if(state.busy||state.provider?.busy){output.textContent='Finish the current request first.';return}
  if(!state.provider){output.textContent='Load or connect a model first.';return}
  const provider=state.provider;active=provider;cancelled=false;setBusy(true);run.textContent='Cancel math probe';output.textContent='Running fresh-context probe…';
  const requestId='math-'+(crypto.randomUUID?.()??Date.now());
  try{
   j.begin({requestId,model:provider.provenance?.()?.modelId??'selected'});
   const {runMathProbe}=await import('./math-probe.mjs');
   if(cancelled){j.event('math-probe-cancelled',{requestId});output.textContent='Probe cancelled.';return}
   const prefs=readLimits?.()??{};
   const report=await runMathProbe({provider,requestId,inputTokens:prefs.inputTokens??1024,outputTokens:prefs.outputTokens??256});
   if(cancelled&&report.status==='ok'){report.status='cancelled';report.score=null}
   j.event('math-probe',report);
   const s=report.score;
   output.textContent=report.challenge.prompt+'\n\n'+(s?'Answer: '+(s.answerCorrect?'PASS':'FAIL')+' | Reported steps: '+(s.allStepsCorrect?'PASS':'FAIL')+'\n'+JSON.stringify(s.checks)+'\nDivision identity: '+s.divisionIdentity:'No scored result: '+report.status)+'\n\nExpected: '+JSON.stringify(report.challenge.expected)+'\n\nModel output:\n'+report.raw+'\n\nNot a consciousness measure.';
  }catch(e){j.error('math-probe',e?.message??e);output.textContent='Probe error: '+(e?.message??e)}
  finally{j.end();active=null;run.textContent='Run math probe';setBusy(false)}
 };
 panel.append(run,output);clear.parentElement.after(panel);
 add('exportSession','Export conversation + error logs',()=>{const report=buildSessionExport(j,state.messages,state.lastProvenance);const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='conscios-session-log.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)});
 add('clearDiagnostics','Clear diagnostic logs',()=>{if(!state.busy&&confirm('Delete locally retained diagnostic errors and events?'))j.clearAll()});
 add('retryUnfinished','Retry unfinished message',()=>{if(state.busy)return;if(state.messages.at(-1)?.role!=='user')return alert('No unfinished user message.');if(!state.provider)return alert('Load the selected model first.');if(confirm('Retry the retained user message with the current resource settings?'))retry()});
 clear.onclick=()=>{if(state.busy)return alert('Stop the active inference before clearing.');if(!confirm('Clear your locally retained conversation? Export conversation + error logs first if you want to preserve it. Diagnostic logs will be retained separately.'))return;state.messages=[];state.lastProvenance=null;$('provenance').textContent='None.';j.clearConversation();save();render()};
 window.addEventListener('error',e=>j.error('browser-error',e.message||'Browser error'));
 window.addEventListener('unhandledrejection',e=>j.error('unhandled-rejection',e.reason?.message||e.reason));
 return j;
}
