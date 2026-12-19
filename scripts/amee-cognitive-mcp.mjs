import {deliberate} from './amee-cognitive-orchestration.mjs';
import {invoke} from './conscios-control-plane.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const MAX=256*1024;
const validId=id=>Number.isSafeInteger(id)||(typeof id==='string'&&Buffer.byteLength(id)<=128);
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'};
const unit={type:'number',minimum:0,maximum:1};
const request=obj({task:{type:'string',maxLength:2048},originRole:str,paths:{type:'array',minItems:1,maxItems:64,items:str},skills:{type:'array',maxItems:32,items:str},maxExperts:{type:'integer',minimum:1,maximum:14},integrationOwners:{type:'object',additionalProperties:str}},['task','originRole','paths']);
const sourceCommit={type:'string',pattern:'^[a-f0-9]{40}$'};
const observation=obj({id:str,source:str,kind:{enum:['progress','uncertainty','contradiction','resource-pressure','security-risk']},novelty:unit,goalRelevance:unit,predictionError:unit,urgency:unit,confidence:unit});
export const tools=Object.freeze([
 {name:'amee_status',description:'Report trusted local checkout and proposal-only authority.',inputSchema:obj({})},
 {name:'amee_plan',description:'Prepare bounded commit-pinned ownership plan; no dispatch.',inputSchema:obj({sourceCommit,request})},
 {name:'amee_deliberate',description:'Evaluate metadata feedback across bounded cognitive attention cycles; no raw contexts or execution.',inputSchema:obj({sourceCommit,request,frames:{type:'array',minItems:1,maxItems:16,items:{type:'array',maxItems:64,items:observation}},capacity:{type:'integer',minimum:1,maximum:16},consultationBudget:{type:'integer',minimum:0,maximum:16}})}
]);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const handlers=new Map([['amee_status',a=>invoke('status',a)],['amee_plan',a=>invoke('plan',a)],['amee_deliberate',a=>deliberate(a)]]);
const response=(id,result)=>({jsonrpc:'2.0',id,result});
const error=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
export function handle(m){
  if(!object(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string'||(Object.hasOwn(m,'id')&&!validId(m.id)))return error(null,-32600,'Invalid request');
  if(!Object.hasOwn(m,'id'))return null; // notifications do not execute tools
  const id=m.id;
  if(m.method==='initialize')return response(id,{protocolVersion:'2025-06-18',capabilities:{tools:{listChanged:false}},serverInfo:{name:'conscios-amee',version:'0.12.0'}});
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
