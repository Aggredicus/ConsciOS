import {deliberate} from './amee-cognitive-orchestration.mjs';
import {invoke} from './conscios-control-plane.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {cognizeForPlugin,compareWorkspacePolicies} from '../runtime/plugin-cycle.mjs';
import {loadAmeePolicy} from './amee-router.mjs';
import {selectAmeeExperts} from './amee-experts.mjs';
import {admitReviewedRegistry} from './amee-worker-jobs.mjs';
import {readOperatorBytes} from './amee-cognitive-local-batch.mjs';
import {V0_ARCHITECTURE_VERSION} from '../runtime/v0-modular.mjs';
import {realpathSync} from 'node:fs';

const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let pinnedCommit=null;
function checkedStatus(){
 if(realpathSync(process.cwd())!==realpathSync(root))throw Error('Start at trusted implementation checkout root');
 const s=invoke('status',{});
 if(s.dirty)throw Error('Clean trusted checkout required');
 if(pinnedCommit!==null&&s.sourceCommit!==pinnedCommit)throw Error('Restart at reviewed exact commit');
 pinnedCommit=s.sourceCommit;return s;
}
const configured=()=>Boolean(process.env.AMEE_REGISTRY_FILE&&process.env.AMEE_TRUST_FILE);
const readonly=()=>({execute:false,dispatch:false,write:false,merge:false,expandContext:false,benchmarkAdmission:false});
function pluginStatus(a){
 if(!exact(a,[]))throw Error('No arguments accepted');
 const s=checkedStatus();return {kind:'conscios-plugin-status',sourceCommit:s.sourceCommit,architectureVersion:V0_ARCHITECTURE_VERSION,
 transport:'local-stdio',runtime:'deterministic-scheduler',modelInference:false,persistentMemory:false,workerDispatch:false,
 reviewedRegistryConfigured:configured(),tools:tools.map(t=>t.name),permissions:readonly(),humanMergeRequired:true};
}
function inspect(a){
 if(!exact(a,[]))throw Error('No arguments accepted');
 const s=checkedStatus(),{agents}=loadAmeePolicy(root);
 return {sourceCommit:s.sourceCommit,roles:[...agents].map(([role,r])=>({role,communicatesWith:r.communicatesWith})),permissions:readonly()};
}
function context(a){
 const s=checkedStatus(),result=invoke('plan',a,{root});
 if(result.sourceCommit!==s.sourceCommit)throw Error('Source changed');
 return {...result,kind:'amee-context-summary',contentReturned:false};
}
function select(a){
 if(!exact(a,['sourceCommit','request','selection'])||!object(a.selection)||!exact(a.selection.budget,['memoryMiB','tokens','milliseconds'])||
   !Object.values(a.selection.budget).every(v=>Number.isSafeInteger(v)&&v>0&&v<=1000000000)||
   typeof a.selection.benchmarkSuite!=='string'||!a.selection.benchmarkSuite||a.selection.benchmarkSuite.length>128||
   !Object.keys(a.selection).every(k=>['benchmarkSuite','budget','minTrials'].includes(k))||
   (a.selection.minTrials!==undefined&&(!Number.isSafeInteger(a.selection.minTrials)||a.selection.minTrials<5||a.selection.minTrials>1000000)))throw Error('Bounded selection required');
 const plan=context({sourceCommit:a.sourceCommit,request:a.request});
 if(Boolean(process.env.AMEE_REGISTRY_FILE)!==Boolean(process.env.AMEE_TRUST_FILE))throw Error('Configure both evidence files or neither');
 if(plan.plan.status!=='planned'||!configured())return {sourceCommit:plan.sourceCommit,selectionStatus:'blocked',reason:plan.plan.status!=='planned'?'ownership-plan-blocked':'no-operator-configured-reviewed-registry',plan:plan.plan,permissions:readonly()};
 const read=f=>JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(readOperatorBytes(f,root)));
 const policy=loadAmeePolicy(root),registry=admitReviewedRegistry(read(process.env.AMEE_REGISTRY_FILE),{...read(process.env.AMEE_TRUST_FILE),agents:policy.agents});
 const result=selectAmeeExperts({...a.request,selection:a.selection},registry,policy);
 checkedStatus();
 return {sourceCommit:plan.sourceCommit,selectionStatus:result.selectionStatus,blockers:result.blockers,selected:result.selected.map(({role,profileId,score,estimate,evidence})=>({role,profileId,score,estimate,evidenceCount:evidence.length})),estimatedTotals:result.estimatedTotals,budget:result.budget,permissions:readonly(),evidenceVerification:'signature-and-artifact-checked'};
}

const MAX=256*1024;
const validId=id=>Number.isSafeInteger(id)||(typeof id==='string'&&Buffer.byteLength(id)<=128);
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'};
const unit={type:'number',minimum:0,maximum:1};
const request=obj({task:{type:'string',maxLength:2048},originRole:str,paths:{type:'array',minItems:1,maxItems:64,items:str},skills:{type:'array',maxItems:32,items:str},maxExperts:{type:'integer',minimum:1,maximum:14},integrationOwners:{type:'object',additionalProperties:str}},['task','originRole','paths']);
const sourceCommit={type:'string',pattern:'^[a-f0-9]{40}$'};
const observation=obj({id:str,source:str,kind:{enum:['progress','uncertainty','contradiction','resource-pressure','security-risk']},novelty:unit,goalRelevance:unit,predictionError:unit,urgency:unit,confidence:unit});
const observations={type:'array',minItems:1,maxItems:8,items:{type:'string',minLength:1,maxLength:2048}};
const selection=obj({benchmarkSuite:{type:'string',maxLength:128},budget:obj(Object.fromEntries(['memoryMiB','tokens','milliseconds'].map(k=>[k,{type:'integer',minimum:1,maximum:1000000000}]))),minTrials:{type:'integer',minimum:5,maximum:1000000}},['benchmarkSuite','budget']);
export const tools=Object.freeze([
 {name:'amee_status',description:'Report trusted local checkout and proposal-only authority.',inputSchema:obj({})},
 {name:'amee_plan',description:'Prepare bounded commit-pinned ownership plan; no dispatch.',inputSchema:obj({sourceCommit,request})},
 {name:'amee_deliberate',description:'Evaluate metadata feedback across bounded cognitive attention cycles; no raw contexts or execution.',inputSchema:obj({sourceCommit,request,frames:{type:'array',minItems:1,maxItems:16,items:{type:'array',maxItems:64,items:observation}},capacity:{type:'integer',minimum:1,maximum:16},consultationBudget:{type:'integer',minimum:0,maximum:16}})},
 {name:'conscios_status',description:'Inspect actual local scheduler and MCP capabilities.',inputSchema:obj({})},
 {name:'conscios_cognize',description:'Run one accepted deterministic cognitive cycle; no LLM or persistence.',inputSchema:obj({observations,workspacePolicy:{enum:['raw','diverse','soft']}},['observations'])},
 {name:'conscios_experiment',description:'Compare three workspace policies on explicit observations.',inputSchema:obj({observations})},
 {name:'amee_inspect',description:'Inspect canonical roles and directed communication edges.',inputSchema:obj({})},
 {name:'amee_context',description:'Return commit-pinned scoped context metadata, never source.',inputSchema:obj({sourceCommit,request})},
 {name:'amee_select',description:'Select only independently attested local expert configurations; no execution.',inputSchema:obj({sourceCommit,request,selection})},
 {name:'amee_compare',description:'Compute descriptive paired A–E benchmark outcomes, never admit evidence.',inputSchema:obj({suite:{type:'object'},observations:{type:'array',maxItems:640,items:{type:'object'}}})}
]);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const handlers=new Map([
 ['amee_status',a=>{checkedStatus();return invoke('status',a)}],
 ['amee_plan',a=>{checkedStatus();return invoke('plan',a)}],
 ['amee_deliberate',a=>{checkedStatus();return deliberate(a)}],
 ['conscios_status',pluginStatus],['conscios_cognize',a=>{const s=checkedStatus();return {sourceCommit:s.sourceCommit,...cognizeForPlugin(a)}}],
 ['conscios_experiment',a=>{const s=checkedStatus();return {sourceCommit:s.sourceCommit,...compareWorkspacePolicies(a)}}],
 ['amee_inspect',inspect],['amee_context',context],['amee_select',select],
 ['amee_compare',a=>{checkedStatus();return invoke('compare',a)}]
]);
const response=(id,result)=>({jsonrpc:'2.0',id,result});
const error=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
export function handle(m){
  if(!object(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string'||(Object.hasOwn(m,'id')&&!validId(m.id)))return error(null,-32600,'Invalid request');
  if(!Object.hasOwn(m,'id'))return null; // notifications do not execute tools
  const id=m.id;
  if(m.method==='initialize')return response(id,{protocolVersion:'2025-06-18',capabilities:{tools:{listChanged:false}},serverInfo:{name:'conscios-amee',version:'0.13.0'}});
  if(m.method==='ping')return response(id,{});
  if(m.method==='tools/list')return response(id,{tools});
  if(m.method!=='tools/call')return error(id,-32601,'Unknown method');
  const params=m.params;
  if(!object(params)||!handlers.has(params.name)||!object(params.arguments??{}))return error(id,-32602,'Invalid or unsupported tool');
  try{
    const value=handlers.get(params.name)(params.arguments??{});
    const payload=JSON.stringify(value);
    if(Buffer.byteLength(payload)>MAX)return error(id,-32000,'Response limit exceeded');
    return response(id,{content:[{type:'text',text:payload}]});
  }catch{return error(id,-32000,'Tool rejected input or trusted checkout unavailable');}
}
// Every reply, including discovery and errors, shares the complete wire cap.
// IDs are bounded before echoing; fallback errors retain only a valid ID.
export function serializeReply(reply){
  const wire=JSON.stringify(reply)+'\n';
  if(Buffer.byteLength(wire)<=MAX)return wire;
  return JSON.stringify(error(validId(reply?.id)?reply.id:null,-32000,'Response frame limit exceeded'))+'\n';
}
// Await each write callback before handling another frame. This bounds queued
// output even when a host sends requests but does not drain its response pipe.
export async function serveStdio(input,output){
  let parts=[],length=0,dropping=false;
  const flush=async()=>{
    let reply=null;
    if(!dropping&&length){
      try{reply=handle(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,length))))}
      catch{reply=error(null,-32700,'Invalid JSON');}
    }else if(dropping)reply=error(null,-32600,'Request limit exceeded');
    parts=[];length=0;dropping=false;
    if(reply)await new Promise((resolve,reject)=>output.write(serializeReply(reply),err=>err?reject(err):resolve()));
  };
  for await(const chunk of input){
    let start=0;
    while(start<chunk.length){
      const end=chunk.indexOf(10,start),stop=end===-1?chunk.length:end;
      const part=chunk.subarray(start,stop);
      if(!dropping){length+=part.length;if(length+1>MAX){dropping=true;parts=[];length=0;}else if(part.length)parts.push(part);}
      if(end!==-1)await flush();
      start=stop+(end===-1?0:1);
    }
  }
  // MCP stdio messages require newline termination; do not process partial data.
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await serveStdio(process.stdin,process.stdout);
