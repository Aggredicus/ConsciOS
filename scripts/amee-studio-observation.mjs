import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {loadAmeePolicy} from './amee-router.mjs';
import {verifyScopedJob} from './amee-dispatch.mjs';
import {validateWorkerResult,sha256} from './amee-worker-jobs.mjs';

const fail=m=>{throw new Error(m)};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const token=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/.test(x);
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const commit=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
const cap=32*1024*1024;
function read(file){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>cap)fail('Invalid or oversized observation input');
  return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(fs.readFileSync(file)));
}
function head(root){return execFileSync('git',['-C',root,'rev-parse','--verify','HEAD^{commit}'],{encoding:'utf8'}).trim()}

// This is an explicit allowlist projection, never a copy of a job, source file,
// task, candidate text, secret, provider URL, receipt or reviewer key.
export function buildAmeeStudio({root=process.cwd(),jobSet=null,candidates=[]}={}){
  const {agents}=loadAmeePolicy(root);
  const sourceCommit=head(root);
  if(!commit(sourceCommit))fail('Expected SHA-1 repository commit');
  const roles=[...agents.keys()].sort();
  const expectedPolicy=Object.fromEntries(['agents/OWNERSHIP.yaml','governance/path-policy.json'].map(f=>[f,sha256(execFileSync('git',['-C',root,'show',sourceCommit+':'+f]))]));
  if(Object.keys(expectedPolicy).some(f=>sha256(fs.readFileSync(path.join(root,f)))!==expectedPolicy[f]))fail('Working policy differs from topology commit');
  const topology=roles.map(role=>({role,communicatesWith:[...agents.get(role).communicatesWith].sort(),
    observesAll:agents.get(role).observes.includes('all')}));
  const snapshot={kind:'conscios-amee-observation',version:1,topologyCommit:sourceCommit,
    sourceCommit:null,evidenceMode:'none',status:'no-run-imported',roles:topology.map(r=>({...r,
      assignment:'unassigned',expert:null,context:null,jobId:null,candidate:null})),
    routes:[],budget:null,estimatedTotals:null,blockerCount:0};
  if(!Array.isArray(candidates)||candidates.length>roles.length)fail('Invalid candidate collection');
  if(jobSet===null){if(candidates.length)fail('Candidate requires job set');return snapshot}
  if(!object(jobSet)||jobSet.kind!=='amee-worker-job-set'||jobSet.version!=='0.4.0'||
     !commit(jobSet.sourceCommit)||!['fixture-simulation','signature-and-artifact-checked'].includes(jobSet.evidenceMode)||
     !Array.isArray(jobSet.jobs)||jobSet.jobs.length>roles.length||!object(jobSet.selection)||
     !object(jobSet.selection.plan)||!object(jobSet.selection.plan.activation))fail('Invalid worker job set');
  // The topology must match the observed commit. Do not reinterpret old runs
  // under today's policy; use a trusted checkout of the original commit.
  if(jobSet.sourceCommit!==sourceCommit)fail('Observation commit does not match current checkout');
  if(Object.keys(expectedPolicy).some(f=>jobSet.policyHashes?.[f]!==expectedPolicy[f]))fail('Observation policy mismatch');
  const selection=jobSet.selection,plan=selection.plan;
  const active=plan.activation.implementationRoles,coord=plan.activation.coordinationRoles;
  if(!Array.isArray(active)||!Array.isArray(coord)||new Set([...active,...coord]).size!==active.length+coord.length||
     [...active,...coord].some(r=>!agents.has(r))||!Array.isArray(plan.handoffRoutes)||
     !Array.isArray(plan.activation.assignments)||!Array.isArray(plan.blockers)||!Array.isArray(selection.blockers)||!Array.isArray(selection.selected)||
     !['planned','blocked'].includes(plan.status)||!['selected','blocked'].includes(selection.selectionStatus))fail('Invalid selection metadata');
  const budgetKeys=['memoryMiB','tokens','milliseconds'];
  const budget=(b)=>{if(!object(b)||!budgetKeys.every(k=>integer(b[k],0,1000000000)))fail('Invalid budget');return Object.fromEntries(budgetKeys.map(k=>[k,b[k]]))};
  snapshot.sourceCommit=jobSet.sourceCommit;
  snapshot.evidenceMode=jobSet.evidenceMode;
  snapshot.budget=budget(selection.budget);
  snapshot.blockerCount=plan.blockers.length+selection.blockers.length;
  snapshot.status=plan.status==='planned'&&selection.selectionStatus==='selected'?'jobs-prepared':'blocked';
  if(snapshot.status==='blocked'&&(jobSet.jobs.length||selection.selected.length||candidates.length))fail('Blocked plan contains jobs or results');
  if(snapshot.status==='jobs-prepared'){
    snapshot.estimatedTotals=budget(selection.estimatedTotals);
    if(budgetKeys.some(k=>snapshot.estimatedTotals[k]>snapshot.budget[k]))fail('Totals exceed budget');
    if(jobSet.jobs.length!==active.length||selection.selected.length!==active.length)fail('Incomplete selected team');
  }
  snapshot.routes=plan.handoffRoutes.map(r=>{
    if(!object(r)||!active.includes(r.role)||!Array.isArray(r.route)||r.route.length<2||r.route.length>roles.length||
      r.route[0]!==plan.originRole||r.route.at(-1)!==r.role||new Set(r.route).size!==r.route.length||
      r.route.some((v,i)=>!agents.has(v)||(i>0&&!agents.get(r.route[i-1]).communicatesWith.includes(v))))fail('Invalid declared route');
    return {role:r.role,route:[...r.route]};
  });
  const seen=new Set(),candidateById=new Map();
  for(const c of candidates){
    if(!object(c)||!/^JOB-[a-f0-9]{64}$/.test(c.jobId)||candidateById.has(c.jobId)||
       c.status!=='candidate-only'||c.acceptance!=='not-run'||c.mergeAuthorized!==false||!Array.isArray(c.changes))fail('Invalid candidate record');
    candidateById.set(c.jobId,c);
  }
  for(const r of snapshot.roles)r.assignment=active.includes(r.role)?'implementation':coord.includes(r.role)?'coordination':'unassigned';
  for(const job of jobSet.jobs){
    verifyScopedJob(job);
    if(job.sourceCommit!==sourceCommit||!active.includes(job.role)||seen.has(job.role)||
       (job.mode==='fixture-simulation')!==(snapshot.evidenceMode==='fixture-simulation'))fail('Job role or provenance mismatch');
    const assignment=plan.activation.assignments.find(a=>a.role===job.role);
    if(!assignment||!Array.isArray(assignment.paths)||JSON.stringify([...assignment.paths].sort())!==JSON.stringify(job.assignedPaths.map(a=>a.path).sort()))fail('Assigned path mismatch');
    seen.add(job.role);
    const selected=selection.selected.find(x=>x.role===job.role);
    if(!selected||!['profileId','providerId','modelId','modelRevision','configurationRevision'].every(k=>selected[k]===job.expert[k])||
       !integer(selected.score,0,1000000)||!Array.isArray(selected.evidence)||selected.evidence.length>32)fail('Selected expert mismatch');
    const r=snapshot.roles.find(x=>x.role===job.role);
    // Model identifiers may be human-assigned; omit all free-form model
    // labels, skills, summary strings and paths from the display projection.
    r.expert={configurationFingerprint:sha256(JSON.stringify(job.expert)),score: selected.score,
      evidenceCount:selected.evidence.length};
    r.context={files:job.files.length,bytes:job.files.reduce((s,f)=>s+Buffer.byteLength(f.text),0),assignedPaths:job.assignedPaths.length,
      estimate:budget(job.limits)};
    r.jobId=job.jobId;
    const c=candidateById.get(job.jobId);
    if(c){
      const raw={version:1,jobId:c.jobId,role:c.role,sourceCommit:c.sourceCommit,summary:c.summary,
        changes:c.changes.map(x=>({path:x.path,baseSha256:x.baseSha256,text:x.text}))};
      const validated=validateWorkerResult(job,raw);
      if(validated.changes.some((v,i)=>v.proposedSha256!==c.changes[i].proposedSha256))fail('Candidate digest mismatch');
      r.candidate={state:'candidate-imported',changes:validated.changes.length,acceptance:'not-run'};
      // Telemetry and worker-reported runtime are deliberately not promoted to
      // measured outcomes: imported candidate files are not signed receipts.
      candidateById.delete(job.jobId);
    }
  }
  if(candidateById.size)fail('Unmatched candidate record');
  if(snapshot.estimatedTotals&&budgetKeys.some(k=>snapshot.roles.reduce((sum,r)=>sum+(r.context?.estimate[k]??0),0)!==snapshot.estimatedTotals[k]))fail('Estimated total mismatch');
  return snapshot;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [jobFile,...candidateFiles]=process.argv.slice(2);
  const snapshot=buildAmeeStudio({jobSet:jobFile?read(jobFile):null,candidates:candidateFiles.map(read)});
  process.stdout.write(JSON.stringify(snapshot,null,2)+'\n');
}
