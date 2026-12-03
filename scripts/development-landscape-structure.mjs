import crypto from 'node:crypto';
import path from 'node:path';

const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validSha=x=>typeof x==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(x);
const validPath=x=>typeof x==='string'&&x.length<=4096&&!/[\x00-\x1f\\]/.test(x)&&x.split('/').every(p=>p&&p!=='.'&&p!=='..'&&p.toLowerCase()!=='.git');
const js=/\.(?:js|mjs|cjs|jsx|ts|tsx)$/i;
const scanEligible=p=>js.test(p)&&!/(?:^|\/)(?:node_modules|vendor|dist|build|secrets?|credentials?)(?:\/|$)|\.min\.|(?:^|\/)[^/]*(?:secret|credential|token|password|private[-_]?key)[^/]*$/i.test(p);
const nodeId=(repo,kind,p)=>'struct:'+digest([repo,kind,p]);
const errorCode=e=>String(e?.message||e).match(/GitHub HTTP (\d+)/)?.[1]||'unavailable';

export async function collectStructure(gh,fullName,repoId,tip,{entryCap=3000,scanCap=0,maxBlobBytes=65536}={}){
  for(const [n,v,max] of [['entryCap',entryCap,100000],['scanCap',scanCap,10000],['maxBlobBytes',maxBlobBytes,262144]])if(!Number.isSafeInteger(v)||v<0||v>max)throw Error('invalid '+n);
  if(!validSha(tip)||!/^[-\w.]+\/[-\w.]+$/.test(fullName))throw Error('invalid pinned repository reference');
  const root='https://api.github.com/repos/'+fullName;
  const nodes=[],edges=[],ids=new Map(),errors=[];
  const meta={tip,treeSha:null,treeEntries:0,includedEntries:0,treeComplete:false,scanEligible:0,scanAttempted:0,scanSucceeded:0,scanComplete:false,errors};
  const prov={repository:fullName,commit:tip};
  function edge(type,source,target,confidence=1,evidence=prov){
    edges.push({id:'edge:'+digest([type,source,target]),type,source,target,confidence,provenance:[evidence]});
  }
  if(!entryCap)return {nodes,edges,meta};
  let tree;
  try{
    const commit=await gh.get(root+'/git/commits/'+tip);
    if(commit.sha!==tip||!validSha(commit.tree?.sha))throw Error('commit mismatch');
    meta.treeSha=commit.tree.sha;
    tree=await gh.get(root+'/git/trees/'+meta.treeSha+'?recursive=1');
    if(tree.sha!==meta.treeSha||!Array.isArray(tree.tree))throw Error('tree mismatch');
  }catch(e){errors.push({stage:'tree',code:errorCode(e)});return {nodes,edges,meta};}
  meta.treeEntries=tree.tree.length;
  const rows=tree.tree.filter(x=>validPath(x.path)&&validSha(x.sha)&&['blob','tree','commit'].includes(x.type)).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const unique=new Map();
  for(const row of rows){if(unique.has(row.path))throw Error('duplicate tree path');unique.set(row.path,row);}
  const selected=rows.slice(0,entryCap);
  for(const x of selected){
    const type=x.mode==='120000'?'Symlink':x.type==='tree'?'Directory':x.type==='commit'?'Submodule':'File';
    const id=nodeId(repoId,type,x.path);ids.set(x.path,id);
    nodes.push({id,type,label:x.path,repo:repoId,properties:{path:x.path,objectSha:x.sha,mode:x.mode,size:Number.isSafeInteger(x.size)?x.size:null,commit:tip},provenance:[prov]});
  }
  for(const x of selected){
    const parent=path.posix.dirname(x.path);
    edge('CONTAINS',ids.get(parent)||repoId,ids.get(x.path),1,{...prov,path:x.path});
  }
  meta.includedEntries=selected.length;
  meta.treeComplete=tree.truncated===false&&rows.length===tree.tree.length&&selected.length===rows.length;
  const eligible=selected.filter(x=>x.type==='blob'&&['100644','100755'].includes(x.mode)&&Number.isSafeInteger(x.size)&&x.size<=maxBlobBytes&&scanEligible(x.path));
  meta.scanEligible=eligible.length;
  // Lexical hints are not semantic parsing. Never retain raw source or execute it.
  const modules=new Map();
  for(const x of eligible){
    const id=nodeId(repoId,'Module',x.path);modules.set(x.path,id);
    nodes.push({id,type:'Module',label:x.path,repo:repoId,properties:{path:x.path,classification:'extension-based',commit:tip},provenance:[prov]});
    edge('CLASSIFIED_AS',ids.get(x.path),id,.8,{...prov,path:x.path,method:'extension'});
  }
  for(const x of eligible.slice(0,scanCap)){
    meta.scanAttempted++;
    try{
      const blob=await gh.get(root+'/git/blobs/'+x.sha);
      if(blob.sha!==x.sha||blob.encoding!=='base64'||typeof blob.content!=='string'||blob.size!==x.size||blob.content.length>maxBlobBytes*2)throw Error('blob mismatch');
      const bytes=Buffer.from(blob.content,'base64');
      if(bytes.length!==x.size||bytes.length>maxBlobBytes)throw Error('blob size mismatch');
      const source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const symbols=new Set();
      const references=new Set();
      for(const m of source.matchAll(/\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)){
        if(symbols.size>=128)break;symbols.add(m[1]);
      }
      for(const name of symbols){
        const id=nodeId(repoId,'Symbol',[x.path,name]);
        nodes.push({id,type:'Symbol',label:name,repo:repoId,properties:{path:x.path,name,classification:'lexical-export-hint',commit:tip},provenance:[prov]});
        edge('DECLARES',modules.get(x.path),id,.6,{...prov,path:x.path,method:'lexical-hint'});
      }
      for(const m of source.matchAll(/\b(?:import|export)\s+(?:[^;\r\n'"]{0,512}\s+from\s+)?['"](\.[^'"]{1,300})['"]/g)){
        if(references.size>=128)break;
        const dest=path.posix.normalize(path.posix.join(path.posix.dirname(x.path),m[1]));
        if(!validPath(dest))continue;
        const resolved=[dest,...['.js','.mjs','.cjs','.ts','.tsx','.jsx','/index.js','/index.ts'].map(s=>dest+s)].find(p=>modules.has(p));
        if(resolved)references.add(resolved);
      }
      for(const dest of references)edge('IMPORTS',modules.get(x.path),modules.get(dest),.6,{...prov,path:x.path,method:'lexical-relative-import-hint'});
      meta.scanSucceeded++;
    }catch(e){errors.push({stage:'blob',path:x.path,code:errorCode(e)});}
  }
  meta.scanComplete=meta.treeComplete&&meta.scanSucceeded===eligible.length;
  return {nodes,edges,meta};
}
