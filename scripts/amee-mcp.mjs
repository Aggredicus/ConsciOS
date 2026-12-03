import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {planAmee,loadAmeePolicy} from './amee-router.mjs';
import {prepareAmeeContexts} from './amee-context.mjs';
import {selectAmeeExperts} from './amee-experts.mjs';
import {admitReviewedRegistry,sha256} from './amee-worker-jobs.mjs';
import {buildAmeeStudio} from './amee-studio-observation.mjs';
import {cognizeForPlugin,compareWorkspacePolicies} from '../runtime/plugin-cycle.mjs';
import {V0_ARCHITECTURE_VERSION} from '../runtime/v0-modular.mjs';

const fail=m=>{throw new Error(m)};
const MAX_IN=128*1024,MAX_OUT=128*1024,MAX_CONFIG=8*1024*1024;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,required,optional=[])=>object(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const safePath=p=>typeof p==='string'&&p.length<=512&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&s.toLowerCase()!=='.git'&&s===s.trim()&&!s.endsWith('.')&&!/[\\:*?\[\]{}\x00-\x1f\x7f]/.test(s));
const read=(p)=>{const s=fs.lstatSync(p);if(!s.isFile()||s.size>MAX_CONFIG)fail('Invalid local configuration');return JSON.parse(fs.readFileSync(p,'utf8'))};
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{timeout:10000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
function rootPolicy(root){
  const commit=git(root,'rev-parse','--verify','HEAD^{commit}').toString().trim();
  for(const p of ['agents/OWNERSHIP.yaml','governance/path-policy.json']){
    const full=path.join(root,p);
    if(fs.realpathSync(full)!==full||!fs.lstatSync(full).isFile()||sha256(fs.readFileSync(full))!==sha256(git(root,'show',commit+':'+p)))fail('Policy must match the trusted checkout');
  }
  return {commit,...loadAmeePolicy(root)};
}
const requestSchema={type:'object',additionalProperties:false,required:['task','originRole','paths'],properties:{
  task:{type:'string',minLength:1,maxLength:4096},originRole:{type:'string',maxLength:64},paths:{type:'array',minItems:1,maxItems:64,items:{type:'string',maxLength:512}},
  maxExperts:{type:'integer',minimum:1,maximum:14},skills:{type:'array',maxItems:32,items:{type:'string',maxLength:128}},integrationOwners:{type:'object',additionalProperties:{type:'string',maxLength:64}}
}};
const selectionSchema={type:'object',additionalProperties:false,required:['benchmarkSuite','budget'],properties:{benchmarkSuite:{type:'string',maxLength:128},
  budget:{type:'object',additionalProperties:false,required:['memoryMiB','tokens','milliseconds'],properties:Object.fromEntries(['memoryMiB','tokens','milliseconds'].map(k=>[k,{type:'integer',minimum:1,maximum:1000000000}]))},
  minTrials:{type:'integer',minimum:5,maximum:1000000}}};
const selectSchema={...requestSchema,required:[...requestSchema.required,'selection'],properties:{...requestSchema.properties,selection:selectionSchema}};
const empty={type:'object',additionalProperties:false,properties:{}};
const tool=(name,description,inputSchema)=>({name,description,inputSchema,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}});
const observations={type:'array',minItems:1,maxItems:8,items:{type:'string',minLength:1,maxLength:2048}};
const cycleSchema={type:'object',additionalProperties:false,required:['observations'],properties:{observations,workspacePolicy:{enum:['raw','diverse','soft']}}};
const experimentSchema={type:'object',additionalProperties:false,required:['observations'],properties:{observations}};
export const tools=[
  tool('conscios_status','Inspect the actual available capabilities of this server, not simulated worker availability.',empty),
  tool('conscios_cognize','Run the existing stateless deterministic ConsciOS scheduler on explicit observations. No LLM, memory persistence or external actions.',cycleSchema),
  tool('conscios_experiment','Compare raw, diverse and soft workspace competition on identical supplied observations. Descriptive deterministic results only.',experimentSchema),
  tool('amee_inspect','Inspect configured repository roles and directed communication rules. No source content or local credentials returned.',empty),
  tool('amee_plan','Compute an ownership-constrained, proposal-only development plan. Explicit repository-relative file paths required.',requestSchema),
  tool('amee_context','Recompute the plan and inspect commit-pinned context counts for each role. No file content or context transfer.',requestSchema),
  tool('amee_select','Rank local expert configurations from an operator-configured independently signed reviewed registry. No fixture fallback or execution.',selectSchema)
];
function checkRequest(a,selection=false){
  if(!exact(a,['task','originRole','paths',...(selection?['selection']:[])],['maxExperts','skills','integrationOwners'])||
    typeof a.task!=='string'||!a.task.trim()||a.task.length>4096||typeof a.originRole!=='string'||a.originRole.length>64||
    !Array.isArray(a.paths)||a.paths.length<1||a.paths.length>64||!a.paths.every(safePath)||new Set(a.paths).size!==a.paths.length||
    (a.maxExperts!==undefined&&(!Number.isInteger(a.maxExperts)||a.maxExperts<1||a.maxExperts>14))||
    (a.skills!==undefined&&(!Array.isArray(a.skills)||a.skills.length>32||a.skills.some(s=>typeof s!=='string'||!s.trim()||s.length>128)))||
    (a.integrationOwners!==undefined&&(!object(a.integrationOwners)||Object.keys(a.integrationOwners).some(k=>!a.paths.includes(k)||typeof a.integrationOwners[k]!=='string'))))fail('Invalid bounded AMEE request');
  if(selection&&(!exact(a.selection,['benchmarkSuite','budget'],['minTrials'])||typeof a.selection.benchmarkSuite!=='string'||
    a.selection.benchmarkSuite.length>128||!exact(a.selection.budget,['memoryMiB','tokens','milliseconds'])||
    Object.values(a.selection.budget).some(v=>!Number.isSafeInteger(v)||v<1||v>1000000000)||
    (a.selection.minTrials!==undefined&&(!Number.isSafeInteger(a.selection.minTrials)||a.selection.minTrials<5||a.selection.minTrials>1000000))))fail('Invalid expert selection budget');
}
export function createAmeeService({root,registryFile,trustFile}={}){
  // Root and evidence files are operator configuration, never MCP arguments.
  // No default cwd: a copied plugin cannot accidentally open an unrelated repo.
  if(typeof root!=='string'||!path.isAbsolute(root))fail('Operator must configure an absolute AMEE repository root');
  root=fs.realpathSync(root);
  if(fs.realpathSync(git(root,'rev-parse','--show-toplevel').toString().trim())!==root)fail('Configure the exact Git root');
  if(Boolean(registryFile)!==Boolean(trustFile))fail('Registry and trust files must be configured together');
  const configured=Boolean(registryFile);
  if(configured&&(!path.isAbsolute(registryFile)||!path.isAbsolute(trustFile)))fail('Evidence configuration paths must be absolute');
  // Runtime imports are loaded from this checkout, not from a user-selected
  // second checkout. Reject mismatched root to keep reported provenance true.
  const implementationRoot=fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'));
  if(root!==implementationRoot)fail('Repository root must match the server implementation checkout');
  rootPolicy(root);
  const initialCommit=rootPolicy(root).commit;
  // An immutable trusted checkout is an operator prerequisite. Refuse tracked
  // changes and untracked executable files at startup; do not auto-update.
  if(git(root,'status','--porcelain','--untracked-files=all').toString().trim())fail('Use a clean, dedicated trusted checkout');

  return function call(name,a={}){
    const policy=rootPolicy(root);
    if(policy.commit!==initialCommit||git(root,'status','--porcelain','--untracked-files=all').toString().trim())fail('Restart server from a clean trusted checkout after changes');
    if(name==='conscios_status'){
      if(!exact(a,[]))fail('Status does not accept arguments');
      return {kind:'conscios-plugin-status',sourceCommit:policy.commit,architectureVersion:V0_ARCHITECTURE_VERSION,
        transport:'local-stdio',runtime:'deterministic-scheduler',modelInference:false,persistentMemory:false,
        workerDispatch:false,reviewedRegistryConfigured:configured,tools:tools.map(t=>t.name),
        permissions:{repositoryWrite:false,merge:false,externalActions:false,externalTransfer:false}};
    }
    if(name==='conscios_cognize')return {sourceCommit:policy.commit,...cognizeForPlugin(a)};
    if(name==='conscios_experiment')return {sourceCommit:policy.commit,...compareWorkspacePolicies(a)};
    if(name==='amee_inspect'){
      if(!exact(a,[]))fail('Inspect does not accept a path or other arguments');
      const o=buildAmeeStudio({root});
      return {kind:o.kind,sourceCommit:o.topologyCommit,roles:o.roles.map(({role,communicatesWith,observesAll})=>({role,communicatesWith,observesAll})),
        registryConfigured:configured,permissions:{execute:false,write:false,merge:false,externalTransfer:false}};
    }
    if(!['amee_plan','amee_context','amee_select'].includes(name))fail('Unknown tool');
    checkRequest(a,name==='amee_select');
    if(name==='amee_plan')return {sourceCommit:policy.commit,...planAmee(a,policy)};
    if(name==='amee_context'){
      const b=prepareAmeeContexts(a,{root});
      return {sourceCommit:b.sourceCommit,plan:b.plan,contexts:b.contexts.map(c=>({role:c.role,contextId:c.manifest.id,assignedPaths:c.assignedPaths,
        fileCount:c.manifest.files.length,sharedCount:c.manifest.sharedArtifacts.length,ownedCount:c.manifest.ownedArtifacts.length,interfaceCount:c.manifest.interfaceArtifacts.length})),
        contentReturned:false,authority:'proposal-only'};
    }
    if(!configured)return {selectionStatus:'blocked',reason:'no-operator-configured-reviewed-registry',plan:planAmee(a,policy),permissions:{execute:false,write:false,merge:false}};
    const registry=admitReviewedRegistry(read(registryFile),{...read(trustFile),agents:policy.agents});
    const r=selectAmeeExperts(a,registry,policy);
    // Omit arbitrary model labels and private reviewer/artifact paths.
    return {sourceCommit:policy.commit,selectionStatus:r.selectionStatus,plan:r.plan,blockers:r.blockers,
      selected:r.selected.map(x=>({role:x.role,profileId:x.profileId,score:x.score,estimate:x.estimate,evidenceCount:x.evidence.length})),
      estimatedTotals:r.estimatedTotals,budget:r.budget,permissions:r.permissions,evidenceVerification:'signature-and-artifact-checked'};
  };
}
export function handleMessage(m,service){
  if(!object(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string')return {jsonrpc:'2.0',id:m?.id??null,error:{code:-32600,message:'Invalid request'}};
  if(!Object.hasOwn(m,'id'))return null;
  const reply=result=>({jsonrpc:'2.0',id:m.id,result});
  if(m.method==='initialize')return reply({protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(m.params?.protocolVersion)?m.params.protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false}},serverInfo:{name:'conscios',version:'0.10.0'}});
  if(m.method==='ping')return reply({});
  if(m.method==='tools/list')return reply({tools});
  if(m.method==='tools/call'){
    try{
      const data=service(m.params?.name,m.params?.arguments??{});
      const text=JSON.stringify(data);
      if(Buffer.byteLength(text)>MAX_OUT)fail('Tool response exceeds limit');
      return reply({content:[{type:'text',text}]});
    }catch{
      // Avoid echoing local paths, file content, keys or Git stderr.
      return reply({isError:true,content:[{type:'text',text:'AMEE request rejected. Check configured repository, exact paths, policy, resource bounds and evidence configuration.'}]});
    }
  }
  return {jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Unsupported method'}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [root=process.env.AMEE_REPO_ROOT,...rest]=process.argv.slice(2);
  if(rest.length)fail('Usage: node amee-mcp.mjs /absolute/repository');
  const service=createAmeeService({root,registryFile:process.env.AMEE_REGISTRY_FILE,trustFile:process.env.AMEE_TRUST_FILE});
  let pending=Buffer.alloc(0);
  for await(const chunk of process.stdin){
    pending=Buffer.concat([pending,chunk]);
    let i;
    while((i=pending.indexOf(10))!==-1){
      const line=pending.subarray(0,i);pending=pending.subarray(i+1);
      if(line.length>MAX_IN){process.stderr.write('MCP input cap exceeded\n');process.exit(2)}
      if(!line.length)continue;
      let reply;
      try{reply=handleMessage(JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(line)),service)}
      catch{reply={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}}
      if(reply)process.stdout.write(JSON.stringify(reply)+'\n');
    }
    if(pending.length>MAX_IN){process.stderr.write('MCP input cap exceeded\n');process.exit(2)}
  }
}
