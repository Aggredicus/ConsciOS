import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {BASELINE,assessBaseline,parseOsRelease} from '../../../scripts/verify-browser-dependency-baseline.mjs';
import {governanceBrief,assessCheckpoint} from '../../../scripts/active-governance-context.mjs';
import {prepareAmeeContexts,materializeAmeeContexts} from '../../../scripts/amee-context.mjs';
import {buildAgentContext,materializeAgentContext} from '../../../scripts/build-agent-context.mjs';

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'amee-context-test-'));
const root=path.join(temp,'repo');
const put=(file,text)=>{const p=path.join(root,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,text)};
const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
try{
  assert.equal(assessBaseline(BASELINE).passed,true);
  for(const key of Object.keys(BASELINE))assert.equal(assessBaseline({...BASELINE,[key]:null}).passed,false);
  assert.equal(assessBaseline({...BASELINE,playwright:'1.55.0',osVersion:'24.04'}).passed,false);
  assert.deepEqual(parseOsRelease('ID=ubuntu\nVERSION_ID="26.04"\n'),{osId:'ubuntu',osVersion:'26.04'});
  assert.throws(()=>parseOsRelease('ID=ubuntu\nID=debian'),/Duplicate/);
  fs.mkdirSync(root);
  // Real policy + minimal tracked source. No test edits to the actual checkout.
  for(const file of ['agents/OWNERSHIP.yaml','governance/path-policy.json','CONSCIOS_CHARTER.md','WELFARE_PROTOCOL.md','SCIENTIFIC_METHOD.md','agents/self-model.agent.yaml','agents/metacognition.agent.yaml','agents/executive.agent.yaml'])
    put(file,fs.readFileSync(file));
  put('interfaces/contract.md','public interface');
  put('cognition/self-model/v0.mjs','self source');
  put('cognition/metacognition/v0.mjs','meta source');
  put('cognition/executive/v0.mjs','exec source');
  put('runtime/private.mjs','unrelated source');
  put('scripts/demo.mjs','integration source');
  git('init','-q');git('add','.');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
  const request={task:'Calibrate predictions',originRole:'SelfModel',paths:['cognition/self-model/v0.mjs','cognition/metacognition/v0.mjs']};
  const bundle=prepareAmeeContexts(request,{root});
  assert.equal(bundle.sourceCommit,git('rev-parse','HEAD'));
  assert.equal(bundle.contexts.length,2);
  assert.equal(bundle.policyHashes['agents/OWNERSHIP.yaml'].length,64);
  assert.deepEqual(bundle,prepareAmeeContexts({...request,paths:[...request.paths].reverse()},{root}));
  for(const item of bundle.contexts){
    const brief=item.governance;
    assert.equal(brief.contextId,item.manifest.id);assert.equal(brief.sourceCommit,bundle.sourceCommit);
    assert.ok(brief.rules.some(r=>r.id==='DEPENDENCIES'&&r.text.includes('newest supported LTS')&&r.text.includes('Expedite security fixes')));
    assert.ok(brief.rules.some(r=>r.id==='SECURITY'));assert.ok(brief.rules.some(r=>r.id==='WELFARE'));
    assert.deepEqual(brief.paths,item.assignedPaths);
    const receipt={briefSha256:brief.briefSha256,results:brief.rules.map(r=>({id:r.id,status:'pass',evidence:'synthetic test only'}))};
    assert.equal(assessCheckpoint(brief,receipt).status,'reported-pass-unverified');
    assert.equal(assessCheckpoint(brief,receipt).mergeAuthorized,false);
    assert.equal(assessCheckpoint(brief,{...receipt,results:receipt.results.map(r=>({...r,status:'not-run'}))}).status,'blocked');
    const refreshed=governanceBrief({...brief,stage:'before-edit'});
    assert.notEqual(refreshed.briefSha256,brief.briefSha256);
    assert.throws(()=>assessCheckpoint(refreshed,receipt),/stale/);
    assert.throws(()=>assessCheckpoint(brief,{...receipt,results:receipt.results.slice(1)}),/Missing/);
    assert.throws(()=>assessCheckpoint({...brief,rules:[]},{...receipt,results:[]}),/digest/);
    const paths=item.manifest.files.map(f=>f.path);
    assert.ok(paths.includes('CONSCIOS_CHARTER.md'));
    assert.ok(paths.includes('interfaces/contract.md'));
    assert.ok(!paths.includes('runtime/private.mjs'));
    assert.ok(!(paths.includes('cognition/self-model/v0.mjs')&&paths.includes('cognition/metacognition/v0.mjs')));
  }
  const target=path.join(temp,'scoped');
  materializeAmeeContexts(request,{root,destination:target});
  assert.ok(fs.existsSync(path.join(target,'SelfModel','AMEE_ASSIGNMENT.json')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target,'SelfModel','AMEE_ASSIGNMENT.json'),'utf8')).governance,bundle.contexts.find(x=>x.role==='SelfModel').governance);
  assert.ok(!fs.existsSync(path.join(target,'SelfModel','cognition/metacognition')));
  assert.ok(!fs.existsSync(path.join(target,'Metacognition','cognition/self-model')));
  assert.throws(()=>materializeAmeeContexts(request,{root,destination:target}),/EEXIST/);
  assert.throws(()=>materializeAmeeContexts(request,{root,destination:path.join(root,'leak')}),/outside/);
  const blocked=materializeAmeeContexts({...request,maxExperts:1},{root,destination:path.join(temp,'blocked')});
  assert.equal(blocked.plan.status,'blocked');
  assert.equal(blocked.contexts.length,0);
  assert.ok(!fs.existsSync(path.join(temp,'blocked')));
  assert.throws(()=>prepareAmeeContexts({...request,incoming:['runtime/private.mjs']},{root}),/Unapproved/);
  assert.throws(()=>prepareAmeeContexts({...request,expansions:[]},{root}),/Unapproved/);
  const integration=prepareAmeeContexts({task:'Change integration',originRole:'Executive',paths:['scripts/demo.mjs','scripts/new.mjs']},{root});
  assert.ok(integration.contexts[0].manifest.files.some(f=>f.path==='scripts/demo.mjs'&&f.source==='expansion'));
  assert.ok(!integration.contexts[0].manifest.files.some(f=>f.path==='scripts/new.mjs'));
  const base={root,role:'SelfModel',task:'test'};
  assert.throws(()=>buildAgentContext({...base,incoming:['../outside']}));
  assert.throws(()=>buildAgentContext({...base,incoming:['runtime'] }),/single file/);
  assert.throws(()=>buildAgentContext({...base,expansions:[{artifact:'cognition/metacognition',reason:'overbroad'}]}),/single file/);
  assert.throws(()=>buildAgentContext({...base,incoming:['.git/config']}),/Invalid/);
  const manifest=buildAgentContext(base);
  const stale=path.join(temp,'stale');fs.mkdirSync(stale);fs.writeFileSync(path.join(stale,'hidden'),'old');
  assert.throws(()=>materializeAgentContext(manifest,{root,destination:stale}),/fresh or empty/);
  put('cognition/self-model/v0.mjs','changed after planning');
  assert.throws(()=>materializeAgentContext(manifest,{root,destination:path.join(temp,'mismatch')}),/digest mismatch/);
  assert.ok(!fs.existsSync(path.join(temp,'mismatch')));
  assert.throws(()=>prepareAmeeContexts(request,{root}),/differs/);
  git('checkout','--','cognition/self-model/v0.mjs');
  put('cognition/self-model/untracked.mjs','untracked');
  assert.throws(()=>prepareAmeeContexts(request,{root}),/tracked regular file/);
  fs.unlinkSync(path.join(root,'cognition/self-model/untracked.mjs'));
  put('governance/path-policy.json','{}');
  assert.throws(()=>prepareAmeeContexts(request,{root}),/differs/);
  git('checkout','--','governance/path-policy.json');
  if(process.platform!=='win32'){
    const link=path.join(root,'cognition/self-model/link');
    fs.symlinkSync(path.join(root,'runtime/private.mjs'),link);
    assert.throws(()=>buildAgentContext(base),/Unsafe/);
    fs.unlinkSync(link);
    fs.symlinkSync(stale,path.join(temp,'destination-link'));
    assert.throws(()=>materializeAgentContext(manifest,{root,destination:path.join(temp,'destination-link')}),/fresh or empty/);
  }
  console.log('AMEE pinned context, isolation, stale-content and path negative controls passed.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}

await import('./verify-prospective-goals.mjs');
