// Shadow-only prospective self model. Data, not authority or intrinsic desire.
import {createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const commit=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=(x,n=1000)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const fail=x=>{throw Error(x)};
const limit=128;
function observation(x){
 if(!exact(x,['commit','metric','unit','condition','value','evidenceId','receiptSha256'])||
 !commit(x.commit)||!id(x.metric)||!id(x.unit)||!id(x.condition)||!finite(x.value)||!id(x.evidenceId)||!digest(x.receiptSha256))fail('Invalid observation reference');
 return {commit:x.commit,metric:x.metric,unit:x.unit,condition:x.condition,value:x.value,evidenceId:x.evidenceId,receiptSha256:x.receiptSha256};
}
function goal(x){
 if(!exact(x,['title','baseline','direction','target','hypothesis','falsification','risk','owner'])||!text(x.title,180)||!['at-least','at-most'].includes(x.direction)||!finite(x.target)||!text(x.hypothesis)||!text(x.falsification)||!text(x.risk)||!id(x.owner))fail('Invalid goal proposal');
 const baseline=observation(x.baseline);
 if(x.direction==='at-least'?x.target<=baseline.value:x.target>=baseline.value)fail('Target must improve on baseline');
 return {title:x.title,baseline,direction:x.direction,target:x.target,hypothesis:x.hypothesis,falsification:x.falsification,risk:x.risk,owner:x.owner};
}
function eventBody(sequence,previous,kind,payload){return {sequence,previous,kind,payload}}
export function emptyLedger(){return {version:1,kind:'conscios-prospective-self',authority:'proposal-only',events:[]}}
export function inspectLedger(ledger){
 if(!exact(ledger,['version','kind','authority','events'])||ledger.version!==1||ledger.kind!=='conscios-prospective-self'||ledger.authority!=='proposal-only'||!Array.isArray(ledger.events)||ledger.events.length>limit)fail('Invalid goal ledger');
 let previous=null;const goals=new Map(),evidence=new Set();
 for(const [i,e] of ledger.events.entries()){
  if(!exact(e,['sequence','previous','kind','payload','sha256'])||e.sequence!==i+1||e.previous!==previous)fail('Broken event chain');
  let payload;
  if(e.kind==='proposal'){
   payload=goal(e.payload);const goalId='GOAL-'+hash(payload);
   if(goals.has(goalId))fail('Duplicate goal');
   goals.set(goalId,{goalId,proposal:payload,observations:[]});
  }else if(e.kind==='observation'){
   if(!exact(e.payload,['goalId','observation'])||!goals.has(e.payload.goalId))fail('Unknown goal');
   const g=goals.get(e.payload.goalId),o=observation(e.payload.observation),b=g.proposal.baseline;
   if(!finite(o.value-b.value))fail('Outcome delta exceeds finite range');
   if(o.metric!==b.metric||o.unit!==b.unit||o.condition!==b.condition||o.commit===b.commit||o.evidenceId===b.evidenceId||o.receiptSha256===b.receiptSha256)fail('Unmatched or reused outcome reference');
   const key=g.goalId+':'+o.evidenceId;
   if(evidence.has(key)||g.observations.some(v=>v.receiptSha256===o.receiptSha256))fail('Duplicate outcome evidence');
   evidence.add(key);g.observations.push(o);payload={goalId:g.goalId,observation:o};
  }else fail('Unsupported event; no authority transitions');
  if(hash(eventBody(i+1,previous,e.kind,payload))!==e.sha256)fail('Event digest mismatch');
  previous=e.sha256;
 }
 return {head:previous,goals:[...goals.values()].map(g=>{
  const last=g.observations.at(-1),p=g.proposal;
  return {...g,comparison:last?{delta:last.value-p.baseline.value,reportedTargetMet:p.direction==='at-least'?last.value>=p.target:last.value<=p.target}:null,status:'proposal-only',evidenceVerified:false,executionAuthorized:false,mergeAuthorized:false}
 })};
}
function append(ledger,kind,payload){
 const state=inspectLedger(ledger);if(ledger.events.length>=limit)fail('Ledger capacity reached; archive explicitly');
 const body=eventBody(ledger.events.length+1,state.head,kind,payload),next={...emptyLedger(),events:[...ledger.events,{...body,sha256:hash(body)}]};
 inspectLedger(next);return JSON.parse(JSON.stringify(next));
}
export function proposeGoal(ledger,proposal){return append(ledger,'proposal',goal(proposal))}
export function recordObservation(ledger,goalId,value){return append(ledger,'observation',{goalId,observation:observation(value)})}
export function restoreLedger(serialized,{expectedHead}={}){
 if(typeof serialized!=='string'||Buffer.byteLength(serialized)>1024*1024)fail('Ledger exceeds import budget');
 const ledger=JSON.parse(serialized),view=inspectLedger(ledger);
 if(expectedHead!==undefined&&view.head!==expectedHead)fail('Unexpected ledger head');
 return ledger;
}
export function exportLedger(ledger){inspectLedger(ledger);const result=JSON.stringify(ledger);if(Buffer.byteLength(result)>1024*1024)fail('Ledger exceeds export budget');return result}
