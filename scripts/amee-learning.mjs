import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {verifyScopedJob} from './amee-dispatch.mjs';
import {sha256,evidencePayload,admitReviewedRegistry} from './amee-worker-jobs.mjs';
import {validateExpertRegistry,wilsonLower} from './amee-experts.mjs';
import {prepareAcceptance} from './amee-acceptance.mjs';

const fail=m=>{throw new Error(m)};
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const MAX=16*1024*1024,MAX_RECORDS=4096;
const identity=['profileId','role','providerId','modelId','modelRevision','configurationRevision'];
function canonical(x,depth=0){
  if(depth>32)fail('Excessive JSON nesting');
  if(x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x))return JSON.stringify(x);
  if(Array.isArray(x))return '['+x.map(v=>canonical(v,depth+1)).join(',')+']';
  if(x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x)))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k],depth+1)).join(',')+'}';
  fail('Expected finite JSON data');
}
const encoded=(domain,x)=>Buffer.from(domain+'\0'+canonical(x));
const hash=x=>sha256(canonical(x));
const signed=(domain,x,key)=>crypto.sign(null,encoded(domain,x),crypto.createPrivateKey(key)).toString('base64');
function verifySignature(domain,x,attestation,trust){
  if(!exact(attestation,['reviewerId','signature'])||!id(attestation.reviewerId)||!trust||!Object.hasOwn(trust,attestation.reviewerId)||
    typeof attestation.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(attestation.signature))fail('Trusted reviewer signature required');
  const key=crypto.createPublicKey(trust[attestation.reviewerId]);
  if(key.asymmetricKeyType!=='ed25519'||!crypto.verify(null,encoded(domain,x),key,Buffer.from(attestation.signature,'base64')))fail('Reviewer signature mismatch');
}
export const profileFingerprint=profile=>hash(profile);
export function taskFingerprint(job,suite){
  const {jobId,...fixedSuite}=suite;
  return hash({role:job.role,task:job.task,assignedPaths:job.assignedPaths, suite:fixedSuite});
}
export const signTrial=(trial,reviewerId,key)=>({reviewerId,signature:signed('AMEE independent task trial v1',trial,key)});
export const signProtocol=(protocol,reviewerId,key)=>({reviewerId,signature:signed('AMEE held-out protocol v1',protocol,key)});
export function validateProtocol(protocol,attestation,trust){
  if(!exact(protocol,['version','suiteId','sourceCommit','skill','partition','taskIds','profileIds','taskFingerprints','profileFingerprints'])||protocol.version!==1||
    !id(protocol.suiteId)||!id(protocol.skill)||!/^[a-f0-9]{40}$/.test(protocol.sourceCommit)||protocol.partition!=='held-out-learning'||
    !Array.isArray(protocol.taskIds)||!integer(protocol.taskIds.length,5,512)||!protocol.taskIds.every(id)||new Set(protocol.taskIds).size!==protocol.taskIds.length||
    !Array.isArray(protocol.profileIds)||!integer(protocol.profileIds.length,1,128)||!protocol.profileIds.every(id)||new Set(protocol.profileIds).size!==protocol.profileIds.length)fail('Invalid held-out protocol');
  if(!exact(protocol.taskFingerprints,protocol.taskIds)||!Object.values(protocol.taskFingerprints).every(digest)||
    !exact(protocol.profileFingerprints,protocol.profileIds)||!Object.values(protocol.profileFingerprints).every(digest))fail('Frozen task and profile fingerprints required');
  if(protocol.taskIds.length*protocol.profileIds.length>MAX_RECORDS)fail('Protocol exceeds ledger trial limit');
  verifySignature('AMEE held-out protocol v1',protocol,attestation,trust);
  return hash(protocol);
}
// Verify the complete acceptance report, not a self-declared pass count.
export function trialFromAcceptance({protocol,taskId,job,candidate,suite,report,acceptanceOptions}){
  verifyScopedJob(job);
  const prepared=prepareAcceptance(job,candidate,suite,acceptanceOptions);
  if(!protocol.taskIds.includes(taskId)||!protocol.profileIds.includes(job.expert.profileId)||job.sourceCommit!==protocol.sourceCommit||
    suite.suiteId!==protocol.suiteId+':'+taskId||taskFingerprint(job,suite)!==protocol.taskFingerprints[taskId])fail('Task is outside frozen protocol');
  const mode=job.mode==='fixture-simulation'?'fixture':'reviewed';
  if(!exact(report,['kind','version','mode','jobId','role','sourceCommit','suiteId','suiteSha256','candidateSha256','reviewerId','imageId','results','counts','status','benchmarkAdmission','mergeAuthorized'])||
    report.kind!=='amee-acceptance-report'||report.version!==1||report.mode!==(mode==='fixture'?'fixture-simulation':'operator-approved-rootless-container')||
    report.jobId!==job.jobId||report.role!==job.role||report.sourceCommit!==job.sourceCommit||report.suiteId!==suite.suiteId||
    report.suiteSha256!==prepared.suiteSha256||report.candidateSha256!==prepared.candidateSha256||report.reviewerId!==prepared.reviewerId||
    report.imageId!==suite.imageId||report.benchmarkAdmission!==false||report.mergeAuthorized!==false||
    !Array.isArray(report.results)||report.results.length!==suite.cases.length)fail('Acceptance report binding mismatch');
  const outcomes=['passed','failed','inconclusive'];
  for(let i=0;i<report.results.length;i++){
    const r=report.results[i];
    if(!exact(r,['id','baseline','candidate'])||r.id!==suite.cases[i].id)fail('Acceptance case mismatch');
    for(const o of [r.baseline,r.candidate]){
      if(!exact(o,['status','reason','outputSha256'])||!outcomes.includes(o.status)||
        !(o.outputSha256===null||digest(o.outputSha256))||
        (o.status==='passed'&&(o.reason!=='match'||!digest(o.outputSha256)))||
        (o.status==='failed'&&!['mismatch','invalid-output'].includes(o.reason))||
        (o.status==='inconclusive'&&(!['runner-failure','not-run-after-runner-failure'].includes(o.reason)||o.outputSha256!==null)))fail('Invalid acceptance outcome');
    }
  }
  const counts={trials:report.results.length,baselinePassed:report.results.filter(r=>r.baseline.status==='passed').length,
    candidatePassed:report.results.filter(r=>r.candidate.status==='passed').length,
    regressions:report.results.filter(r=>r.baseline.status==='passed'&&r.candidate.status==='failed').length,
    improvements:report.results.filter(r=>r.baseline.status==='failed'&&r.candidate.status==='passed').length};
  const status=report.results.some(r=>r.baseline.status==='inconclusive'||r.candidate.status==='inconclusive')?'inconclusive':counts.candidatePassed===counts.trials?'passed':'failed';
  if(canonical(counts)!==canonical(report.counts)||report.status!==status)fail('Acceptance counts or status mismatch');
  // A task that already passed in the baseline is not evidence of a solved defect.
  const outcome=status==='inconclusive'?'inconclusive':counts.baselinePassed===counts.trials?'non-discriminating':status;
  return {version:1,protocolSha256:hash(protocol),taskId,taskFingerprint:taskFingerprint(job,suite),mode,sourceCommit:job.sourceCommit,
    expert:{...job.expert,role:job.role},skill:protocol.skill,suite:protocol.suiteId,jobId:job.jobId,
    acceptanceSha256:hash(report),candidateSha256:prepared.candidateSha256,suiteSha256:prepared.suiteSha256,outcome};
}
const trialKeys=['version','protocolSha256','taskId','taskFingerprint','mode','sourceCommit','expert','skill','suite','jobId','acceptanceSha256','candidateSha256','suiteSha256','outcome'];
function validateTrial(trial,protocol,mode){
  if(!exact(trial,trialKeys)||trial.version!==1||trial.protocolSha256!==hash(protocol)||!protocol.taskIds.includes(trial.taskId)||
    trial.taskFingerprint!==protocol.taskFingerprints[trial.taskId]||trial.mode!==mode||trial.sourceCommit!==protocol.sourceCommit||trial.skill!==protocol.skill||trial.suite!==protocol.suiteId||
    !exact(trial.expert,identity)||!protocol.profileIds.includes(trial.expert.profileId)||
    identity.some(k=>typeof trial.expert[k]!=='string'||!trial.expert[k].length||trial.expert[k].length>256)||
    !/^JOB-[a-f0-9]{64}$/.test(trial.jobId)||!['passed','failed','inconclusive','non-discriminating'].includes(trial.outcome)||
    ![trial.acceptanceSha256,trial.candidateSha256,trial.suiteSha256].every(digest))fail('Invalid or mismatched task trial');
}
export function verifyLedger(ledger,protocol,{mode,protocolAttestation,protocolTrust,trialTrust,expectedHead}={}){
  validateProtocol(protocol,protocolAttestation,protocolTrust);
  if(!['fixture','reviewed'].includes(mode)||!exact(ledger,['version','mode','protocolSha256','entries'])||ledger.version!==1||ledger.mode!==mode||
    ledger.protocolSha256!==hash(protocol)||!Array.isArray(ledger.entries)||ledger.entries.length>MAX_RECORDS)fail('Invalid ledger');
  const seen=new Set(),jobs=new Set();let head='0'.repeat(64);
  for(const [i,e] of ledger.entries.entries()){
    if(!exact(e,['sequence','previous','trial','attestation','entrySha256'])||e.sequence!==i+1||e.previous!==head)fail('Ledger chain discontinuity');
    validateTrial(e.trial,protocol,mode);verifySignature('AMEE independent task trial v1',e.trial,e.attestation,trialTrust);
    const cell=JSON.stringify([e.trial.expert.profileId,e.trial.taskId]);
    if(seen.has(cell)||jobs.has(e.trial.jobId))fail('Duplicate task trial or job');
    seen.add(cell);jobs.add(e.trial.jobId);
    const {entrySha256,...body}=e;
    if(entrySha256!==hash(body))fail('Ledger entry digest mismatch');
    head=entrySha256;
  }
  if(expectedHead!==undefined&&head!==expectedHead)fail('Ledger checkpoint mismatch');
  return {head,entries:ledger.entries.length};
}
export function appendTrial(ledger,protocol,trial,attestation,options){
  const state=verifyLedger(ledger,protocol,options);
  const body={sequence:state.entries+1,previous:state.head,trial,attestation};
  const next={...ledger,entries:[...ledger.entries,{...body,entrySha256:hash(body)}]};
  verifyLedger(next,protocol,{...options,expectedHead:undefined});
  return next;
}
export function emptyLedger(protocol,mode){return {version:1,mode,protocolSha256:hash(protocol),entries:[]}}

// Only complete frozen task sets can become an aggregate. Infrastructure
// failures and non-discriminating tasks block promotion instead of disappearing.
// Task-level pass counts are not inflated by the number of assertions.
export function aggregateLedger(ledger,protocol,profiles,options){
  const verified=verifyLedger(ledger,protocol,options);
  const cells=[];
  for(const profileId of protocol.profileIds){
    const p=profiles.find(p=>p.id===profileId);
    if(!p||!p.skills.includes(protocol.skill)||profileFingerprint(p)!==protocol.profileFingerprints[profileId])fail('Frozen expert missing or profile revision changed');
    const entries=ledger.entries.filter(e=>e.trial.expert.profileId===profileId);
    for(const e of entries)if(!identity.every(k=>e.trial.expert[k]===(k==='profileId'?p.id:p[k])))fail('Expert revision changed');
    const trials=entries.map(e=>e.trial);
    const missing=protocol.taskIds.filter(t=>!trials.some(e=>e.taskId===t));
    const excluded=trials.filter(t=>!['passed','failed'].includes(t.outcome));
    const complete=missing.length===0&&excluded.length===0;
    const passed=trials.filter(t=>t.outcome==='passed').length;
    const cell={profileId,scheduled:protocol.taskIds.length,observed:trials.length,passed,missing,excluded:excluded.map(t=>({taskId:t.taskId,outcome:t.outcome})),complete,lowerBound:complete?wilsonLower(passed,trials.length):null};
    if(complete){
      const expert=Object.fromEntries(identity.map(k=>[k,k==='profileId'?p.id:p[k]]));
      const artifact={version:1,...expert,skill:protocol.skill,suite:protocol.suiteId,sourceCommit:protocol.sourceCommit,
        trials:trials.map(t=>({id:t.taskId,passed:t.outcome==='passed'})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)};
      const bytes=JSON.stringify(artifact);
      cell.artifact=artifact;cell.evidence={id:'E-'+hash({protocol:hash(protocol),profileId}).slice(0,48),...expert,
        skill:protocol.skill,suite:protocol.suiteId,sourceCommit:protocol.sourceCommit,artifactSha256:sha256(bytes),
        trials:trials.length,passed,kind:ledger.mode==='fixture'?'fixture':'reviewed'};
    }
    cells.push(cell);
  }
  return {mode:ledger.mode,protocolSha256:hash(protocol),ledgerHead:verified.head,cells,admissionAuthorized:false};
}
// Separate human reviewer signs the resulting aggregate; no auto-admission.
export function writeReviewedAggregate(ledger,protocol,{directory,reviewerId,privateKey,profiles,agents,trustAnchors,ledgerOptions}){
  if(ledgerOptions?.mode!=='reviewed'||!digest(ledgerOptions.expectedHead))fail('Reviewed ledger checkpoint required');
  const aggregate=aggregateLedger(ledger,protocol,profiles,ledgerOptions);
  if(aggregate.mode!=='reviewed'||!digest(aggregate.ledgerHead)||!id(reviewerId)||!Object.hasOwn(trustAnchors,reviewerId)||
    aggregate.cells.some(c=>!c.complete))fail('Complete reviewed aggregate required');
  const registry={version:1,profiles,evidence:aggregate.cells.map(c=>c.evidence)};
  if(registry.evidence.some(e=>e.kind!=='reviewed'))fail('Fixture evidence cannot be promoted');
  validateExpertRegistry(registry,agents);
  if(fs.existsSync(directory))fail('Fresh evidence directory required');
  fs.mkdirSync(directory,{mode:0o700});
  const attestations=[];
  for(const c of aggregate.cells){
    const artifactPath=c.evidence.id+'.json';
    fs.writeFileSync(path.join(directory,artifactPath),JSON.stringify(c.artifact),{flag:'wx',mode:0o600});
    attestations.push({evidenceId:c.evidence.id,reviewerId,signature:crypto.sign(null,evidencePayload(c.evidence),crypto.createPrivateKey(privateKey)).toString('base64'),artifactPath});
  }
  admitReviewedRegistry(registry,{agents,trustAnchors,attestations,artifactRoot:directory});
  return {registry,attestations,artifactRoot:path.resolve(directory)};
}
function read(file){const stat=fs.lstatSync(file);if(!stat.isFile()||stat.size>MAX)fail('Invalid ledger input file');return JSON.parse(fs.readFileSync(file,'utf8'))}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [ledger,protocol,profiles,config,...rest]=process.argv.slice(2);
  if(!ledger||!protocol||!profiles||!config||rest.length)fail('Usage: node scripts/amee-learning.mjs ledger.json protocol.json profiles.json trust.json');
  const report=aggregateLedger(read(ledger),read(protocol),read(profiles),read(config));
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
}
