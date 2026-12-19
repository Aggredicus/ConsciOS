import {salience,sourceDiverseTopK} from './policies.mjs';
const weights=Object.freeze({novelty:.30,goalRelevance:.30,predictionError:.25,urgency:.15});
const kinds=new Set(['progress','uncertainty','contradiction','resource-pressure','security-risk']);
const fields=['id','source','kind','novelty','goalRelevance','predictionError','urgency','confidence'];
const unit=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
// Metadata only: no source, patches, credentials or authority-bearing payloads.
// The source label is a caller assertion, not proof of an authenticated sender.
export function engineeringAttention(observations,capacity,agents){
  if(!Array.isArray(observations)||observations.length>64||!Number.isInteger(capacity)||capacity<1||capacity>16)throw Error('Invalid attention limits');
  const ids=new Set();
  const candidates=observations.map(o=>{
    if(!o||typeof o!=='object'||Object.keys(o).length!==fields.length||!fields.every(k=>Object.hasOwn(o,k))||
      typeof o.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(o.id)||ids.has(o.id)||
      !agents.get(o.source)?.communicatesWith.includes('GlobalWorkspace')||!kinds.has(o.kind)||
      !fields.slice(3).every(k=>unit(o[k])))throw Error('Invalid or unauthorized attention observation');
    ids.add(o.id);
    return {...o,rootObservationId:o.id,salience:salience(o,weights)};
  }).sort((a,b)=>b.salience-a.salience||a.id.localeCompare(b.id));
  // Explicit safety signals are checked regardless of competition outcome.
  const riskIds=candidates.filter(o=>o.kind==='security-risk').map(o=>o.id);
  const resourcePressure=candidates.some(o=>o.kind==='resource-pressure');
  const admitted=sourceDiverseTopK(candidates,capacity);
  const winners=new Set(admitted.map(o=>o.id));
  return {capacity,admitted,suppressedIds:candidates.filter(o=>!winners.has(o.id)).map(o=>o.id),riskIds,resourcePressure};
}
