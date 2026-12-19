import {createLiveScheduler,makeBrowserObservation,LIVE_STAGE_ORDER} from './live-scheduler.mjs';
import {runRecurrentLaboratoryV1} from './recurrent-shadow-v1.mjs';

export const PREVIEW_VERSION='0.13-preview.1';
const allowed=['raw','diverse','soft'];
export function runPreview(observations,policy='diverse'){
  if(!allowed.includes(policy))throw new TypeError('Unknown workspace policy');
  if(!Array.isArray(observations)||observations.length<1||observations.length>8)throw new TypeError('Enter 1–8 observations');
  const fixture=observations.map((o,i)=>{
    if(!o||typeof o.text!=='string'||!o.text.trim()||o.text.length>1000)throw new TypeError('Each observation must contain 1–1000 characters');
    for(const k of ['novelty','goalRelevance','predictionError','urgency'])if(!Number.isFinite(o[k])||o[k]<0||o[k]>1)throw new TypeError('Invalid '+k);
    return makeBrowserObservation({id:'preview-'+(i+1),content:o.text.trim(),novelty:o.novelty,goalRelevance:o.goalRelevance,predictionError:o.predictionError,urgency:o.urgency});
  });
  const start=globalThis.performance?.now?.();
  const scheduler=createLiveScheduler({fixture,workspacePolicy:policy,cycle:1}),stages=[];
  for(const expected of LIVE_STAGE_ORDER){
    const step=scheduler.step();
    if(step.stage!==expected)throw new Error('Unexpected scheduler stage');
    stages.push({stage:step.stage,newEventIds:step.newEventIds,eventCount:step.eventCount});
  }
  if(!scheduler.isComplete())throw new Error('Incomplete scheduler');
  const state=scheduler.snapshot(),ids=new Set();
  for(const event of state.events){
    if(ids.has(event.id)||event.causalParents.some(id=>!ids.has(id)))throw new Error('Invalid causal ancestry: '+event.id);
    ids.add(event.id);
  }
  if(state.expression&&(state.guardian.decision!=='allow'||state.executive.status!=='selected'))throw new Error('Expression without permission');
  return {previewVersion:PREVIEW_VERSION,architectureVersion:scheduler.describe().architectureVersion,
    mode:'deterministic-stateless',modelInvoked:false,persistentMemory:false,externalActionExecution:false,
    policy,observationCount:fixture.length,elapsedMs:start===undefined?null:globalThis.performance.now()-start,
    stages,state};
}
export function runRecurrencePreview(){
  return {previewVersion:PREVIEW_VERSION,mode:'shadow-controlled-fixture',modelInvoked:false,physicalTelemetry:false,
    ...runRecurrentLaboratoryV1()};
}
