import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadOwnership,roleForPath,AUDIT_ROLES,OBSERVER_ROLE} from './conway-lib.mjs';

const sorted=values=>[...new Set(values)].sort();
const nonempty=x=>typeof x==='string'&&x.trim().length>0;
const validPath=p=>nonempty(p)&&p===p.trim()&&!p.startsWith('/')&&!/[\\:*?\[\]{}\x00-\x1f]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&s!=='.git');
const isolated=new Set(['Guardian',OBSERVER_ROLE,...AUDIT_ROLES]);

// A read-only observation edge never constitutes permission to dispatch a handoff.
// Avoid using independent observers, auditors or Guardian as ordinary relays.
export function handoffRoute(agents,source,target){
  if(!agents.has(source)||!agents.has(target))return null;
  const queue=[[source]],seen=new Set([source]);
  while(queue.length){
    const route=queue.shift(),last=route.at(-1);
    if(last===target)return route;
    for(const next of sorted(agents.get(last).communicatesWith)){
      if(!agents.has(next)||seen.has(next)||(isolated.has(next)&&next!==target))continue;
      seen.add(next);queue.push([...route,next]);
    }
  }
  return null;
}

// A plan is a proposal, never a filesystem capability or execution authorization.
export function planAmee(request,{agents,policy}){
  if(!request||!nonempty(request.task)||!agents.has(request.originRole))
    throw new TypeError('task and canonical originRole required');
  if(!Array.isArray(request.paths)||!request.paths.length||!request.paths.every(validPath))
    throw new TypeError('paths must be explicit, normalized repository-relative file paths');
  const maxExperts=request.maxExperts??4;
  if(!Number.isInteger(maxExperts)||maxExperts<1||maxExperts>agents.size)
    throw new TypeError('invalid maxExperts');
  const choices=request.integrationOwners??{};
  if(!choices||typeof choices!=='object'||Array.isArray(choices))
    throw new TypeError('integrationOwners must be a path-to-role object');
  const paths=sorted(request.paths);
  if(Object.keys(choices).some(p=>!paths.includes(p)))throw new TypeError('integration owner provided for unrequested path');
  const skills=request.skills??[];
  if(!Array.isArray(skills)||!skills.every(nonempty))throw new TypeError('skills must be names');
  const assignments=new Map(), blockers=[], protectedPaths=[];
  for(const file of paths){
    if(policy.protectedPaths.some(prefix=>file===prefix||file.startsWith(prefix))||
       file.startsWith('governance/')||file==='governance'){
      protectedPaths.push(file);blockers.push({file,reason:'protected-governance-review-required'});continue;
    }
    const owner=roleForPath(file,agents);
    const integration=policy.integrationPaths.filter(x=>file.startsWith(x.prefix)).sort((a,b)=>b.prefix.length-a.prefix.length)[0];
    const candidates=owner?[owner]:(integration?.roles??[]).filter(r=>agents.has(r));
    const chosen=Object.hasOwn(choices,file)?choices[file]:candidates.length===1?candidates[0]:candidates.includes(request.originRole)?request.originRole:null;
    if(!chosen||!candidates.includes(chosen)){
      blockers.push({file,reason:candidates.length?'explicit-valid-owner-required':'unowned-path',candidates:sorted(candidates)});continue;
    }
    if(AUDIT_ROLES.includes(chosen)&&!file.startsWith('audits/')){
      blockers.push({file,reason:'independent-auditor-cannot-implement'});continue;
    }
    if(integration&&!integration.roles.includes(chosen)&&!integration.roles.includes(request.originRole)){
      blockers.push({file,reason:'integration-role-required',candidates:sorted(integration.roles)});continue;
    }
    if(!assignments.has(chosen))assignments.set(chosen,[]);
    assignments.get(chosen).push(file);
  }
  const roles=sorted(assignments.keys());
  if(roles.length>maxExperts)blockers.push({reason:'expert-budget-exceeded',required:roles.length,limit:maxExperts});
  const routes=[];
  for(const role of roles){
    if(role===request.originRole)continue;
    const route=handoffRoute(agents,request.originRole,role);
    if(!route)blockers.push({role,reason:'no-declared-handoff-route'});
    else routes.push({role,route,required:'typed-development-handoff-per-edge'});
  }
  const coordinationRoles=sorted([request.originRole,...routes.flatMap(r=>r.route)].filter(r=>!roles.includes(r)));
  return {
    version:'0.1.0',kind:'amee-development-plan',authority:'proposal-only',
    task:request.task,originRole:request.originRole,
    status:blockers.length?'blocked':'planned',
    activation:{available:agents.size,implementationRoles:roles,maxExperts,coordinationRoles,
      assignments:roles.map(role=>({role,paths:assignments.get(role),requestedSkills:sorted(skills),context:'existing-role-scoped-context-builder'}))},
    handoffRoutes:routes,protectedPaths,blockers,
    review:{required:['Guardian',OBSERVER_ROLE],independentAuditRoles:[...AUDIT_ROLES],
      auditActivation:'separate-review-as-required',humanMergeRequired:true},
    permissions:{execute:false,write:false,merge:false,expandContext:false}
  };
}

export function loadAmeePolicy(root=process.cwd()){
  return {agents:loadOwnership(root),policy:JSON.parse(fs.readFileSync(path.join(root,'governance/path-policy.json'),'utf8'))};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [input,...rest]=process.argv.slice(2);
  if(!input||rest.length)throw new Error('Usage: node scripts/amee-router.mjs <request.json>');
  const plan=planAmee(JSON.parse(fs.readFileSync(input,'utf8')),loadAmeePolicy());
  process.stdout.write(JSON.stringify(plan,null,2)+'\n');
  if(plan.status==='blocked')process.exitCode=2;
}
