import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'landscape-v02-'));
const artifact=path.join(temp,'landscape.json');
const env={...process.env,CONSCIOS_DEVELOPMENT_LANDSCAPE:artifact,CONSCIOS_DEVELOPMENT_WRITE_ENABLE:'1'};
const names=['create_branch','counterfactual_worktree','write_file','commit_staged'];
const invoke=(script,requests)=>{
  const r=spawnSync(process.execPath,[path.join(here,script)],{
    env,input:requests.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:10000
  });
  assert.equal(r.error,undefined);
  assert.equal(r.status,0,r.stderr);
  return r.stdout.trim().split('\n').map(JSON.parse);
};
const rpc=(id,name,args={})=>({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}});
const list={jsonrpc:'2.0',id:1,method:'tools/list'};
try{
  fs.writeFileSync(artifact,JSON.stringify({kind:'conscios-development-landscape',repositories:[],
    nodes:[{id:'a',type:'Repository'},{id:'b',type:'Module'}],
    edges:[{source:'a',target:'b',type:'CONTAINS'}],
    capabilityProfiles:{observer:{past:{read:true},future:{projectGraph:{allow:true,requireReason:true}}}}
  }));
  const git=invoke('development-landscape-git-mcp.mjs',[list,...names.map((n,i)=>rpc(i+2,'development_git_'+n)),rpc(8,'constructor')]);
  assert.deepEqual(git[0].result.tools.map(t=>t.name).sort(),['development_git_authorize','development_git_read_file','development_git_status']);
  for(const x of git.slice(1))assert.ok(x.error,'unadvertised mutation or inherited handler must fail');
  for(const command of ['create-branch','counterfactual-worktree','write-file','commit-staged']){
    const input=path.join(temp,'input.txt');fs.writeFileSync(input,'fixture');
    const r=spawnSync(process.execPath,[path.join(here,'development-landscape-git.mjs'),command,'--content-file',input],{env,encoding:'utf8',timeout:10000});
    assert.notEqual(r.status,0);assert.match(r.stderr,/writes suspended/);
  }
  const graph=invoke('development-landscape-mcp.mjs',[
    list,rpc(2,'development_landscape_neighborhood',{nodeId:'a',depth:0}),
    rpc(3,'development_landscape_authorize',{profile:'observer',temporalScope:'past',operation:'read'}),
    rpc(4,'development_landscape_authorize',{profile:'observer',temporalScope:'future',operation:'projectGraph',reason:'   '}),
    rpc(5,'development_landscape_authorize',{profile:'__proto__',temporalScope:'past',operation:'read'}),
    rpc(6,'constructor')
  ]);
  assert.equal(graph[0].result.tools.length,4);
  assert.equal(graph[1].result.structuredContent.nodes.length,1);
  assert.equal(graph[2].result.structuredContent.allowed,true);
  assert.equal(graph[3].result.structuredContent.allowed,false);
  assert.equal(graph[4].result.structuredContent.allowed,false);
  assert.ok(graph[5].error);
  console.log(JSON.stringify({ok:true,fixture:true,mutationCommandsRejected:8}));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
