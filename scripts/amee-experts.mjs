import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {planAmee,loadAmeePolicy} from './amee-router.mjs';

const text=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x===x.trim();
const id=x=>text(x)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const sorted=x=>[...new Set(x)].sort();
const compare=(a,b)=>a<b?-1:a>b?1:0;
const resources=['memoryMiB','tokens','milliseconds'];
const sumLimit=1000000000;
const maxProfiles=128,maxEvidence=4096,maxSearchNodes=100000;
const requiredEvidence=['profileId','role','providerId','modelId','modelRevision','configurationRevision','skill','suite','sourceCommit','artifactSha256','trials','passed','kind','id'];
function requireValid(value,message){if(!value)throw new TypeError(message)}
function skills(value){return Array.isArray(value)&&value.length<=32&&value.every(text)&&new Set(value).size===value.length}
function budgetValid(value){return object(value)&&resources.every(k=>integer(value[k],1,sumLimit))}
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

// Wilson lower endpoint (95% nominal interval); conservative ranking heuristic,
// not proof that test outcomes are independent or that quality generalizes.
export function wilsonLower(passed,trials){
  requireValid(integer(trials,1,sumLimit)&&integer(passed,0,trials),'Invalid benchmark counts');
  const z=1.959963984540054,p=passed/trials,z2=z*z;
  return Math.max(0,(p+z2/(2*trials)-z*Math.sqrt((p*(1-p)+z2/(4*trials))/trials))/(1+z2/trials));
}

export function validateExpertRegistry(registry,agents){
  requireValid(object(registry)&&registry.version===1&&Array.isArray(registry.profiles)&&
    registry.profiles.length<=maxProfiles&&Array.isArray(registry.evidence)&&registry.evidence.length<=maxEvidence,
    'Invalid or oversized expert registry');
  const profiles=new Map(),evidenceIds=new Set(),cells=new Set();
  for(const p of registry.profiles){
    requireValid(object(p)&&id(p.id)&&!profiles.has(p.id)&&agents.has(p.role)&&
      id(p.providerId)&&text(p.modelId)&&text(p.modelRevision)&&text(p.configurationRevision)&&
      ['local','remote'].includes(p.execution)&&skills(p.skills)&&p.skills.length&&budgetValid(p.estimate),
      'Invalid or duplicate expert profile');
    profiles.set(p.id,p);
  }
  for(const e of registry.evidence){
    requireValid(object(e)&&requiredEvidence.every(k=>Object.hasOwn(e,k))&&id(e.id)&&!evidenceIds.has(e.id)&&
      profiles.has(e.profileId)&&text(e.skill)&&id(e.suite)&&/^[0-9a-f]{40}$/.test(e.sourceCommit)&&
      /^[0-9a-f]{64}$/.test(e.artifactSha256)&&integer(e.trials,1,1000000)&&integer(e.passed,0,e.trials)&&
      ['reviewed','fixture'].includes(e.kind)&&text(e.configurationRevision),
      'Invalid or duplicate benchmark evidence');
    const p=profiles.get(e.profileId);
    requireValid(e.role===p.role&&e.providerId===p.providerId&&e.modelId===p.modelId&&e.modelRevision===p.modelRevision&&e.configurationRevision===p.configurationRevision&&
      p.skills.includes(e.skill),'Benchmark identity does not match expert configuration');
    // One aggregate per profile/skill/suite/evidence class; never pool
    // repeated summaries or allow duplicate runs to inflate confidence.
    const cell=JSON.stringify([e.profileId,e.skill,e.suite,e.kind]);
    requireValid(!cells.has(cell),'Duplicate benchmark summary for profile, skill and suite');
    cells.add(cell);evidenceIds.add(e.id);
  }
  return registry;
}

// Registry is supplied by the trusted coordinator. "reviewed" is an external
// attestation, not a cryptographic verification performed by this module.
export function selectAmeeExperts(request,registry,{agents,policy,simulation=false}){
  const plan=planAmee(request,{agents,policy});
  validateExpertRegistry(registry,agents);
  requireValid(typeof simulation==='boolean','simulation must be boolean');
  const selection=request.selection;
  requireValid(object(selection)&&budgetValid(selection.budget)&&id(selection.benchmarkSuite),
    'Selection requires explicit resource budget and benchmark suite');
  const minTrials=selection.minTrials??5;
  requireValid(integer(minTrials,5,1000000),'minTrials must be 5 or more');
  const roleSkills=selection.roleSkills??{};
  requireValid(object(roleSkills)&&Object.keys(roleSkills).every(r=>plan.activation.implementationRoles.includes(r)&&skills(roleSkills[r])),
    'Role-specific skills must refer to active implementation roles');
  const normalizedRegistry={version:1,profiles:[...registry.profiles].sort((a,b)=>compare(a.id,b.id)),evidence:[...registry.evidence].sort((a,b)=>compare(a.id,b.id))};
  const report={version:'0.3.0',kind:'amee-expert-selection',authority:'proposal-only',
    evidenceMode:simulation?'fixture-simulation':'reviewed-attestation',
    evidenceVerification:'external-review-required; not verified by selector',
    registryDigest:hash(normalizedRegistry),plan,selectionStatus:'blocked',blockers:[],roles:[],selected:[],
    budget:{...selection.budget},estimatedTotals:null,search:{nodes:0,limit:maxSearchNodes},
    permissions:{execute:false,write:false,merge:false,expandContext:false,externalTransfer:false}};
  if(plan.status!=='planned'){report.blockers.push({reason:'ownership-plan-blocked'});return report}
  const groups=[];
  for(const assignment of plan.activation.assignments){
    const role=assignment.role;
    const requested=sorted([...assignment.requestedSkills,...(roleSkills[role]??[])]);
    requireValid(skills(requested),'Invalid combined skills');
    const required=requested.length?requested:['general-engineering'];
    const candidates=[],rejected=[];
    for(const p of normalizedRegistry.profiles.filter(p=>p.role===role)){
      let reason=null;
      if(p.execution!=='local')reason='remote-disabled';
      else if(!required.every(s=>p.skills.includes(s)))reason='missing-required-skill';
      else if(resources.some(k=>p.estimate[k]>selection.budget[k]))reason='individual-budget-exceeded';
      const evidence=[];
      if(!reason)for(const skill of required){
        const e=normalizedRegistry.evidence.find(e=>e.profileId===p.id&&e.skill===skill&&
          e.suite===selection.benchmarkSuite&&e.kind===(simulation?'fixture':'reviewed'));
        if(!e||e.trials<minTrials){reason='insufficient-benchmark-evidence';break}
        evidence.push({skill,id:e.id,trials:e.trials,passed:e.passed,sourceCommit:e.sourceCommit,
          artifactSha256:e.artifactSha256,lowerBound:Math.round(wilsonLower(e.passed,e.trials)*1000000)});
      }
      if(reason){rejected.push({profileId:p.id,reason});continue}
      // Maximize weakest covered skill, avoiding compensation for a weak skill
      // by strong results on a different skill. Integer score for stable ties.
      candidates.push({role,profileId:p.id,providerId:p.providerId,modelId:p.modelId,
        modelRevision:p.modelRevision,configurationRevision:p.configurationRevision,
        execution:p.execution,skills:required,estimate:Object.fromEntries(resources.map(k=>[k,p.estimate[k]])),
        score:Math.min(...evidence.map(e=>e.lowerBound)),evidence});
    }
    candidates.sort((a,b)=>b.score-a.score||compare(a.profileId,b.profileId));
    report.roles.push({role,requiredSkills:required,eligible:candidates,rejected});
    if(!candidates.length)report.blockers.push({role,reason:'no-eligible-evidenced-expert'});
    groups.push(candidates);
  }
  if(report.blockers.length)return report;
  // Exact search across one configuration per required role. Conservative
  // additive estimates bound concurrent memory and total serial tokens/time.
  // If the search cap is hit, return no purported optimum.
  let best=null,aborted=false;
  const zero=Object.fromEntries(resources.map(k=>[k,0]));
  function better(candidate,previous){
    if(!previous)return true;
    if(candidate.score!==previous.score)return candidate.score>previous.score;
    for(const k of ['tokens','memoryMiB','milliseconds'])
      if(candidate.total[k]!==previous.total[k])return candidate.total[k]<previous.total[k];
    return compare(candidate.key,previous.key)<0;
  }
  function visit(index,total,score,choices){
    if(aborted)return;
    if(++report.search.nodes>maxSearchNodes){aborted=true;return}
    if(index===groups.length){
      const candidate={total,score,choices:[...choices],key:JSON.stringify(choices.map(c=>c.profileId))};
      if(better(candidate,best))best=candidate;
      return;
    }
    for(const c of groups[index]){
      const next=Object.fromEntries(resources.map(k=>[k,total[k]+c.estimate[k]]));
      if(resources.some(k=>next[k]>selection.budget[k]))continue;
      visit(index+1,next,score+c.score,[...choices,c]);
      if(aborted)return;
    }
  }
  visit(0,zero,0,[]);
  if(aborted){report.blockers.push({reason:'selection-search-limit'});return report}
  if(!best){report.blockers.push({reason:'no-budget-feasible-complete-team'});return report}
  report.selectionStatus='selected';
  report.selected=best.choices;
  report.estimatedTotals=best.total;
  return report;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [requestFile,registryFile,...flags]=process.argv.slice(2);
  if(!requestFile||!registryFile||flags.length>1||(flags.length&&flags[0]!=='--simulate'))
    throw new Error('Usage: node scripts/amee-experts.mjs request.json registry.json [--simulate]');
  const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
  const report=selectAmeeExperts(read(requestFile),read(registryFile),{...loadAmeePolicy(),simulation:flags[0]==='--simulate'});
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(report.selectionStatus==='blocked')process.exitCode=2;
}
