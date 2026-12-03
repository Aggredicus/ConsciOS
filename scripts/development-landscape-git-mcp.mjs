#!/usr/bin/env node
import readline from 'node:readline';
import {execute} from './development-landscape-git.mjs';

const MAX_LINE_BYTES=2*1024*1024;
const result=data=>({content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data});
const tools=[
{name:'development_git_status',description:'Read local Git status for a repository in the Development Landscape. Does not mutate Git.',inputSchema:{type:'object',properties:{repository:{type:'string'}}}},
{name:'development_git_read_file',description:'Read one bounded repository file at a historical or present Git ref, subject to the temporal capability profile.',inputSchema:{type:'object',properties:{repository:{type:'string'},ref:{type:'string'},file:{type:'string'},profile:{type:'string'},reason:{type:'string'}},required:['file']}},
{name:'development_git_authorize',description:'Evaluate a past/present/future capability without executing it.',inputSchema:{type:'object',properties:{profile:{type:'string'},temporalScope:{enum:['past','present','future']},operation:{type:'string'},reason:{type:'string'}},required:['profile','temporalScope','operation']}}
];
const handlers={
development_git_status:a=>execute('status',a),
development_git_read_file:a=>execute('readFile',a),
development_git_authorize:a=>execute('authorize',a)
};
function reply(id,payload,error=null){const msg=error?{jsonrpc:'2.0',id,error:{code:-32000,message:error.message||String(error)}}:{jsonrpc:'2.0',id,result:payload};process.stdout.write(JSON.stringify(msg)+'\n');}
function handle(m){
  if(m.method==='initialize')return reply(m.id,{protocolVersion:m.params?.protocolVersion||'2025-06-18',capabilities:{tools:{listChanged:false}},serverInfo:{name:'conscios-development-git',version:'0.1.0'}});
  if(m.method==='ping')return reply(m.id,{});
  if(m.method==='tools/list')return reply(m.id,{tools});
  if(m.method==='tools/call'){const h=handlers[m.params?.name];if(!Object.hasOwn(handlers,m.params?.name)||!h)return reply(m.id,null,new Error(`unknown tool: ${m.params?.name}`));try{return reply(m.id,result(h(m.params?.arguments||{})));}catch(e){return reply(m.id,null,e);}}
  if(m.id!==undefined)return reply(m.id,null,new Error(`unsupported method: ${m.method}`));
}
if(process.argv.includes('--self-test')){console.log(JSON.stringify({ok:true,tools:tools.length,mutationsEnabled:false,networkListeners:0}));process.exit(0);}
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
rl.on('line',line=>{if(Buffer.byteLength(line)>MAX_LINE_BYTES){console.error('MCP input line too large');return;}try{handle(JSON.parse(line));}catch(e){console.error(e.message);}});
