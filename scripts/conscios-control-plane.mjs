import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {prepareAmeeContexts} from './amee-context.mjs';

// AMEE v0.2-v0.7 trust contracts use SHA-1; reject other formats explicitly.
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=(x,max=512)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const int=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const noAuthority=()=>({execute:false,dispatch:false,write:false,merge:false,expandContext:false,benchmarkAdmission:false});
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const git=(root,args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:4*1024*1024,timeout:15000}).trim();
const tools=Object.freeze(['status','plan','compare']);
export function status(root=process.cwd()){
  if(fs.realpathSync(git(root,['rev-parse','--show-toplevel']))!==fs.realpathSync(root))throw Error('Use the trusted checkout root');
  return {version:'0.11.0',kind:'conscios-control-status',sourceCommit:git(root,['rev-parse','HEAD^{commit}']),branch:git(root,['branch','--show-current'])||null,dirty:Boolean(git(root,['status','--porcelain=v1','--untracked-files=normal'])),operations:[...tools],authority:'proposal-only',permissions:noAuthority(),humanMergeRequired:true};
}
export function plan(input,{root=process.cwd()}={}){
  if(!exact(input,['sourceCommit','request'])||!sha(input.sourceCommit))throw Error('Exact sourceCommit required');
  const request=input.request;
  if(!exact(request,['task','originRole','paths','skills','maxExperts','integrationOwners'])||!text(request.task,2048)||!text(request.originRole,64)||!Array.isArray(request.paths)||!request.paths.length||request.paths.length>64||!request.paths.every(p=>text(p,512)))throw Error('Bounded AMEE request required');
  if(request.skills!==undefined&&(!Array.isArray(request.skills)||request.skills.length>32||!request.skills.every(s=>text(s,128))))throw Error('Invalid skills');
  if(request.integrationOwners!==undefined&&(!exact(request.integrationOwners,request.paths)||!Object.values(request.integrationOwners).every(x=>text(x,64))))throw Error('Invalid integration owners');
  const before=status(root);
  if(before.sourceCommit!==input.sourceCommit)throw Error('Source commit mismatch');
  if(before.dirty)throw Error('Clean trusted checkout required for planning');
  // The existing context builder verifies policy and scoped source bytes against HEAD.
  const bundle=prepareAmeeContexts(request,{root});
  const after=status(root);
  if(bundle.sourceCommit!==input.sourceCommit||after.sourceCommit!==input.sourceCommit)throw Error('Source commit changed');
  if(after.dirty)throw Error('Checkout became dirty during planning');
  return {version:'0.11.0',kind:'conscios-control-plan',authority:'proposal-only',sourceCommit:bundle.sourceCommit,policyHashes:bundle.policyHashes,plan:bundle.plan,contexts:bundle.contexts.map(x=>({role:x.role,assignedPaths:x.assignedPaths,contextId:x.manifest.id,fileCount:x.manifest.files.length})),permissions:noAuthority(),humanMergeRequired:true,independentReviewRequired:true};
}
const conditions=['A','B','C','D','E'];
// Descriptive paired comparison. The caller must retain the preregistration and
// independent evidence outside the checkout. This module authenticates neither.
export function compare(input){
  if(!exact(input,['suite','observations'])||!exact(input.suite,['id','sourceCommit','taskIds','conditions','protocolSha256'])||!text(input.suite.id,128)||!sha(input.suite.sourceCommit)||!digest(input.suite.protocolSha256))throw Error('Invalid preregistration reference');
  const {taskIds,conditions:arms}=input.suite;
  if(!Array.isArray(taskIds)||taskIds.length<1||taskIds.length>128||!taskIds.every(t=>text(t,128))||new Set(taskIds).size!==taskIds.length||!Array.isArray(arms)||arms.length<2||arms.length>5||new Set(arms).size!==arms.length||!arms.every(c=>conditions.includes(c))||!arms.includes('A'))throw Error('Invalid paired design');
  if(!Array.isArray(input.observations)||input.observations.length!==taskIds.length*arms.length)throw Error('Complete paired observations required');
  const rows=new Map();
  for(const r of input.observations){
    if(!exact(r,['taskId','condition','outcome','securityRegression','elapsedMs','tokens','humanInterventions','artifactSha256','kind'])||!taskIds.includes(r.taskId)||!arms.includes(r.condition)||!['pass','fail','blocked'].includes(r.outcome)||typeof r.securityRegression!=='boolean'||!['fixture','reported'].includes(r.kind)||!digest(r.artifactSha256))throw Error('Invalid observation');
    for(const k of ['elapsedMs','tokens','humanInterventions'])if(r[k]!==null&&!int(r[k]))throw Error('Invalid or missing metric: '+k);
    const key=JSON.stringify([r.taskId,r.condition]);
    if(rows.has(key))throw Error('Duplicate observation');
    rows.set(key,r);
  }
  if(new Set(input.observations.map(r=>r.kind)).size!==1)throw Error('Do not mix fixtures and reported observations');
  const paired=arms.filter(c=>c!=='A').map(condition=>{
    const pairs=taskIds.map(id=>[rows.get(JSON.stringify([id,'A'])),rows.get(JSON.stringify([id,condition]))]);
    if(pairs.some(p=>!p[0]||!p[1]))throw Error('Missing pair');
    const pass=x=>x.outcome==='pass'&&!x.securityRegression;
    const completed=pairs.filter(p=>p.every(r=>r.outcome!=='blocked'));
    const stats={condition,pairs:pairs.length,completedPairs:completed.length,baselinePassed:completed.filter(p=>pass(p[0])).length,candidatePassed:completed.filter(p=>pass(p[1])).length,improvements:completed.filter(p=>!pass(p[0])&&pass(p[1])).length,regressions:completed.filter(p=>pass(p[0])&&!pass(p[1])).length,candidateSecurityRegressions:pairs.filter(p=>p[1].securityRegression).length,baselineSecurityRegressions:pairs.filter(p=>p[0].securityRegression).length,blockedPairs:pairs.length-completed.length};
    for(const k of ['elapsedMs','tokens','humanInterventions']){
      const measured=completed.filter(p=>p.every(r=>r[k]!==null));
      stats[k]={pairedCount:measured.length,meanDelta:measured.length?measured.reduce((n,p)=>n+p[1][k]-p[0][k],0)/measured.length:null};
    }
    return stats;
  });
  return {version:'0.11.0',kind:'conscios-control-comparison',suiteId:input.suite.id,sourceCommit:input.suite.sourceCommit,inputSha256:hash(input),evidenceKind:input.observations[0].kind,independentVerification:false,evidenceAdmission:'not-supported',comparisons:paired,permissions:noAuthority(),humanMergeRequired:true};
}
export function invoke(operation,input,{root=process.cwd()}={}){
  if(operation==='status'){if(!exact(input,[]))throw Error('Status accepts an empty object');return status(root);}
  if(operation==='plan')return plan(input,{root});
  if(operation==='compare')return compare(input);
  throw Error('Unsupported control-plane operation');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [operation,file,...rest]=process.argv.slice(2);
  if(!tools.includes(operation)||rest.length||(!file&&operation!=='status'))throw Error('Usage: node scripts/conscios-control-plane.mjs status | plan REQUEST.json | compare OBSERVATIONS.json');
  let input={};
  if(file){const stat=fs.statSync(file);if(!stat.isFile()||stat.size>1024*1024)throw Error('Input must be a bounded local JSON file');input=JSON.parse(fs.readFileSync(file,'utf8'));}
  const result=invoke(operation,input);
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
  if(result.plan?.status==='blocked')process.exitCode=2;
}
