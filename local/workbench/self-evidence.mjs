// Public, operator-selected evidence only. Never a tool or authority channel.
import {searchLandscape,landscapeNeighborhood} from '../../runtime/models/development-landscape-query.mjs';
import {parseEvidencePacket,selectDevelopmentEvidence,EVIDENCE_MAX_BYTES} from '../../runtime/models/development-evidence-packet.mjs';
const enc=new TextEncoder(),size=x=>enc.encode(x).length;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const validPart=x=>/^[\w. @()+-]+$/.test(x)&&x!=='.'&&x!=='..';
let readState,approval,file,packet;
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
export async function readSource(repo,path,get=github,exactCommit=''){
 if(!publicRepo(repo)||typeof path!=='string'||path.length>200)throw Error('Select a public repository and exact source path');
 const parts=path.split('/'),branch=repo.default_branch;
 if(parts.length>8||!parts.every(validPart)||typeof branch!=='string'||branch.length>180||!branch.split('/').every(validPart))throw Error('Invalid source path or branch');
 const base='repos/'+repo.full_name+'/git/';let commit=exactCommit;
 if(commit!==''&&!sha(commit))throw Error('Enter an exact 40-character commit SHA');
 if(!commit){const ref=await get(base+'ref/heads/'+branch.split('/').map(encodeURIComponent).join('/'));commit=ref.object?.sha;if(ref.object?.type!=='commit'||!sha(commit))throw Error('Unresolved branch')};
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

// Only canonical public collector snapshots; never infer visibility from a raw import.
export function publicGraph(a){
 if(a?.kind!=='conscios-development-landscape'||a.version!==1||a.source?.visibilityScope!=='public-only'||!Array.isArray(a.repositories)||!a.repositories.length||a.repositories.length>2000||!Array.isArray(a.nodes)||a.nodes.length>60000||!Array.isArray(a.edges)||a.edges.length>150000)return null;
 const clip=(x,n=180)=>typeof x==='string'?x.slice(0,n):'';
 const valid=x=>typeof x==='string'&&x.length>0&&x.length<=256;
 if(!a.repositories.every(r=>r?.visibility==='public'&&valid(r.id)&&publicRepo({private:false,full_name:r.fullName})))return null;
 const repos=new Set(a.repositories.map(r=>r.id)),names=new Map(a.repositories.map(r=>[r.id,r.fullName])),nodes=[],seen=new Set();
 for(const n of a.nodes){
  if(!n||!valid(n.id)||seen.has(n.id))return null;
  seen.add(n.id);
  if(!repos.has(n.repo))continue;
  nodes.push({id:n.id,repo:n.repo,type:clip(n.type,50),label:clip(n.label),properties:{path:clip(n.properties?.path),sha:clip(n.properties?.sha,64),tipSha:clip(n.properties?.tipSha,64),repository:names.get(n.repo)}});
 }
 const ids=new Set(nodes.map(n=>n.id)),edges=[];
 for(const e of a.edges)if(e&&ids.has(e.source)&&ids.has(e.target))edges.push({source:e.source,target:e.target,type:clip(e.type,60),confidence:Number.isFinite(e.confidence)&&e.confidence>=0&&e.confidence<=1?e.confidence:null});
 return {nodes,edges,repositoryCount:repos.size,landscapeHash:clip(a.landscapeHash,64),truncated:a.source.truncated!==false};
}
function graphEvidence(g,prompt){
 const terms=[...words(prompt)].filter(w=>!['what','which','your','about','does','could','should','have','tell','with','from','that','this','the','are','for','can','how'].includes(w)).slice(0,4);
 let found=searchLandscape(g,{query:prompt.slice(0,160),limit:2});
 for(const q of terms){if(found.length>=2)break;for(const n of searchLandscape(g,{query:q,limit:2}))if(!found.some(x=>x.id===n.id)&&found.length<2)found.push(n)}
 if(!found.length)found=searchLandscape(g,{type:'Repository',limit:2});
 const near=found.length?landscapeNeighborhood(g,{nodeId:found[0].id,depth:1,limit:4}):{nodes:[],edges:[]};
 const nodes=[...new Map([...found,...near.nodes].map(n=>[n.id,n])).values()].slice(0,4),ids=new Set(nodes.map(n=>n.id));
 return {snapshot:g.landscapeHash,trust:'operator-selected public snapshot; claims not independently verified',repositoryCount:g.repositoryCount,graphNodeCount:g.nodes.length,graphEdgeCount:g.edges.length,sourceTruncated:g.truncated,partial:true,nodes,edges:near.edges.filter(e=>ids.has(e.source)&&ids.has(e.target)).slice(0,4)};
}

export function referenceForChat(state,prompt,limit){
 const s=readState?.(),allowed=state.providerKind==='browser'&&s&&approval?.repos===s.repos&&approval?.scan===s.scan&&approval?.artifact===s.artifact;
 const selfQuery=/\b(self|repository|repositories|github|landscape|conscios|code|architecture|capabilities|improv\w*|goals?)\b/i.test(prompt);
 const packetRows=state.providerKind==='browser'&&packet?selectDevelopmentEvidence(packet,prompt):[];
 if(!allowed&&!selfQuery&&!packetRows.length)return '';
 const data={app:'ConsciOS',tabs:['Chat','Runtime','Landscape'],provider:state.providerKind??null,model:String(state.provider?.provenance?.()?.modelId??'').slice(0,130),scope:'Read-only reference. No tool execution, file writes or autonomous repository access. No demonstrated consciousness.'};
 if(allowed&&approval.graph){
  data.graph=graphEvidence(approval.graph,prompt);
  while(data.graph.edges.length&&size(json(data))>limit)data.graph.edges.pop();
  while(data.graph.nodes.length&&size(json(data))>limit){data.graph.nodes.pop();const ids=new Set(data.graph.nodes.map(n=>n.id));data.graph.edges=data.graph.edges.filter(e=>ids.has(e.source)&&ids.has(e.target))}
  if(size(json(data))>limit)delete data.graph;
 }else if(allowed){
  const q=words(prompt),rows=s.repos.filter(publicRepo);data.publicRepositoryCount=rows.length;
  const rank=rows.map(r=>({r,n:score(q,r.full_name+' '+String(r.description??'').slice(0,400))+(r===s.selected?100:0)+(/\/ConsciOS$/i.test(r.full_name)?50:0)})).sort((a,b)=>b.n-a.n);
  data.repositories=rank.slice(0,6).map(({r})=>({name:r.full_name.slice(0,140),description:String(r.description??'').slice(0,100)}));
  if(file?.selection===s.selected&&file.scan===s.scan){const f=file.source,lines=f.text.split(/\r?\n/);let start=0,best=0;for(let i=0;i<lines.length;i++){const n=score(q,lines[i]);if(n>best){best=n;start=Math.max(0,i-2)}}data.source={repo:f.repo,path:f.path,commit:f.commit,blob:f.blob,startLine:start+1,excerpt:lines.slice(start,start+12).join('\n').slice(0,850),partial:true}}
  while(data.repositories.length&&size(json(data))>limit)data.repositories.pop();
  if(size(json(data))>limit&&data.source)delete data.source;
  data.omittedRepositories=rows.length-data.repositories.length;
 }
 if(packetRows.length){
  // Prefer task-relevant tool results, while retaining the existing graph/source path if space permits.
  data.development={sourceCommit:packet.sourceCommit,checksum:packet.evidenceSha256,trust:'reviewed by operator for sharing; tool results not independently authenticated',rows:packetRows.map(r=>({...r})),partial:true,totalRows:packet.rows.length};
  while(data.development.rows.length>1&&size(json(data))>limit)data.development.rows.pop();
  if(size(json(data))>limit&&data.graph)delete data.graph;
  if(size(json(data))>limit&&data.repositories)delete data.repositories;
  if(size(json(data))>limit&&data.source)delete data.source;
  if(size(json(data))>limit){const row=data.development.rows[0],original=row.summary;while(row.summary.length>100&&size(json(data))>limit)row.summary=row.summary.slice(0,Math.max(100,row.summary.length-80));if(row.summary!==original)row.summary+=' [truncated]';}
  if(size(json(data))>limit)delete data.development;
 }
 const ref=json(data);return size(ref)<=limit?ref:''
}
export function mountSelfEvidence(root,read){
 readState=read;const el=root.ownerDocument.createElement('details');el.className='card';
 el.innerHTML='<summary>Chat self & repository evidence</summary><p>Public inventory, selected source, or a public collector graph for browser models. Review the snapshot before enabling; replies and exports can retain excerpts. Private or unknown-visibility graphs are excluded.</p><button type="button">Enable current public snapshot</button> <button type="button">Disable</button><p>Read selected repository file at its current default tip or an exact historical commit.</p><input aria-label="Source path" value="README.md"><input aria-label="Historical commit SHA" placeholder="Commit SHA (optional)" maxlength="40"><button type="button">Read source</button><p>Import a reviewed development evidence packet (public data only). Historical deltas, documentation, future projections, goal outcomes, engineering and governance. Local browser model only; replies may retain excerpts and later be sent with conversation history. </p><input type="file" accept=".json,application/json" aria-label="Development evidence packet"><p role="status"></p>';
 const [enable,disable,load]=el.querySelectorAll('button'),path=el.querySelector('input'),commitField=el.querySelector('[aria-label="Historical commit SHA"]'),packetField=el.querySelector('[aria-label="Development evidence packet"]'),status=el.querySelector('[role=status]');let epoch=0,packetEpoch=0;
 enable.onclick=()=>{const s=read();epoch++;file=null;approval=null;const graph=s.artifact?publicGraph(s.artifact):null;if((s.artifact&&!graph)||!s.repos.length){status.textContent='Load public GitHub inventory or a canonical public collector graph first.';return}approval={repos:s.repos,scan:s.scan,artifact:s.artifact,graph};status.textContent='Enabled for this snapshot. New scans require approval.'};
 disable.onclick=()=>{epoch++;packetEpoch++;packet=null;if(packetField)packetField.value='';approval=file=null;status.textContent='Disabled; previous replies remain.'};
 load.onclick=async()=>{const s=read(),selection=s.selected,scan=s.scan,repos=s.repos,t=++epoch;file=null;if(s.artifact||approval?.repos!==s.repos||approval?.scan!==s.scan){status.textContent='Enable the current snapshot first.';return}load.disabled=true;try{const source=await readSource(selection,path.value,github,commitField.value.trim());if(epoch===t&&read().selected===selection&&read().scan===scan&&read().repos===repos&&approval?.scan===scan&&approval?.repos===repos){file={selection,scan,source};status.textContent=source.path+' @ '+source.commit.slice(0,12)+' ready for chat.'}}catch(e){if(epoch===t)status.textContent=e.message}finally{load.disabled=false}};
 if(packetField)packetField.onchange=async()=>{const t=++packetEpoch;packet=null;const selected=packetField.files?.[0];if(!selected)return;try{if(selected.size>EVIDENCE_MAX_BYTES)throw Error('Evidence packet too large');const candidate=await parseEvidencePacket(await selected.text());if(t!==packetEpoch)return;const ok=globalThis.confirm('Share this reviewed public evidence packet ('+candidate.rows.length+' records) with local browser chat? Only include data you are willing to retain in replies and exports.');if(t!==packetEpoch||!ok)return;packet=candidate;status.textContent='Development evidence ready: '+candidate.rows.length+' records @ '+candidate.sourceCommit.slice(0,12)}catch(e){if(t===packetEpoch)status.textContent=e.message}};
 root.prepend(el)
}
