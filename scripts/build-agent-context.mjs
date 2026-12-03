import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadOwnership,ownershipRoots } from './conway-lib.mjs';

const SHARED=['CONSCIOS_CHARTER.md','WELFARE_PROTOCOL.md','SCIENTIFIC_METHOD.md','agents/OWNERSHIP.yaml'];
const CONTRACT_FILES={
  Sensorium:'agents/sensorium.agent.yaml',GlobalWorkspace:'agents/workspace.agent.yaml',WorldModel:'agents/world-model.agent.yaml',
  SelfModel:'agents/self-model.agent.yaml',Memory:'agents/memory.agent.yaml',Counterfactual:'agents/counterfactual.agent.yaml',
  Metacognition:'agents/metacognition.agent.yaml',Homeostasis:'agents/homeostasis.agent.yaml',Guardian:'agents/guardian.agent.yaml',
  Executive:'agents/executive.agent.yaml',Expression:'agents/expression.agent.yaml',ObserverScientist:'agents/observer-scientist.agent.yaml',
  ScientificAuditor:'agents/scientific-auditor.agent.yaml',WelfareAuditor:'agents/welfare-auditor.agent.yaml'
};

function normalize(p){return p.split(path.sep).join('/').replace(/^\.\//,'')}
function stripGlob(glob){return glob.replace(/\/\*\*.*$/,'').replace(/\/$/,'')}
// Trusted coordinator only. Reject ambiguous paths and symlinks at every
// component; this is not protection against a concurrent hostile filesystem.
export function checkedContextPath(root,relative){
  if(typeof relative!=='string'||!relative||relative!==relative.trim()||
     /[\\:*?\[\]{}\x00-\x1f]/.test(relative)||
     relative.split('/').some(x=>!x||x==='.'||x==='..'||x.toLowerCase()==='.git'))
    throw new Error('Invalid context artifact path: '+relative);
  let full=fs.realpathSync(root);
  for(const segment of relative.split('/')){
    full=path.join(full,segment);
    const stat=fs.lstatSync(full);
    if(stat.isSymbolicLink()||(!stat.isFile()&&!stat.isDirectory()))
      throw new Error('Unsafe context artifact: '+relative);
  }
  return full;
}
function listFiles(root,relative){
  const full=checkedContextPath(root,relative);
  const stat=fs.lstatSync(full);
  if(stat.isFile())return [relative];
  return fs.readdirSync(full).sort().flatMap(name=>listFiles(root,relative+'/'+name));
}
function namedFile(root,relative){
  if(!fs.lstatSync(checkedContextPath(root,relative)).isFile())
    throw new Error('Explicit context grants must name a single file: '+relative);
  return relative;
}
function readContextFile(root,relative){
  const full=namedFile(root,relative);
  const fd=fs.openSync(checkedContextPath(root,full),fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  try{
    if(!fs.fstatSync(fd).isFile())throw new Error('Not a regular file: '+relative);
    return fs.readFileSync(fd);
  }finally{fs.closeSync(fd)}
}
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function hashFile(root,relative){return sha256(readContextFile(root,relative))}
function unique(values){return [...new Set(values.map(normalize))].sort()}
function contextId(role,task,files){return 'CTX-'+crypto.createHash('sha256').update(JSON.stringify({role,task,files})).digest('hex').slice(0,16)}

export function buildAgentContext({root=process.cwd(),role,task,incoming=[],expansions=[]}={}){
  if(!role||!task) throw new Error('role and task are required');
  checkedContextPath(root,'agents/OWNERSHIP.yaml');
  const agents=loadOwnership(root);const agent=agents.get(role);
  if(!agent) throw new Error(`Unknown ConsciOS role: ${role}`);
  const contract=CONTRACT_FILES[role];if(!contract) throw new Error(`No contract file mapping for ${role}`);
  const shared=unique([...SHARED,contract].flatMap(p=>listFiles(root,p)));
  const owned=unique(agent.owns.map(stripGlob).flatMap(p=>listFiles(root,p)));
  const interfaces=unique(listFiles(root,'interfaces'));
  const incomingFiles=unique(incoming.map(p=>namedFile(root,p)));
  const expansionEntries=expansions.map(item=>{
    if(!item||typeof item.artifact!=='string'||typeof item.reason!=='string'||!item.reason.trim()) throw new Error('Each context expansion requires artifact and reason');
    return {artifact:namedFile(root,item.artifact),reason:item.reason.trim()};
  });
  const expansionFiles=unique(expansionEntries.map(x=>x.artifact));
  const categories=[['shared',shared],['owned',owned],['interface',interfaces],['incoming',incomingFiles],['expansion',expansionFiles]];
  const sourceFor=new Map();
  for(const [source,files] of categories) for(const file of files) if(!sourceFor.has(file)) sourceFor.set(file,source);
  const files=unique([...sourceFor.keys()]).map(file=>({path:file,sha256:hashFile(root,file),source:sourceFor.get(file)}));
  const allowedRoots=new Set(agent.owns.map(stripGlob));
  const auditRoot=role==='ScientificAuditor'?'audits/scientific':role==='WelfareAuditor'?'audits/welfare':null;
  const forbiddenRoots=ownershipRoots(agents).map(x=>x.root).filter(r=>!allowedRoots.has(r) && r!==auditRoot);
  for(const rootName of ['runtime','live']) if(!allowedRoots.has(rootName)) forbiddenRoots.push(rootName);
  return {
    version:1,id:contextId(role,task,files),role,task,
    sharedArtifacts:shared,ownedArtifacts:owned,interfaceArtifacts:interfaces,incomingArtifacts:incomingFiles,
    contextExpansions:expansionEntries,forbiddenRoots:unique(forbiddenRoots),files
  };
}

export function materializeAgentContext(manifest,{root=process.cwd(),destination}={}){
  if(!destination)throw new Error('destination is required');
  if(!manifest||manifest.version!==1||!Array.isArray(manifest.files)||
     manifest.id!==contextId(manifest.role,manifest.task,manifest.files))
    throw new Error('Invalid context manifest identity');
  const names=new Set();
  // Preflight and retain exact bytes before creating any output.
  const entries=manifest.files.map(item=>{
    if(!item||names.has(item.path)||item.path.toLowerCase()==='context_manifest.json')
      throw new Error('Duplicate or reserved context path');
    names.add(item.path);
    const bytes=readContextFile(root,item.path);
    if(sha256(bytes)!==item.sha256)throw new Error('Context digest mismatch: '+item.path);
    return {relative:item.path,bytes};
  });
  const target=path.resolve(destination);
  const parent=fs.realpathSync(path.dirname(target));
  const canonical=path.join(parent,path.basename(target));
  const sourceRoot=fs.realpathSync(root);
  if(canonical===sourceRoot||canonical.startsWith(sourceRoot+path.sep))
    throw new Error('Context destination must be outside source checkout');
  try{fs.mkdirSync(canonical,{mode:0o700})}
  catch(e){if(e.code!=='EEXIST')throw e}
  const stat=fs.lstatSync(canonical);
  if(!stat.isDirectory()||stat.isSymbolicLink()||fs.readdirSync(canonical).length)
    throw new Error('Context destination must be a fresh or empty real directory');
  for(const item of entries){
    const file=path.join(canonical,item.relative);
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(file,item.bytes,{flag:'wx',mode:0o600});
  }
  fs.writeFileSync(path.join(canonical,'CONTEXT_MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
}

function parseArgs(argv){
  const result={incoming:[],expansions:[]};result.role=argv.shift();
  while(argv.length){const flag=argv.shift();const value=argv.shift();
    if(flag==='--task')result.task=value;
    else if(flag==='--incoming')result.incoming.push(...value.split(',').filter(Boolean));
    else if(flag==='--expand'){const i=value.indexOf('::');if(i<1)throw new Error('--expand expects artifact::reason');result.expansions.push({artifact:value.slice(0,i),reason:value.slice(i+2)});}
    else if(flag==='--write')result.write=value;
    else if(flag==='--materialize')result.materialize=value;
    else throw new Error(`Unknown argument: ${flag}`);
  }return result;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const args=parseArgs(process.argv.slice(2));const manifest=buildAgentContext(args);const json=JSON.stringify(manifest,null,2)+'\n';
  if(args.write){fs.mkdirSync(path.dirname(path.resolve(args.write)),{recursive:true});fs.writeFileSync(args.write,json)}else process.stdout.write(json);
  if(args.materialize)materializeAgentContext(manifest,{destination:args.materialize});
}
