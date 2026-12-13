// Shared bounded packet contract, not an authenticated evidence or authority channel.
const encoder=new TextEncoder();
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const valid=(s,n)=>typeof s==='string'&&s.length>0&&s.length<=n;
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/.test(s);
const kinds=new Set(['section','history','quality','projection','goal','engineering','governance','experiment']);
export const EVIDENCE_MAX_BYTES=128*1024;
function normalize(p){
 if(!exact(p,['version','kind','sourceCommit','query','rows'])||p.version!==1||p.kind!=='conscios-development-evidence'||!hex(p.sourceCommit,40)||!valid(p.query,240)||!Array.isArray(p.rows)||!p.rows.length||p.rows.length>24)throw Error('Invalid development evidence packet');
 const ids=new Set(),rows=p.rows.map(r=>{
  if(!exact(r,['id','kind','source','summary'])||!valid(r.id,100)||ids.has(r.id)||!kinds.has(r.kind)||!valid(r.source,400)||!valid(r.summary,1200))throw Error('Invalid development evidence row');
  ids.add(r.id);return {id:r.id,kind:r.kind,source:r.source,summary:r.summary}
 });
 return {version:1,kind:p.kind,sourceCommit:p.sourceCommit,query:p.query,rows}
}
async function digest(p){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(p)))),b=>b.toString(16).padStart(2,'0')).join('')}
export async function createEvidencePacket(payload){
 const p=normalize(payload),packet={...p,evidenceSha256:await digest(p)};
 if(encoder.encode(JSON.stringify(packet)).length>EVIDENCE_MAX_BYTES)throw Error('Packet exceeds evidence budget');
 return packet
}
export async function parseEvidencePacket(raw){
 if(typeof raw!=='string'||encoder.encode(raw).length>EVIDENCE_MAX_BYTES)throw Error('Packet exceeds evidence budget');
 const data=JSON.parse(raw);
 if(!exact(data,['version','kind','sourceCommit','query','rows','evidenceSha256'])||!hex(data.evidenceSha256,64))throw Error('Missing evidence checksum');
 const {evidenceSha256,...payload}=data,p=normalize(payload);
 if(await digest(p)!==evidenceSha256)throw Error('Evidence checksum mismatch');
 return {...p,evidenceSha256}
}
const words=x=>new Set(String(x).toLowerCase().match(/[a-z0-9]{3,}/g)?.slice(0,100)||[]);
export function selectDevelopmentEvidence(packet,query,limit=4){
 const q=words(query),hints={section:'code source architecture documentation memory',history:'history previous historical past compare changes',quality:'quality metrics performance dependency cycles',projection:'future hypothetical counterfactual projection alternative',goal:'goals target improvement prospective progress',engineering:'engineering amee assignment proposal implementation',governance:'governance agcp policy security review approval',experiment:'experiment test evidence acceptance outcome performance'};
 const ranked=packet.rows.map((r,i)=>({r,i,score:[...words(r.source+' '+r.summary+' '+hints[r.kind])].filter(w=>q.has(w)).length})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.i-b.i);
 return ranked.slice(0,Math.max(0,Math.min(6,limit))).map(x=>x.r)
}
