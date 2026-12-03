import {status,plan} from './conscios-control-plane.mjs';
import {loadAmeePolicy,handoffRoute} from './amee-router.mjs';
import {prepareWorkerJobs} from './amee-worker-jobs.mjs';
import {engineeringAttention} from '../cognition/workspace/engineering-attention.mjs';
import {proposeEngineeringConsultation} from '../cognition/metacognition/engineering-recruitment.mjs';
import {engineeringBudget} from '../cognition/homeostasis/engineering-budget.mjs';
import {gateEngineeringProposal} from '../cognition/guardian/engineering-gate.mjs';
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const permissions=()=>({execute:false,dispatch:false,write:false,merge:false,expandContext:false,benchmarkAdmission:false});
const pinned=(root,commit)=>{const s=status(root);if(s.sourceCommit!==commit||s.dirty)throw Error('Clean exact source commit required');};
// A finite, deterministic replay of metadata feedback. Not independent agents,
// authenticated observations, an actual handoff, or an execution scheduler.
export function deliberate(input,{root=process.cwd()}={}){
  if(!exact(input,['sourceCommit','request','frames','capacity','consultationBudget'])||
    !Array.isArray(input.frames)||input.frames.length<1||input.frames.length>16||
    Buffer.byteLength(JSON.stringify(input))>256*1024)throw Error('Invalid bounded deliberation input');
  pinned(root,input.sourceCommit);
  const planned=plan({sourceCommit:input.sourceCommit,request:input.request},{root});
  const {agents}=loadAmeePolicy(root);
  const route=handoffRoute(agents,'GlobalWorkspace','Metacognition');
  if(!route)throw Error('No declared attention-to-metacognition handoff route');
  let used=0,latchedRisk=false,latchedPressure=false;
  engineeringBudget(input.consultationBudget,used,false);
  const cycles=[];
  const seen=new Set();
  for(const [index,frame] of input.frames.entries()){
    const attention=engineeringAttention(frame,input.capacity,agents);
    for(const observation of frame){if(seen.has(observation.id))throw Error('Duplicate observation across cycles');seen.add(observation.id);}
    latchedRisk ||= attention.riskIds.length>0;
    latchedPressure ||= attention.resourcePressure;
    const budget=engineeringBudget(input.consultationBudget,used,latchedPressure);
    const proposal=proposeEngineeringConsultation(attention);
    const gate=gateEngineeringProposal({planStatus:planned.plan.status,riskIds:latchedRisk?['reported']:[],resourcePressure:latchedPressure,budget,consultation:proposal,agents});
    const consultation=gate.disposition==='proposal-only'?proposal:null;
    if(consultation)used++;
    cycles.push({index,admitted:attention.admitted.map(o=>({id:o.id,source:o.source,kind:o.kind,salience:o.salience})),suppressedIds:attention.suppressedIds,riskIds:attention.riskIds,resourcePressure:attention.resourcePressure,proposedMetadataRoute:[...route],consultation,gate,budget:engineeringBudget(input.consultationBudget,used,latchedPressure)});
  }
  pinned(root,input.sourceCommit);
  return {version:'0.12.0',kind:'amee-cognitive-deliberation',sourceCommit:input.sourceCommit,
    status:planned.plan.status!=='planned'||latchedRisk||latchedPressure?'withheld':'proposal-only',
    mandatoryRoles:[...planned.plan.activation.implementationRoles],
    blockers:planned.plan.blockers,cycles,consultationsProposed:used,
    observationsAuthenticated:false,independentReviewRequired:true,humanMergeRequired:true,permissions:permissions()};
}
// Trusted local coordinator only. Compose existing signed registry admission,
// selection and scoped job builder; never execute or expose raw jobs via MCP.
// Registry and evidenceTrust must be independently provisioned by the operator.
export function prepareCognitiveJobs(input,selection,registry,{root=process.cwd(),evidenceTrust,simulation=false}={}){
  const deliberation=deliberate(input,{root});
  if(deliberation.status!=='proposal-only')return {deliberation,jobSet:null};
  const jobSet=prepareWorkerJobs({...input.request,selection},registry,{root,evidenceTrust,simulation});
  if(jobSet.sourceCommit!==input.sourceCommit)throw Error('Job source mismatch');
  pinned(root,input.sourceCommit);
  return {deliberation,jobSet};
}
