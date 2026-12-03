#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {collectHistories} from '../../../scripts/development-landscape-github.mjs';
import {collectStructure} from '../../../scripts/development-landscape-structure.mjs';

const ROOT=path.resolve(new URL('../../..',import.meta.url).pathname);
const run=(file,args=[],options={})=>execFileSync(process.execPath,[file,...args],{cwd:ROOT,encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,...(options.env||{})}}).trim();
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();

for(const file of [
  'scripts/development-landscape.mjs',
  'scripts/development-landscape-mcp.mjs',
  'scripts/development-landscape-github.mjs',
  'scripts/development-landscape-quality.mjs',
  'scripts/development-landscape-git.mjs',
  'scripts/development-landscape-git-mcp.mjs'
])execFileSync(process.execPath,['--check',file],{cwd:ROOT,stdio:'pipe'});

const landscape=JSON.parse(run('scripts/development-landscape.mjs',['--self-test']));
assert.equal(landscape.ok,true);
assert.equal(landscape.repositories,2);
assert.equal(landscape.includedCommits,4);
assert.equal(landscape.truncated,true);
assert.equal(landscape.authorization,true);
assert.equal(landscape.projection,true);
assert.equal(landscape.import4d,true);
assert.equal(landscape.workspaceContainment,true);

const quality=JSON.parse(run('scripts/development-landscape-quality.mjs',['--self-test']));
assert.equal(quality.ok,true);
assert.equal(quality.gatePass,false);
assert.equal(quality.delta.dependencyCycles,1);

const mcp=JSON.parse(run('scripts/development-landscape-mcp.mjs',['--self-test']));
assert.equal(mcp.ok,true);
assert.equal(mcp.networkListeners,0);
assert.equal(mcp.tools,4);

const gitMcp=JSON.parse(run('scripts/development-landscape-git-mcp.mjs',['--self-test']));
assert.equal(gitMcp.ok,true);
assert.equal(gitMcp.networkListeners,0);
assert.equal(gitMcp.tools,3); // v0.2 intentionally retires all four mutation RPCs
assert.equal(gitMcp.mutationsEnabled,false);

for(const file of ['scripts/development-landscape-mcp.mjs','scripts/development-landscape-git-mcp.mjs']){
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  assert(!/node:(http|https|net)|createServer\(|\.listen\(/.test(source),`${file} unexpectedly contains a network listener primitive`);
}

const studioSource=fs.readFileSync(path.join(ROOT,'tools/self-model-studio/index.html'),'utf8');
assert.match(studioSource,/id="repo"/);
assert.match(studioSource,/window\.ConsciOSStudio=/);
assert.match(studioSource,/from:e\.from\?\?e\.source/);
const studioScripts=[...studioSource.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).filter(x=>x.includes("(()=>{'use strict';"));
assert.equal(studioScripts.length,1,'expected one executable Self-Model Studio script');
const studioTemp=fs.mkdtempSync(path.join(os.tmpdir(),'conscios-studio-syntax-'));
try{
  const studioJs=path.join(studioTemp,'studio.mjs');fs.writeFileSync(studioJs,studioScripts[0]);execFileSync(process.execPath,['--check',studioJs],{stdio:'pipe'});
}finally{fs.rmSync(studioTemp,{recursive:true,force:true});}

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'conscios-landscape-write-'));
try{
  const repo=path.join(temp,'repo');fs.mkdirSync(repo);
  git(repo,['init','-b','main']);
  git(repo,['config','user.email','landscape-test@example.invalid']);
  git(repo,['config','user.name','Landscape Test']);
  fs.writeFileSync(path.join(repo,'.gitignore'),'.runtime/\n');
  fs.writeFileSync(path.join(repo,'a.txt'),'alpha\n');
  git(repo,['add','.']);git(repo,['commit','-m','initial']);
  const first=git(repo,['rev-parse','HEAD']);
  const artifact=path.join(temp,'landscape.json');
  fs.writeFileSync(artifact,JSON.stringify({
    version:1,kind:'conscios-development-landscape',landscapeId:'test',landscapeHash:'test',
    source:{globalCommitCap:10,totalCommits:1,includedCommits:1,truncated:false,allocationPolicy:'test'},
    capabilityProfiles:{
      observer:{past:{read:true},present:{read:true}},
      developer:{past:{read:true,branchFrom:{allow:true,requireReason:true}},present:{read:true,editWorktree:{allow:true,requireReason:true},createCommit:{allow:true,requireReason:true},createBranch:true},future:{projectGraph:true,simulate:true,createWorktree:true}},
      counterfactual:{past:{read:true,branchFrom:{allow:true,requireReason:true}},present:{read:true,createBranch:{allow:true,requireReason:true}},future:{projectGraph:true,simulate:true,createWorktree:{allow:true,requireReason:true}}}
    },
    repositories:[{id:'repository:self',name:'repo',role:'self',localPath:repo,defaultBranch:'main',commitCount:1,includedCommits:1,truncated:false,historyComplete:true}],
    nodes:[{id:'repository:self',type:'Repository',label:'repo',repo:'repository:self'}],edges:[]
  },null,2));

  const base=['--landscape',artifact,'--repository','repository:self'];
  const readEnv={CONSCIOS_DEVELOPMENT_READ_ROOTS:JSON.stringify([repo])};
  assert.throws(()=>run('scripts/development-landscape-git.mjs',['status',...base],{env:{CONSCIOS_DEVELOPMENT_READ_ROOTS:'[]'}}),/allowlist/);
  const status=JSON.parse(run('scripts/development-landscape-git.mjs',['status',...base],{env:readEnv}));
  assert.equal(status.branch,'main');assert.equal(status.writeEnabled,false);assert.equal(status.protectedBranch,true);

  const read=JSON.parse(run('scripts/development-landscape-git.mjs',['read-file',...base,'--profile','observer','--ref','HEAD','--file','a.txt'],{env:readEnv}));
  assert.match(read.content,/alpha/);
  assert.equal(read.content,'alpha\n');assert.equal(read.commit,first);assert.equal(Buffer.from(read.contentBase64,'base64').toString(),'alpha\n');assert.equal(read.bytes,6);assert.equal(read.sha256, (await import('node:crypto')).createHash('sha256').update('alpha\n').digest('hex'));

  // Independent Codex finding: replacements must not change commit-bound bytes.
  // Use a separate branch, then restore HEAD before existing mutation tests.
  git(repo,['checkout','-b','fixture/replacement']);
  fs.writeFileSync(path.join(repo,'a.txt'),'omega\n');
  git(repo,['add','a.txt']);git(repo,['commit','-m','replacement fixture']);
  const second=git(repo,['rev-parse','HEAD']);
  const firstBlob=git(repo,['rev-parse',first+':a.txt']);
  const secondBlob=git(repo,['rev-parse',second+':a.txt']);
  git(repo,['checkout','main']);
  git(repo,['replace',first,second]);
  assert.equal(git(repo,['show',first+':a.txt']),'omega','fixture must reproduce replacement behavior');
  const readOriginal=()=>JSON.parse(run('scripts/development-landscape-git.mjs',['read-file',...base,'--profile','observer','--ref',first,'--file','a.txt'],{env:readEnv}));
  const replacedCommit=readOriginal();
  assert.equal(replacedCommit.commit,first);assert.equal(replacedCommit.content,'alpha\n');assert.equal(replacedCommit.sha256,read.sha256);
  git(repo,['replace','-d',first]);
  git(repo,['replace',firstBlob,secondBlob]);
  assert.equal(git(repo,['show',first+':a.txt']),'omega','blob replacement fixture must reproduce substitution');
  const replacedBlob=readOriginal();
  assert.equal(replacedBlob.commit,first);assert.equal(replacedBlob.content,'alpha\n');assert.equal(replacedBlob.contentBase64,read.contentBase64);assert.equal(replacedBlob.sha256,read.sha256);
  assert.equal(git(repo,['replace','-l']),firstBlob,'read must not remove operator replacement refs');
  git(repo,['replace','-d',firstBlob]);
  git(repo,['branch','-D','fixture/replacement']);

  // v0.2 containment replaces legacy successful mutation with fail-closed behavior.
  // Keep the real repository fixture and verify denial plus unchanged Git state.
  const contentFile=path.join(temp,'content.txt');fs.writeFileSync(contentFile,'beta\n');
  const commands=[
    ['create-branch',...base,'--branch','feature/test','--reason','verification'],
    ['write-file',...base,'--file','b.txt','--content-file',contentFile,'--reason','verification'],
    ['commit-staged',...base,'--message','add beta','--reason','verification'],
    ['counterfactual-worktree',...base,'--profile','counterfactual','--ref','main','--name','past-a','--reason','compare historical alternative']
  ];
  const refs=git(repo,['show-ref']);
  const worktrees=git(repo,['worktree','list','--porcelain']);
  // Exercise a real staged edit on a non-default branch, not only protected main.
  git(repo,['checkout','-b','fixture/local']);
  fs.writeFileSync(path.join(repo,'staged.txt'),'operator fixture\n');
  git(repo,['add','staged.txt']);
  const candidateRefs=git(repo,['show-ref']);
  const candidateWorktrees=git(repo,['worktree','list','--porcelain']);
  const staged=git(repo,['status','--porcelain']);
  for(const env of [{CONSCIOS_DEVELOPMENT_WRITE_ENABLE:'0'},{CONSCIOS_DEVELOPMENT_WRITE_ENABLE:'1'}]){
    for(const args of commands)assert.throws(()=>run('scripts/development-landscape-git.mjs',args,{env}),/writes suspended/);
    assert.equal(git(repo,['rev-parse','HEAD']),first);
    assert.equal(git(repo,['show-ref']),candidateRefs);
    assert.equal(git(repo,['worktree','list','--porcelain']),candidateWorktrees);
    assert.equal(git(repo,['status','--porcelain']),staged);
    assert.equal(fs.existsSync(path.join(repo,'b.txt')),false);
    assert.equal(fs.existsSync(path.join(repo,'.runtime','worktrees','past-a')),false);
    const after=JSON.parse(run('scripts/development-landscape-git.mjs',['status',...base],{env:{...env,...readEnv}}));
    assert.equal(after.writeEnabled,false);
    assert.equal(after.branch,'fixture/local');
  }
  assert.notEqual(candidateRefs,refs);
  assert.notEqual(candidateWorktrees,worktrees);

}finally{fs.rmSync(temp,{recursive:true,force:true});}

const containment=JSON.parse(run('scripts/verify-development-landscape-v02.mjs'));
assert.equal(containment.ok,true);
// Offline API fixtures exercise pinned refs, duplicate ancestry, truncation,
 // bounded structural evidence and no symlink traversal. Existing checks above remain.
const shaA='a'.repeat(40),shaB='b'.repeat(40),shaC='c'.repeat(40),treeSha='d'.repeat(40),blobA='e'.repeat(40),blobB='f'.repeat(40);
const requested=[];
const mock={get:async url=>{
  requested.push(url);
  if(url.includes('/branches?'))return [{name:'main',commit:{sha:shaA}},{name:'feature',commit:{sha:shaB}}];
  if(url.includes('/commits?sha='+shaA))return [{sha:shaA},{sha:shaC}];
  if(url.includes('/commits?sha='+shaB))return [{sha:shaB},{sha:shaC}];
  throw Error('unexpected request '+url);
}};
const input=[{full_name:'fixture/project',default_branch:'main'}];
const h=await collectHistories(mock,input,10,1,10,true);
assert.equal(h[0].loaded.length,3);
assert.equal(h[0].complete,true);
assert.equal(new Set(h[0].loaded.map(x=>x.sha)).size,3);
assert.ok(requested.some(x=>x.includes('sha='+shaA)));
assert.ok(requested.some(x=>x.includes('sha='+shaB)));
// Independent Codex finding: duplicate-only queue consumption is still progress.
const shaD='1'.repeat(40);
const duplicateOnly={get:async url=>{
  if(url.includes('/branches?'))return [{name:'main',commit:{sha:shaA}},{name:'feature',commit:{sha:shaB}}];
  if(url.includes('/commits?sha='+shaA))return [{sha:shaA},{sha:shaC},{sha:shaD}];
  if(url.includes('/commits?sha='+shaB))return [{sha:shaB},{sha:shaC}];
  throw Error('unexpected request '+url);
}};
const overlapped=await collectHistories(duplicateOnly,input,100,1,10,true);
assert.deepEqual(new Set(overlapped[0].loaded.map(x=>x.sha)),new Set([shaA,shaB,shaC,shaD]));
assert.equal(overlapped[0].loaded.length,4);assert.equal(overlapped[0].complete,true);
const overlapCap=await collectHistories(duplicateOnly,input,3,1,10,true);
assert.equal(overlapCap[0].loaded.length,3);assert.equal(overlapCap[0].complete,false);
const capped=await collectHistories(mock,input,1,1,10,true);
assert.equal(capped[0].loaded.length,1);
assert.equal(capped[0].complete,false);
const missing=await collectHistories({get:async url=>{if(url.includes('/branches?'))return [];throw Error('unavailable');}},input,10,1,10,true);
assert.equal(missing[0].complete,false);
const sourceA="import { b } from './b.js'; export function a(){return b}";
const sourceB="export const b=1;";
const blobRequests=[];
const treeMock={get:async url=>{
 if(url.endsWith('/git/commits/'+shaA))return {sha:shaA,tree:{sha:treeSha}};
 if(url.endsWith('/git/trees/'+treeSha+'?recursive=1'))return {sha:treeSha,truncated:false,tree:[
  {path:'src',type:'tree',mode:'040000',sha:shaC},
  {path:'src/a.js',type:'blob',mode:'100644',sha:blobA,size:Buffer.byteLength(sourceA)},
  {path:'src/b.js',type:'blob',mode:'100644',sha:blobB,size:Buffer.byteLength(sourceB)},
  {path:'src/link.js',type:'blob',mode:'120000',sha:shaB,size:10}
 ]};
 const key=url.split('/').at(-1);blobRequests.push(key);
 if(key!==blobA&&key!==blobB)throw Error('unexpected blob');
 const data=key===blobA?sourceA:sourceB;
 return {sha:key,size:Buffer.byteLength(data),encoding:'base64',content:Buffer.from(data).toString('base64')};
}};
const structure=await collectStructure(treeMock,'fixture/project','repository:self',shaA,{entryCap:10,scanCap:2});
assert.equal(structure.meta.treeComplete,true);
assert.equal(structure.meta.scanSucceeded,2);
assert.deepEqual(blobRequests,[blobA,blobB]);
assert.ok(structure.nodes.some(n=>n.type==='Symlink'));
assert.ok(structure.nodes.some(n=>n.type==='Symbol'&&n.label==='a'));
assert.ok(structure.edges.some(e=>e.type==='IMPORTS'&&e.confidence===.6));
assert.equal(new Set(structure.nodes.map(n=>n.id)).size,structure.nodes.length);
const allIds=new Set(['repository:self',...structure.nodes.map(n=>n.id)]);
assert.ok(structure.edges.every(e=>allIds.has(e.source)&&allIds.has(e.target)));
assert.ok(!JSON.stringify(structure).includes(sourceA));
const bounded=await collectStructure(treeMock,'fixture/project','repository:self',shaA,{entryCap:1,scanCap:0});
assert.equal(bounded.meta.includedEntries,1);
assert.equal(bounded.meta.treeComplete,false);
assert.equal(bounded.meta.scanAttempted,0);
const {evidenceDigest,checkEvidence,privateDestination,writeArtifact,RequestBudget}=await import('../../../scripts/development-landscape-integrity.mjs');
const a={nodes:[{id:'x',properties:{value:1}}],edges:[{source:'x',confidence:.5}],source:{scope:'fixture'}};
a.evidenceSha256=evidenceDigest(a);
assert.equal(checkEvidence(a),true);
assert.equal(checkEvidence({...a,nodes:[{id:'x',properties:{value:2}}]}),false);
assert.equal(checkEvidence({...a,edges:[{source:'x',confidence:.6}]}),false);
assert.equal(checkEvidence({...a,source:{scope:'other'}}),false);
assert.equal(evidenceDigest({b:1,a:2}),evidenceDigest({a:2,b:1}));
let clock=0;const budget=new RequestBudget(2,100,()=>clock);
assert.equal(budget.take(),100);clock=25;assert.equal(budget.take(),75);assert.throws(()=>budget.take(),/budget exhausted/);
const elapsed=new RequestBudget(10,10,()=>clock);clock+=11;assert.throws(()=>elapsed.take(),/budget exhausted/);
if(process.platform!=='win32'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'landscape-private-'));try{
  const privateOut=path.join(dir,'private.json');
  writeArtifact(privateOut,a,{privateOutput:true,cwd:ROOT});
  assert.equal(fs.statSync(privateOut).mode&0o777,0o600);assert.equal(checkEvidence(JSON.parse(fs.readFileSync(privateOut))),true);
  assert.throws(()=>writeArtifact(privateOut,a,{privateOutput:true,cwd:ROOT}),/new file/);
  fs.chmodSync(dir,0o755);assert.throws(()=>privateDestination(path.join(dir,'unsafe.json'),{cwd:ROOT}),/owner-only/);
  fs.chmodSync(dir,0o700);assert.throws(()=>privateDestination(path.join(ROOT,'unsafe.json'),{cwd:ROOT}));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
console.log(JSON.stringify({ok:true,landscape,quality,mcp,gitMcp,temporalGit:true,containment,pinnedHistory:true,structuralFixture:true,reviewHardening:true,codexReplacementRegression:true,codexDuplicateHistoryRegression:true}));
