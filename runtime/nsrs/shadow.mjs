import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {validate,reference,smtlib,minizinc,falsify,advise} from './model.mjs';
import {expertProblem} from '../../cognition/executive/nsrs-experts.mjs';
import {diagnose} from '../../cognition/metacognition/nsrs-diagnostics.mjs';
import {compareFutures} from '../../cognition/counterfactual/nsrs-futures.mjs';
import {assessWorldClaims} from '../../cognition/world-model/nsrs-claims.mjs';
import {assessSelfCapabilities} from '../../cognition/self-model/nsrs-capabilities.mjs';

const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const digest=p=>createHash('sha256').update(JSON.stringify(canonical(validate(p)))).digest('hex');
const requestDigest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const envelope=(p,r,request=p)=>({version:1,mode:'shadow',executionAuthority:false,problemSha256:digest(p),requestSha256:requestDigest(request),result:r});
const modes=['reference','smtlib','minizinc','check','falsify','diagnose','futures','experts','amee','landscape','world','self','cycle'];

// Bridge existing AMEE eligible candidates, never bypass a blocked selection.
// Conservative resource rounding and score quantization make this a different,
// explicitly labeled experimental objective; no evidence is admitted here.
function fromAmee(report,units,independentPairs){
  const ks=['memoryMiB','tokens','milliseconds'];
  if(report?.kind!=='amee-expert-selection'||report.authority!=='proposal-only'||report.selectionStatus!=='selected'||report.plan?.status!=='planned'||!Array.isArray(report.roles)||!Array.isArray(report.plan.activation?.implementationRoles)||!units||ks.some(k=>!Number.isSafeInteger(units[k])||units[k]<1))throw Error('invalid or blocked AMEE report');
  const roles=report.plan.activation.implementationRoles;
  if(roles.length<1||roles.length>14||report.roles.length>14||report.roles.some(r=>!Array.isArray(r?.eligible)||r.eligible.length>64)||report.roles.reduce((n,r)=>n+r.eligible.length,0)>64)throw Error('AMEE bridge limits exceeded');
  if(report.roles.length!==roles.length||new Set(report.roles.map(r=>r.role)).size!==roles.length||report.roles.some(r=>!roles.includes(r.role)||!Array.isArray(r.eligible)))throw Error('incomplete AMEE roles');
  const integer=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000000;
  if(!report.budget||ks.some(k=>!integer(report.budget[k])))throw Error('invalid AMEE budget');
  const options=report.roles.flatMap(r=>r.eligible.map(c=>{
    if(c.role!==r.role||c.execution!=='local'||!Number.isSafeInteger(c.score)||c.score<0||c.score>1000000||ks.some(k=>!integer(c.estimate?.[k]))||[c.providerId,c.modelId].some(s=>typeof s!=='string'||!s.length))throw Error('invalid AMEE option');
    return {id:c.profileId,role:r.role,identity:JSON.stringify([c.providerId,c.modelId]),score:Math.floor(c.score/1000),...Object.fromEntries(ks.map(k=>[k,Math.ceil(c.estimate[k]/units[k])]))};
  }));
  const budget=Object.fromEntries(ks.map(k=>[k,Math.floor(report.budget[k]/units[k])]));
  return {...expertProblem({roles,options,budget,independentPairs}),resourceUnits:units,scoreScale:1000,independenceIdentity:'provider/model proxy, not verified reviewer independence',evidenceMode:report.evidenceMode??null};
}

// Existing landscape gate reports are candidate evidence, not permissions.
function landscapeModel(candidates,weights){
  const metrics=['dependencyCycles','crossRepositoryEdges','lowConfidenceEdges','orphanNodes','maxDegree'];
  if(!Array.isArray(candidates)||candidates.length<1||candidates.length>64||!weights||Object.keys(weights).some(k=>!metrics.includes(k))||Object.values(weights).some(w=>!Number.isSafeInteger(w)||w<0||w>10)||!Object.values(weights).some(w=>w>0))throw Error('invalid landscape weights');
  const policyKeys={dependencyCycles:'maxDependencyCycleIncrease',crossRepositoryEdges:'maxCrossRepositoryEdgeIncrease',lowConfidenceEdges:'maxLowConfidenceEdgeIncrease',orphanNodes:'maxOrphanIncrease',maxDegree:'maxDegreeIncrease'};
  const seen=new Set();let policyDigest=null,baselineDigest=null;
  const rows=candidates.map((c,i)=>{
    if(!c||typeof c.id!=='string'||!c.id.length||c.id.length>128||seen.has(c.id)||c.report?.kind!=='conscios-development-landscape-quality-comparison'||typeof c.report.pass!=='boolean'||!c.report.base?.sourceHash||!c.report.candidate?.sourceHash||!Array.isArray(c.report.checks)||!c.report.checks.length||c.report.pass!==c.report.checks.every(x=>x.pass===true)||metrics.some(k=>!Number.isSafeInteger(c.report.delta?.[k])||Math.abs(c.report.delta[k])>1000))throw Error('invalid landscape gate artifact');
    const g=c.report;
    if(!g.policy||typeof g.policy!=='object'||Array.isArray(g.policy)||Object.keys(g.policy).some(k=>!Object.values(policyKeys).includes(k))||Object.values(g.policy).some(v=>!Number.isSafeInteger(v)))throw Error('unsupported landscape policy');
    const expected=metrics.filter(k=>Object.hasOwn(g.policy,policyKeys[k])).map(k=>({metric:k,delta:g.delta[k],maxIncrease:g.policy[policyKeys[k]],pass:g.delta[k]<=g.policy[policyKeys[k]]}));
    if(!expected.length||g.checks.length!==expected.length||g.pass!==expected.every(x=>x.pass)||expected.some(e=>g.checks.filter(x=>x.metric===e.metric&&x.delta===e.delta&&x.maxIncrease===e.maxIncrease&&x.pass===e.pass).length!==1))throw Error('inconsistent landscape gate checks');
    if(metrics.some(k=>!Number.isSafeInteger(g.base.metrics?.[k])||g.base.metrics[k]<0||!Number.isSafeInteger(g.candidate.metrics?.[k])||g.candidate.metrics[k]<0||g.candidate.metrics[k]-g.base.metrics[k]!==g.delta[k]))throw Error('inconsistent landscape metrics');
    const pd=requestDigest(g.policy),bd=requestDigest(g.base);
    if((policyDigest!==null&&policyDigest!==pd)||(baselineDigest!==null&&baselineDigest!==bd))throw Error('incomparable landscape policy or baseline');
    policyDigest=pd;baselineDigest=bd;
    seen.add(c.id);
    const score=metrics.reduce((n,k)=>n+(weights[k]??0)*c.report.delta[k],0);
    if(Math.abs(score)>1000)throw Error('landscape score exceeds model bounds');
    return {id:c.id,name:'f'+i,score,pass:c.report.pass,baseHash:c.report.base.sourceHash,candidateHash:c.report.candidate.sourceHash};
  });
  if(new Set(rows.map(r=>r.baseHash)).size!==1)throw Error('incomparable landscape baselines');
  const p={version:1,variables:rows.map(r=>({name:r.name,min:0,max:r.pass?1:0})),constraints:[{id:'choose',terms:Object.fromEntries(rows.map(r=>[r.name,1])),op:'=',rhs:1}],objective:{sense:'min',terms:Object.fromEntries(rows.map(r=>[r.name,r.score]))}};
  return {problem:p,candidates:rows,mode:'shadow',executionAuthority:false,artifactTrust:'caller-supplied; independently authenticate gate reports'};
}

export function shadow(mode,input){
  if(!modes.includes(mode))throw Error('unknown mode');
  if(mode==='experts'||mode==='amee'||mode==='landscape'){
    const m=mode==='experts'?expertProblem(input):mode==='amee'?fromAmee(input.report,input.units,input.independentPairs):landscapeModel(input.candidates,input.weights);
    return m.problem?{...m,analysis:envelope(m.problem,reference(m.problem),input)}:m;
  }
  const p=mode==='reference'||mode==='smtlib'||mode==='minizinc'?input:input.problem;
  if(mode==='reference')return envelope(p,reference(p));
  if(mode==='world'||mode==='self'){
    const assess=mode==='world'?assessWorldClaims:assessSelfCapabilities;
    return envelope(p,assess({problem:p,claims:input.claims},{solve:reference,searchCounterexample:falsify}),input);
  }
  if(mode==='cycle'){
    // Optional shadow observer only: separate data inputs, no shared mutable cognitive state.
    if(!input.world||!input.self||!input.planning)throw Error('separate world, self and planning models required');
    const world=shadow('world',input.world),self=shadow('self',input.self);
    const futures=shadow('futures',input.planning);
    const contradictions={world:shadow('diagnose',{problem:input.world.problem}),self:shadow('diagnose',{problem:input.self.problem}),planning:shadow('diagnose',{problem:input.planning.problem})};
    return {version:1,mode:'shadow',executionAuthority:false,requestSha256:requestDigest(input),world,self,futures,contradictions,guardianDisposition:'not-evaluated',selectedAction:null,liveStateChanged:false};
  }
  if(mode==='smtlib'||mode==='minizinc')return mode==='smtlib'?smtlib(p):minizinc(p);
  if(mode==='check'){
    if(input.result?.problemSha256!==digest(p))throw Error('result/problem digest mismatch');
    return envelope(p,advise(p,input.result),input);
  }
  if(mode==='falsify')return envelope(p,falsify(p,input.property),input);
  if(mode==='diagnose')return envelope(p,diagnose(p,reference),input);
  return envelope(p,compareFutures(p,input.alternatives,reference),input);
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  try {
    if(process.argv.length!==3)throw Error('usage: node runtime/nsrs/shadow.mjs MODE < input.json');
    const chunks=[];let size=0;
    for await(const chunk of process.stdin){size+=chunk.length;if(size>262144)throw Error('input cap');chunks.push(chunk);}
    const output=shadow(process.argv[2],JSON.parse(Buffer.concat(chunks).toString('utf8')));
    process.stdout.write(typeof output==='string'?output:JSON.stringify(output,null,2)+'\n');
  } catch(e){process.stderr.write('NSRS rejected request: '+String(e.message).slice(0,200)+'\n');process.exitCode=2;}
}
