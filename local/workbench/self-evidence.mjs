// Public, operator-selected evidence only. Never a tool or authority channel.
const enc=new TextEncoder(),size=x=>enc.encode(x).length;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const validPart=x=>/^[\w. @()+-]+$/.test(x)&&x!=='.'&&x!=='..';
let readState,approval,file;
const json=x=>JSON.stringify(x).replace(/"(?:\\.|[^"\\])*"/g,s=>s.replace(/[<>\[\]]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')));
const words=x=>new Set(String(x).toLowerCase().match(/[a-z0-9]{3,}/g)?.slice(0,80)||[]);
const score=(q,x)=>[...words(x)].filter(w=>q.has(w)).length;
export function publicRepo(r){return r?.private===false&&typeof r.full_name==='string'&&/^[\w.-]+\/[\w.-]+$/.test(r.full_name)&&r.full_name.split('/').every(validPart)}
async function github(path){
 const res=await fetch('https://api.github.com/'+path,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json'}});
 if(!res.ok||!res.body)throw Error('GitHub read failed: '+res.status);
 const reader=res.body.getReader();let total=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;if((total+=value.length)>256000)throw Error('GitHub response exceeds read budget');parts.push(value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 const all=new Uint8Array(total);let at=0;for(const p of parts){all.set(p,at);at+=p.length}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all))
}
export async function readSource(repo,path,get=github){
 if(!publicRepo(repo)||typeof path!=='string'||path.length>200)throw Error('Select a public repository and exact source path');
 const parts=path.split('/'),branch=repo.default_branch;
 if(parts.length>8||!parts.every(validPart)||typeof branch!=='string'||branch.length>180||!branch.split('/').every(validPart))throw Error('Invalid source path or branch');
 const base='repos/'+repo.full_name+'/git/',ref=await get(base+'ref/heads/'+branch.split('/').map(encodeURIComponent).join('/')),commit=ref.object?.sha;
 if(ref.object?.type!=='commit'||!sha(commit))throw Error('Unresolved branch');
 const c=await get(base+'commits/'+commit);let tree=c.tree?.sha,entry;
 if(c.sha!==commit||!sha(tree))throw Error('Commit identity mismatch');
 for(let i=0;i<parts.length;i++){
  const t=await get(base+'trees/'+tree);if(t.sha!==tree||t.truncated||!Array.isArray(t.tree))throw Error('Incomplete tree');
  const matches=t.tree.filter(e=>e.path===parts[i]);if(matches.length!==1)throw Error('Source path unavailable');
  entry=matches[0];if(!sha(entry.sha))throw Error('Invalid tree entry');
  if(i<parts.length-1){if(entry.type!=='tree'||entry.mode!=='040000')throw Error('Not a regular tree');tree=entry.sha}
 }
 if(entry.type!=='blob'||!['100644','100755'].includes(entry.mode)||!Number.isSafeInteger(entry.size)||entry.size<0||entry.size>32000)throw Error('Expected regular text source <=32 KB');
 const b=await get(base+'blobs/'+entry.sha);
 if(b.sha!==entry.sha||b.encoding!=='base64'||b.size!==entry.size||typeof b.content!=='string'||b.content.length>50000)throw Error('Blob identity mismatch');
 const raw=Uint8Array.from(atob(b.content),c=>c.charCodeAt(0));if(raw.length!==entry.size||raw.includes(0))throw Error('Unsupported text');
 const header=enc.encode('blob '+raw.length+'\0'),data=new Uint8Array(header.length+raw.length);data.set(header);data.set(raw,header.length);
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',data)),v=>v.toString(16).padStart(2,'0')).join('');
 if(actual!==entry.sha)throw Error('Blob digest mismatch');
 return {repo:repo.full_name,path,commit,blob:actual,text:new TextDecoder('utf-8',{fatal:true}).decode(raw)}
}
export function referenceForChat(state,prompt,limit){
 const s=readState?.(),allowed=state.providerKind==='browser'&&s&&!s.artifact&&approval?.repos===s.repos&&approval?.scan===s.scan;
 const selfQuery=/\b(self|repository|repositories|github|landscape|conscios|code|architecture|capabilities|improv\w*|goals?)\b/i.test(prompt);
 if(!allowed&&!selfQuery)return '';
 const data={app:'ConsciOS',tabs:['Chat','Runtime','Landscape'],provider:state.providerKind??null,model:String(state.provider?.provenance?.()?.modelId??'').slice(0,130),scope:'Read-only reference. No tool execution, file writes or autonomous repository access. No demonstrated consciousness.'};
 if(allowed){
  const q=words(prompt),rows=s.repos.filter(publicRepo);data.publicRepositoryCount=rows.length;
  const rank=rows.map(r=>({r,n:score(q,r.full_name+' '+String(r.description??'').slice(0,400))+(r===s.selected?100:0)+(/\/ConsciOS$/i.test(r.full_name)?50:0)})).sort((a,b)=>b.n-a.n);
  data.repositories=rank.slice(0,6).map(({r})=>({name:r.full_name.slice(0,140),description:String(r.description??'').slice(0,100)}));
  if(file?.selection===s.selected&&file.scan===s.scan){const f=file.source,lines=f.text.split(/\r?\n/);let start=0,best=0;for(let i=0;i<lines.length;i++){const n=score(q,lines[i]);if(n>best){best=n;start=Math.max(0,i-2)}}data.source={repo:f.repo,path:f.path,commit:f.commit,blob:f.blob,startLine:start+1,excerpt:lines.slice(start,start+12).join('\n').slice(0,850),partial:true}}
  while(data.repositories.length&&size(json(data))>limit)data.repositories.pop();
  if(size(json(data))>limit&&data.source)delete data.source;
  data.omittedRepositories=rows.length-data.repositories.length;
 }
 const ref=json(data);return size(ref)<=limit?ref:''
}
export function mountSelfEvidence(root,read){
 readState=read;const el=root.ownerDocument.createElement('details');el.className='card';
 el.innerHTML='<summary>Chat self & repository evidence</summary><p>Public inventory and selected source excerpts only, for browser models. Replies and exports may retain excerpts. Review before sharing. Imported/private data is excluded.</p><button type="button">Enable current public snapshot</button> <button type="button">Disable</button><p>Read selected repository file at its resolved commit.</p><input aria-label="Source path" value="README.md"><button type="button">Read source</button><p role="status"></p>';
 const [enable,disable,load]=el.querySelectorAll('button'),path=el.querySelector('input'),status=el.querySelector('[role=status]');let epoch=0;
 enable.onclick=()=>{const s=read();epoch++;file=null;approval=null;if(s.artifact||!s.repos.length){status.textContent='Load a public GitHub snapshot first.';return}approval={repos:s.repos,scan:s.scan};status.textContent='Enabled for this snapshot. New scans require approval.'};
 disable.onclick=()=>{epoch++;approval=file=null;status.textContent='Disabled; previous replies remain.'};
 load.onclick=async()=>{const s=read(),selection=s.selected,scan=s.scan,repos=s.repos,t=++epoch;file=null;if(s.artifact||approval?.repos!==s.repos||approval?.scan!==s.scan){status.textContent='Enable the current snapshot first.';return}load.disabled=true;try{const source=await readSource(selection,path.value);if(epoch===t&&read().selected===selection&&read().scan===scan&&read().repos===repos&&approval?.scan===scan&&approval?.repos===repos){file={selection,scan,source};status.textContent=source.path+' @ '+source.commit.slice(0,12)+' ready for chat.'}}catch(e){if(epoch===t)status.textContent=e.message}finally{load.disabled=false}};
 root.prepend(el)
}
