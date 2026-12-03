#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {collectStructure} from './development-landscape-structure.mjs';
import {evidenceDigest,privateDestination,writeArtifact,RequestBudget} from './development-landscape-integrity.mjs';

const KIND='conscios-development-landscape';
const argv=process.argv.slice(2);
const arg=(name,fallback=null)=>{const i=argv.indexOf(name);return i>=0?argv[i+1]:fallback;};
const num=(name,fallback,max=100000)=>{const raw=arg(name,String(fallback)),n=Number(raw);if(!Number.isSafeInteger(n)||n<1||n>max)throw new Error('invalid limit: '+name);return n;};
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const slug=value=>String(value).replace(/[^\w.:@/+~-]+/g,'-');
const edgeKey=e=>`${e.source}|${e.type}|${e.target}`;

const now=()=>new Date().toISOString();

function inferSelfRepo(){
  try{
    const url=execFileSync('git',['remote','get-url','origin'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    const m=url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/i);
    return m?`${m[1]}/${m[2]}`:null;
  }catch{return null}
}

function profiles(){
  return {
    observer:{past:{read:true},present:{read:true},future:{projectGraph:true,simulate:true}},
    counterfactual:{
      past:{read:true,branchFrom:{allow:true,requireReason:true}},
      present:{read:true,createBranch:{allow:true,requireReason:true}},
      future:{projectGraph:true,simulate:true,createWorktree:{allow:true,requireReason:true}}
    },
    developer:{
      past:{read:true,branchFrom:{allow:true,requireReason:true}},
      present:{read:true,editWorktree:{allow:true,requireReason:true},createCommit:{allow:true,requireReason:true},createBranch:true},
      future:{projectGraph:true,simulate:true,createWorktree:true}
    }
  };
}

class GitHub {
  constructor(token,budget){this.token=token||null;this.budget=budget;this.requests=0;}
  async get(url,{allowEmpty=false}={}){
    const headers={Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'ConsciOS-Development-Landscape'};
    if(this.token)headers.Authorization=`Bearer ${this.token}`;
    const timeout=this.budget.take();this.requests++;
    const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(timeout)});
    if(allowEmpty&&response.status===409)return [];
    if(!response.ok){
      throw new Error(`GitHub HTTP ${response.status}`);
    }
    return response.json();
  }
}

async function listOwnedRepos(gh,owner){
  const rows=[];
  for(let page=1;page<=20;page++){
    const url=gh.token
      ? `https://api.github.com/user/repos?affiliation=owner&visibility=all&sort=full_name&per_page=100&page=${page}`
      : `https://api.github.com/users/${encodeURIComponent(owner)}/repos?type=owner&sort=full_name&per_page=100&page=${page}`;
    const pageRows=await gh.get(url);
    const filtered=pageRows.filter(r=>String(r.owner?.login||'').toLowerCase()===owner.toLowerCase());
    rows.push(...filtered);
    if(pageRows.length<100)break;
  }
  return rows;
}

async function commitPage(gh,fullName,page,tip){
  const url=`https://api.github.com/repos/${fullName}/commits?sha=${encodeURIComponent(tip)}&per_page=100&page=${page}`;
  return gh.get(url);
}

async function branchRows(gh,fullName,maxBranches){
  const out=[];
  for(let page=1;page<=Math.ceil(maxBranches/100);page++){
    const rows=await gh.get(`https://api.github.com/repos/${fullName}/branches?per_page=100&page=${page}`,{allowEmpty:true});
    out.push(...rows.slice(0,Math.max(0,maxBranches-out.length)));
    if(rows.length<100||out.length>=maxBranches)break;
  }
  return out;
}

function commitRecord(repo,row){
  const date=row.commit?.committer?.date||row.commit?.author?.date||null;
  return {
    id:`commit:${repo}:${row.sha}`,
    type:'Commit',
    label:String(row.commit?.message||row.sha).split(/\r?\n/)[0].slice(0,240),
    repo,
    timestamp:date,
    w:date?Date.parse(date):null,
    properties:{
      sha:row.sha,
      parentShas:(row.parents||[]).map(p=>p.sha),
      authorLogin:row.author?.login||null,
      committerLogin:row.committer?.login||null
    },
    provenance:[`github:${repo}`]
  };
}

// Walk captured branch tips, never a moving branch name. Deduplicate overlapping ancestry.
async function collectHistories(gh,repos,cap,chunk,maxBranches,allBranches){
  const states=[];
  for(const repo of repos){
    const s={repo,loaded:[],seen:new Set,branches:[],streams:[],complete:false,error:null,branchError:null,branchesTruncated:false};
    states.push(s);
    try{
      s.branches=await branchRows(gh,repo.full_name,maxBranches);
      s.branchesTruncated=s.branches.length>=maxBranches;
      const primary=s.branches.find(b=>b.name===repo.default_branch);
      // A capped alphabetical branch listing may omit the default branch.
      if(!primary&&repo.default_branch){
        try{
          const b=await gh.get(`https://api.github.com/repos/${repo.full_name}/branches/${encodeURIComponent(repo.default_branch)}`);
          s.branches.push(b);
        }catch(error){s.branchError=String(error.message||error);}
      }
      const selected=allBranches?s.branches:s.branches.filter(b=>b.name===repo.default_branch);
      const tips=[...new Set(selected.map(b=>b.commit?.sha).filter(x=>typeof x==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(x)))];
      s.streams=tips.map(tip=>({tip,page:1,queue:[],done:false}));
      if(!tips.length)s.error='no resolved branch tip';
    }catch(error){s.branchError=String(error.message||error);s.error='branch capture failed';}
  }
  let total=0;
  while(total<cap){
    let progressed=false;
    for(const s of states){
      if(total>=cap)break;
      if(s.error)continue;
      let taken=0;
      // A round-robin pass advances at most one page per repository; duplicate pages
      // still count as progress, so shared ancestors cannot cause premature termination.
      const stream=s.streams.find(x=>!x.done||x.queue.length);
      if(!stream)continue;
      if(!stream.queue.length&&!stream.done){
        try{
          stream.queue=await commitPage(gh,s.repo.full_name,stream.page++,stream.tip);
          stream.done=stream.queue.length<100;
          progressed=true;
        }catch(error){s.error=String(error.message||error);continue;}
      }
      while(stream.queue.length&&taken<chunk&&total<cap){
        const raw=stream.queue.shift();
        // Consuming duplicate ancestry advances this finite queue even without a new SHA.
        progressed=true;
        if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(raw.sha||'')){s.error='invalid commit identifier';break;}
        if(s.seen.has(raw.sha))continue;
        s.seen.add(raw.sha);s.loaded.push(raw);taken++;total++;progressed=true;
      }
      if(s.streams.length>1){s.streams.push(s.streams.shift());}
    }
    if(!progressed)break;
  }
  for(const s of states)s.complete=!s.error&&!s.branchError&&s.streams.length>0&&s.streams.every(x=>x.done&&!x.queue.length)&&(!allBranches||!s.branchesTruncated);
  return states;
}

async function build(){
  const tokenEnv=arg('--token-env','GITHUB_TOKEN');
  const token=process.env[tokenEnv]||null;
  const selfRepo=arg('--self-repo',inferSelfRepo());
  const owner=arg('--owner',selfRepo?.split('/')[0]||null);
  if(!owner)throw new Error('--owner is required when the current Git remote cannot identify a GitHub owner');
  const cap=num('--commit-cap',10000);
  const chunk=Math.max(1,Math.min(100,num('--round-robin-chunk',25)));
  const maxBranches=Math.max(1,Math.min(1000,num('--max-branches-per-repo',300)));
  const output=path.resolve(arg('--out','artifacts/development-landscape/current.json'));
  const budget=new RequestBudget(num('--request-cap',2000),num('--elapsed-ms',300000,3600000));
  const gh=new GitHub(token,budget);
  // Private metadata requires explicit operator opt-in and a separate output path.
  const includePrivate=argv.includes('--include-private');
  if(includePrivate&&(!token||!arg('--out')))throw new Error('--include-private requires an authenticated token and explicit --out');
  if(includePrivate)privateDestination(output);
  const discovered=await listOwnedRepos(gh,owner);
  const repos=discovered.filter(r=>r.private===false||includePrivate);
  if(!repos.length)throw new Error(`No repositories found for GitHub owner ${owner}`);

  const allBranches=argv.includes('--all-branches');
  const historyScope=allBranches?'captured-branch-tips':'pinned-default-branch';
  const states=await collectHistories(gh,repos,cap,chunk,maxBranches,allBranches);
  const structural=argv.includes('--structure');
  const entryBudget=structural?num('--entry-cap',30000):0;
  const scanBudget=structural&&argv.includes('--scan-js')?num('--scan-cap',100):0;
  let entriesLeft=entryBudget,scansLeft=scanBudget;
  if(argv.includes('--scan-js')&&!structural)throw Error('--scan-js requires --structure');
  const landscapeId=`github:${owner}`;
  const landscapeNodeId=`landscape:${slug(landscapeId)}`;
  const nodes=[{id:landscapeNodeId,type:'DevelopmentLandscape',label:`${owner} GitHub development landscape`,provenance:['github-owner']}];
  const edges=[];
  const repoRows=[];
  const known=new Set([landscapeNodeId]);

  for(const [index,s] of states.entries()){
    const full=s.repo.full_name;
    const repoId=full===selfRepo?'repository:self':`repository:${slug(full)}`;
    known.add(repoId);
    const row={
      id:repoId,
      name:s.repo.name,
      fullName:full,
      role:full===selfRepo?'self':'neighbor',
      visibility:s.repo.private?'private':'public',
      defaultBranch:s.repo.default_branch||null,
      originUrl:s.repo.html_url||null,
      fork:Boolean(s.repo.fork),
      archived:Boolean(s.repo.archived),
      commitCount:s.loaded.length,
      includedCommits:s.loaded.length,
      totalKnown:Boolean(s.complete&&!s.error),
      truncated:!s.complete,
      historyComplete:Boolean(s.complete&&!s.error),
      historyScope,
      capturedTips:s.streams.map(x=>x.tip),
      error:s.error
    };
    repoRows.push(row);
    nodes.push({id:repoId,type:'Repository',label:full,repo:repoId,properties:row,provenance:[`github:${full}`]});
    edges.push({id:`edge:${hash(`${landscapeNodeId}|LANDSCAPE_CONTAINS|${repoId}`).slice(0,24)}`,type:'LANDSCAPE_CONTAINS',source:landscapeNodeId,target:repoId,confidence:1,provenance:['github-owner']});

    const loadedShas=new Set(s.loaded.map(c=>c.sha));
    for(const raw of s.loaded){
      const n=commitRecord(repoId,raw);
      known.add(n.id);
      nodes.push(n);
      edges.push({id:`edge:${hash(`${n.id}|STATE_OF|${repoId}`).slice(0,24)}`,type:'STATE_OF',source:n.id,target:repoId,confidence:1,provenance:[`github:${full}`]});
    }
    for(const raw of s.loaded){
      for(const parent of raw.parents||[]){
        if(!loadedShas.has(parent.sha))continue;
        edges.push({id:`edge:${hash(`${parent.sha}|PARENT_OF|${raw.sha}|${repoId}`).slice(0,24)}`,type:'PARENT_OF',source:`commit:${repoId}:${parent.sha}`,target:`commit:${repoId}:${raw.sha}`,confidence:1,provenance:[`github:${full}`]});
      }
    }

    try{
      const branches=s.branches;
      row.branchesLoaded=branches.length;
      row.branchesTruncated=s.branchesTruncated;
      if(s.branchError)row.branchError=s.branchError;
      for(const b of branches){
        const branchId=`branch:${repoId}:${encodeURIComponent(b.name)}`;
        known.add(branchId);
        nodes.push({id:branchId,type:'Branch',label:b.name,repo:repoId,properties:{tipSha:b.commit?.sha||null},provenance:[`github:${full}`]});
        edges.push({id:`edge:${hash(`${branchId}|BRANCH_OF|${repoId}`).slice(0,24)}`,type:'BRANCH_OF',source:branchId,target:repoId,confidence:1,provenance:[`github:${full}`]});
        if(b.commit?.sha&&loadedShas.has(b.commit.sha)){
          edges.push({id:`edge:${hash(`${branchId}|HEAD_OF|${b.commit.sha}`).slice(0,24)}`,type:'HEAD_OF',source:branchId,target:`commit:${repoId}:${b.commit.sha}`,confidence:1,provenance:[`github:${full}`]});
        }
      }
    }catch(error){
      row.branchError=String(error.message||error);
    }
    if(structural){
      const tip=s.branches.find(b=>b.name===s.repo.default_branch)?.commit?.sha;
      const remaining=states.length-index;
      const entryCap=Math.floor(entriesLeft/remaining),scanCap=Math.floor(scansLeft/remaining);
      if(!tip)row.structure={treeComplete:false,scanComplete:false,error:'unresolved default tip'};
      else try{
        const result=await collectStructure(gh,full,repoId,tip,{entryCap,scanCap});
        row.structure=result.meta;
        entriesLeft-=result.meta.includedEntries;
        scansLeft-=result.meta.scanAttempted;
        for(const n of result.nodes){if(known.has(n.id))throw Error('duplicate structural node');known.add(n.id);nodes.push(n);}
        edges.push(...result.edges);
      }catch(error){row.structure={treeComplete:false,scanComplete:false,error:'structure collection failed'};}
    }
  }

  const uniqueEdges=[...new Map(edges.map(e=>[edgeKey(e),e])).values()];
  for(const e of uniqueEdges)if(!known.has(e.source)||!known.has(e.target))throw new Error(`dangling edge ${edgeKey(e)}`);
  nodes.sort((a,b)=>a.id.localeCompare(b.id));
  uniqueEdges.sort((a,b)=>edgeKey(a).localeCompare(edgeKey(b)));
  const included=repoRows.reduce((n,r)=>n+r.includedCommits,0);
  const complete=repoRows.every(r=>r.historyComplete);
  const artifact={
    version:1,
    kind:KIND,
    generatedAt:now(),
    landscapeId,
    source:{
      kind:'github-owner',
      owner,
      authenticated:Boolean(token),
      privateRepositoriesIncluded:includePrivate,
      visibilityScope:includePrivate?'accessible-owned':'public-only',
      globalCommitCap:cap,
      includedCommits:included,
      totalCommits:included,
      totalCommitsKnown:complete,
      totalCommitsLowerBound:included,
      truncated:!complete,
      historyScope,
      captureAtomic:false,
      structureScope:structural?'pinned-default-tip':'not-collected',
      structuralEntryCap:entryBudget,
      structuralScanCap:scanBudget,
      structuralEntries:entryBudget-entriesLeft,
      structuralScans:scanBudget-scansLeft,
      structuralComplete:structural&&repoRows.every(r=>r.structure?.treeComplete===true),
      allocationPolicy:`round-robin-${chunk}`,
      apiRequests:gh.requests,
      requestCap:budget.maxRequests,
      elapsedBudgetMs:budget.maxMs,
      budgetExhausted:budget.exhausted
    },
    capabilityProfiles:profiles(),
    repositories:repoRows,
    nodes,
    edges:uniqueEdges
  };
  artifact.landscapeHash=hash(JSON.stringify({repos:repoRows.map(r=>[r.id,r.includedCommits,r.historyComplete]),nodes:nodes.map(n=>n.id),edges:uniqueEdges.map(edgeKey)}));
  artifact.evidenceSha256=evidenceDigest(artifact);
  writeArtifact(output,artifact,{privateOutput:includePrivate});
  console.log(JSON.stringify({out:output,owner,repositories:repoRows.length,includedCommits:included,truncated:artifact.source.truncated,apiRequests:gh.requests,landscapeHash:artifact.landscapeHash}));
}

export {collectHistories};
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await build();
