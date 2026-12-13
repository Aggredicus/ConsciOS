import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {planAmee,loadAmeePolicy} from './amee-router.mjs';
import {governanceBrief} from './active-governance-context.mjs';
import {buildAgentContext,materializeAgentContext,checkedContextPath} from './build-agent-context.mjs';

const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const policyPaths=['agents/OWNERSHIP.yaml','governance/path-policy.json'];
function git(root,args){
  return execFileSync('git',['-C',root,...args],{maxBuffer:32*1024*1024});
}
function snapshot(root){
  const commit=git(root,['rev-parse','--verify','HEAD^{commit}']).toString().trim();
  const top=fs.realpathSync(git(root,['rev-parse','--show-toplevel']).toString().trim());
  if(top!==fs.realpathSync(root))throw new Error('Use repository root for AMEE context preparation');
  const tree=new Map();
  for(const line of git(root,['ls-tree','-r','-z','--full-tree',commit]).toString('utf8').split('\0').filter(Boolean)){
    const i=line.indexOf('\t'),[mode,type,oid]=line.slice(0,i).split(' ');
    tree.set(line.slice(i+1),{mode,type,oid});
  }
  const verified=new Map();
  function expected(file){
    const e=tree.get(file);
    if(!e||e.type!=='blob'||!['100644','100755'].includes(e.mode))
      throw new Error('Context requires a tracked regular file: '+file);
    if(!verified.has(file))verified.set(file,digest(git(root,['cat-file','blob',e.oid])));
    return verified.get(file);
  }
  function verifyWorking(file){
    const full=checkedContextPath(root,file);
    const actual=digest(fs.readFileSync(full));
    if(actual!==expected(file))throw new Error('Working copy differs from source commit: '+file);
    return actual;
  }
  return {commit,tree,expected,verifyWorking};
}

// Only the trusted coordinator may call this. The full returned envelope is
// coordinator metadata; send only an individual materialized context to its role.
export function prepareAmeeContexts(request,{root=process.cwd()}={}){
  if(!request||typeof request!=='object'||Array.isArray(request))
    throw new TypeError('Request object required');
  for(const key of ['incoming','expansions','contextExpansions','manifest','plan'])
    if(Object.hasOwn(request,key))throw new Error('Unapproved context grant or plan: '+key);
  const pinned=snapshot(root);
  const policyHashes=Object.fromEntries(policyPaths.map(file=>[file,pinned.verifyWorking(file)]));
  const plan=planAmee(request,loadAmeePolicy(root));
  const bundle={version:'0.2.0',kind:'amee-context-bundle',authority:'proposal-only',
    sourceCommit:pinned.commit,policyHashes,plan,contexts:[]};
  if(plan.status!=='planned')return bundle;
  for(const assignment of plan.activation.assignments){
    // A selected integration path is the only implicit expansion. It was
    // checked by the router, is named exactly and must already be tracked.
    // New files are proposals and contribute no source bytes.
    const paths=assignment.paths;
    const expansions=[];
    for(const file of paths){
      if(pinned.tree.has(file)){
        pinned.verifyWorking(file);
        expansions.push({artifact:file,reason:'Explicit AMEE assignment at pinned source commit'});
      }else if(fs.existsSync(path.join(root,file))||pinned.tree.size&&
          [...pinned.tree.keys()].some(p=>p.startsWith(file+'/'))){
        throw new Error('Proposed new file collides with existing content: '+file);
      }
    }
    const manifest=buildAgentContext({root,role:assignment.role,task:plan.task,expansions});
    for(const item of manifest.files){
      if(item.sha256!==pinned.expected(item.path)||item.sha256!==pinned.verifyWorking(item.path))
        throw new Error('Context differs from source commit: '+item.path);
    }
    const governance=governanceBrief({sourceCommit:pinned.commit,role:assignment.role,contextId:manifest.id,paths,policyHashes});
    bundle.contexts.push({role:assignment.role,assignedPaths:paths,manifest,governance});
  }
  for(const file of policyPaths)pinned.verifyWorking(file);
  if(git(root,['rev-parse','--verify','HEAD^{commit}']).toString().trim()!==pinned.commit)
    throw new Error('Source commit changed during preparation');
  return bundle;
}

// The destination must be a newly created directory outside the checkout.
// No untrusted agent should have access to the coordinator's parent directory.
export function materializeAmeeContexts(request,{root=process.cwd(),destination}={}){
  const bundle=prepareAmeeContexts(request,{root});
  if(bundle.plan.status!=='planned')return bundle;
  if(!destination)throw new Error('Destination required');
  const target=path.resolve(destination);
  const canonical=path.join(fs.realpathSync(path.dirname(target)),path.basename(target));
  const source=fs.realpathSync(root);
  if(canonical===source||canonical.startsWith(source+path.sep))
    throw new Error('Destination must be outside source checkout');
  fs.mkdirSync(canonical,{mode:0o700}); // no reuse, including empty directories
  for(const item of bundle.contexts){
    const dir=path.join(canonical,item.role);
    materializeAgentContext(item.manifest,{root,destination:dir});
    fs.writeFileSync(path.join(dir,'AMEE_ASSIGNMENT.json'),JSON.stringify({
      version:1,role:item.role,sourceCommit:bundle.sourceCommit,
      contextId:item.manifest.id,assignedPaths:item.assignedPaths,
      authority:'proposal-only',permissions:bundle.plan.permissions,governance:item.governance
    },null,2)+'\n',{flag:'wx',mode:0o600});
  }
  return bundle;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [input,flag,destination,...rest]=process.argv.slice(2);
  if(!input||rest.length||(flag&&(!destination||flag!=='--materialize')))
    throw new Error('Usage: node scripts/amee-context.mjs request.json [--materialize /fresh/directory]');
  const request=JSON.parse(fs.readFileSync(input,'utf8'));
  const bundle=flag?materializeAmeeContexts(request,{destination}):prepareAmeeContexts(request);
  process.stdout.write(JSON.stringify(bundle,null,2)+'\n');
  if(bundle.plan.status==='blocked')process.exitCode=2;
}
