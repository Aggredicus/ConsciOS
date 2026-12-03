import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256} from './amee-worker-jobs.mjs';

const fail=m=>{throw new Error(m)};
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
export const conditions=['conventional','inverse-conway','amee'];
export const metrics={
  taskSolved:'higher',acceptanceTestsPassed:'higher',regressionFailures:'lower',architectureBoundaryViolations:'lower',
  undeclaredDependencyEdges:'lower',dependencyCycles:'lower',contextBytes:'lower',tokens:'lower',wallMilliseconds:'lower',
  filesChanged:'descriptive',handoffCount:'descriptive',mergeConflicts:'lower'
};
const metricKeys=Object.keys(metrics);
export function validateDesign(d){
  if(!exact(d,['version','experimentId','mode','seed','modelPoolSha256','hardwareSha256','frozenRegistrySha256','tokenBudget','wallBudgetMs','tasks'])||
     d.version!==1||!id(d.experimentId)||!['fixture','observational'].includes(d.mode)||!integer(d.seed,0,2147483647)||
     ![d.modelPoolSha256,d.hardwareSha256,d.frozenRegistrySha256].every(x=>hex(x,64))||
     !integer(d.tokenBudget,1,1000000000)||!integer(d.wallBudgetMs,1,1000000000)||
     !Array.isArray(d.tasks)||!integer(d.tasks.length,1,512))fail('Invalid frozen comparison design');
  const ids=new Set();
  for(const t of d.tasks){
    if(!exact(t,['taskId','sourceCommit','requirementSha256','acceptanceSha256','seeds'])||!id(t.taskId)||ids.has(t.taskId)||
      !hex(t.sourceCommit,40)||!hex(t.requirementSha256,64)||!hex(t.acceptanceSha256,64)||
      !Array.isArray(t.seeds)||!integer(t.seeds.length,1,32)||!t.seeds.every(s=>integer(s,0,2147483647))||
      new Set(t.seeds).size!==t.seeds.length)fail('Invalid or duplicate frozen task');
    ids.add(t.taskId);
  }
  if(d.tasks.reduce((n,t)=>n+t.seeds.length,0)>4096)fail('Too many matched blocks');
  return d;
}
export function designDigest(d){validateDesign(d);return sha256(JSON.stringify(d))}
const key=(taskId,seed,condition)=>JSON.stringify([taskId,seed,condition]);
export function makeSchedule(d){
  const digest=designDigest(d);
  const blocks=d.tasks.flatMap(t=>t.seeds.map(seed=>{
    // Deterministic pseudorandom order within each matched block.
    const order=[...conditions].sort((a,b)=>sha256(JSON.stringify([digest,t.taskId,seed,a])).localeCompare(sha256(JSON.stringify([digest,t.taskId,seed,b]))));
    return {taskId:t.taskId,seed,order};
  }));
  return {designSha256:digest,blocks};
}
export function compareRuns(d,runs){
  const schedule=makeSchedule(d),map=new Map();
  if(!Array.isArray(runs)||runs.length>schedule.blocks.length*3)fail('Invalid run collection');
  const expected=new Set(schedule.blocks.flatMap(b=>conditions.map(c=>key(b.taskId,b.seed,c))));
  const artifacts=new Set();
  for(const r of runs){
    if(!exact(r,['designSha256','taskId','seed','condition','status','artifactSha256','metrics'])||
       r.designSha256!==schedule.designSha256||!expected.has(key(r.taskId,r.seed,r.condition))||
       !['completed','blocked','timeout','infrastructure-failure'].includes(r.status)||!hex(r.artifactSha256,64)||
       !exact(r.metrics,metricKeys)||metricKeys.some(k=>r.metrics[k]!==null&&!integer(r.metrics[k],0,1000000000))||
       ![0,1,null].includes(r.metrics.taskSolved))fail('Invalid run record');
    const k=key(r.taskId,r.seed,r.condition);
    if(map.has(k)||artifacts.has(r.artifactSha256))fail('Duplicate run or reused evidence artifact');
    if(r.status==='completed'&&r.metrics.taskSolved===null||['blocked','timeout'].includes(r.status)&&r.metrics.taskSolved!==0||
       r.status==='infrastructure-failure'&&r.metrics.taskSolved!==null)fail('Inconsistent task outcome');
    map.set(k,r);artifacts.add(r.artifactSha256);
  }
  const contrasts=[['inverse-conway','conventional'],['amee','conventional'],['amee','inverse-conway']];
  const summaries=contrasts.map(([a,b])=>{
    const pairedMetrics={};
    for(const m of metricKeys){
      const deltas=[];
      for(const block of schedule.blocks){
        const x=map.get(key(block.taskId,block.seed,a)),y=map.get(key(block.taskId,block.seed,b));
        if(x&&y&&x.metrics[m]!==null&&y.metrics[m]!==null)deltas.push({taskId:block.taskId,seed:block.seed,delta:x.metrics[m]-y.metrics[m]});
      }
      // Average repeated seeds within each task before averaging tasks. No
      // independent-trial claim or inferential p-value for correlated seeds.
      const taskMeans=d.tasks.flatMap(t=>{
        const v=deltas.filter(x=>x.taskId===t.taskId).map(x=>x.delta);
        return v.length?[{taskId:t.taskId,mean:v.reduce((s,x)=>s+x,0)/v.length,pairedSeeds:v.length}]:[];
      });
      pairedMetrics[m]={direction:metrics[m],pairs:deltas.length,missingPairs:schedule.blocks.length-deltas.length,
        taskCount:taskMeans.length,meanTaskDelta:taskMeans.length?taskMeans.reduce((s,x)=>s+x.mean,0)/taskMeans.length:null,taskMeans,deltas};
    }
    return {contrast:a+' minus '+b,metrics:pairedMetrics};
  });
  return {kind:'amee-matched-comparison',mode:d.mode,designSha256:schedule.designSha256,expectedRuns:expected.size,
    recordedRuns:runs.length,missingRuns:[...expected].filter(k=>!map.has(k)).map(k=>JSON.parse(k)),
    conditions:conditions.map(condition=>({condition,statusCounts:Object.fromEntries(['completed','blocked','timeout','infrastructure-failure'].map(s=>[s,runs.filter(r=>r.condition===condition&&r.status===s).length]))})),
    contrasts:summaries,conclusion:'descriptive-only; imported evidence not independently authenticated',aggregateScore:null};
}
function read(f){const stat=fs.lstatSync(f);if(!stat.isFile()||stat.size>32*1024*1024)fail('Invalid comparison input');return JSON.parse(fs.readFileSync(f,'utf8'))}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [design,runs,...rest]=process.argv.slice(2);
  if(!design||rest.length)fail('Usage: node scripts/amee-comparison.mjs design.json [runs.json]');
  process.stdout.write(JSON.stringify(runs?compareRuns(read(design),read(runs)):makeSchedule(read(design)),null,2)+'\n');
}
