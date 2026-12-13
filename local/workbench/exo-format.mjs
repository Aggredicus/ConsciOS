export const fmt=value=>{
  if(!Number.isFinite(value)||value<=0)return '';
  const u=['B','KB','MB','GB','TB'];let n=value,i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}
  return `${n>=100||i===0?n.toFixed(0):n.toFixed(1)} ${u[i]}`;
};
const metric=(obj,names)=>{for(const n of names)if(obj?.[n]!=null&&obj[n]!==''&&Number.isFinite(Number(obj[n])))return Number(obj[n]);return null};
export function modelText(model){
  const tags=[model.downloaded?'downloaded':'available',model.active?'active':'',model.quantization,model.storageSizeBytes?fmt(model.storageSizeBytes):''].filter(Boolean);
  return `${model.id}${tags.length?` · ${tags.join(' · ')}`:''}`;
}
export function benchmarkText(payload){
  const stats=payload?.generation_stats??payload?.stats??payload??{},generation=metric(stats,['generation_tps','generationTps','tokens_per_second','tokensPerSecond']),prompt=metric(stats,['prompt_tps','promptTps']);
  return [generation!==null?`${generation.toFixed(1)} tok/s generation`:null,prompt!==null?`${prompt.toFixed(1)} tok/s prompt`:null].filter(Boolean).join(' · ');
}
export function previewSummary(previews){
  const valid=previews.filter(p=>p.valid);
  if(!valid.length)return 'No valid placement on the current cluster.';
  const best=[...valid].sort((a,b)=>b.nodeCount-a.nodeCount)[0],storage=Object.values(best.memory_delta_by_node??{}).reduce((sum,value)=>sum+(Number(value)||0),0);
  return `${best.nodeCount}-node ${best.sharding??'placement'} · ${best.instance_meta??'runtime'}${storage?` · ${fmt(storage)} allocated`:''}`;
}
