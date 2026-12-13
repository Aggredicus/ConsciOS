import {createLiveScheduler,makeBrowserObservation,LIVE_STAGE_ORDER} from './live-scheduler.mjs';
import {V0_ARCHITECTURE_VERSION} from './v0-modular.mjs';
import {V0_WORKSPACE_CAPACITY} from '../cognition/workspace/v0-runtime.mjs';

const fail=m=>{throw new TypeError(m)};
const exact=(x,required,optional=[])=>x&&typeof x==='object'&&!Array.isArray(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const policies=['raw','diverse','soft'];
function validate(a){
  if(!exact(a,['observations'],['workspacePolicy'])||!Array.isArray(a.observations)||a.observations.length<1||a.observations.length>8||
    a.observations.some(x=>typeof x!=='string'||!x.trim()||Buffer.byteLength(x,'utf8')>2048)||
    a.workspacePolicy!==undefined&&!policies.includes(a.workspacePolicy))fail('Supply 1–8 text observations, each at most 2048 UTF-8 bytes');
}
// This adapter runs the accepted deterministic scheduler, NOT the compact
// chatbot provider, a semantic LLM, or an autonomous action executor.
// The only input observations are explicitly supplied by the caller.
export function cognizeForPlugin(args){
  validate(args);
  const workspacePolicy=args.workspacePolicy??'raw';
  const fixture=args.observations.map((content,i)=>makeBrowserObservation({id:'obs-plugin-'+(i+1),content,type:'human.message'}));
  const scheduler=createLiveScheduler({fixture,workspacePolicy,cycle:1});
  const stages=[];
  for(const expected of LIVE_STAGE_ORDER){
    const step=scheduler.step();
    if(step.stage!==expected)throw new Error('Scheduler stage mismatch');
    stages.push({stage:step.stage,newEventIds:step.newEventIds,eventCount:step.eventCount});
  }
  if(!scheduler.isComplete())throw new Error('Incomplete cycle');
  const state=scheduler.snapshot();
  // Export metadata and the permitted deterministic report only. Never
  // export the raw observation collection or arbitrary candidate content
  // or a capability to execute an action.
  return {
    kind:'conscios-plugin-cycle',version:1,architectureVersion:V0_ARCHITECTURE_VERSION,
    mode:'deterministic-scheduler',modelInvoked:false,persistentMemory:false,externalActions:false,
    workspacePolicy,observationCount:fixture.length,stages,
    events:state.events.map(e=>({id:e.id,source:e.source,target:e.target,type:e.type,causalParents:e.causalParents,epistemicStatus:e.epistemicStatus,globallyAvailable:e.globallyAvailable})),
    workspace:{capacity:V0_WORKSPACE_CAPACITY,selected:state.workspace.map(e=>e.id),suppressed:state.suppressed.map(e=>e.id)},
    assessment:{confidence:state.meta.confidence,confidenceMeaning:'deterministic functional heuristic, not semantic accuracy',
      homeostasis:state.homeostasis.status,guardian:state.guardian.decision,executive:state.executive.status,
      selectedAction:state.executive.action?.kind??null},
    expression:state.guardian.decision==='allow'?state.expression?.content??null:null,
    traceRoot:state.traceRoot,
    limitations:['stateless cycle','rule-based prototype; no model inference','permitted expression may quote supplied observation text; no persistence','not evidence of subjective experience']
  };
}
export function compareWorkspacePolicies(args){
  if(!exact(args,['observations']))fail('Experiment requires observations only');
  validate(args);
  const results=policies.map(workspacePolicy=>{
    const r=cognizeForPlugin({...args,workspacePolicy});
    const roots=new Map(r.events.map(e=>[e.id,e]));
    const selectedRoots=r.workspace.selected.map(id=>roots.get(roots.get(id)?.causalParents[0])?.causalParents[0]).filter(Boolean);
    return {workspacePolicy,eventCount:r.events.length,selectedCount:r.workspace.selected.length,
      distinctObservationRoots:new Set(selectedRoots).size,suppressedCount:r.workspace.suppressed.length,
      guardian:r.assessment.guardian,confidence:r.assessment.confidence,traceRoot:r.traceRoot};
  });
  return {kind:'conscios-workspace-comparison',mode:'deterministic-descriptive',observationCount:args.observations.length,
    results,modelInvoked:false,persistentMemory:false,externalActions:false,
    interpretation:'Same explicit observations, three workspace policies. Descriptive functional outcomes only; no claims of intelligence or consciousness improvement.'};
}
