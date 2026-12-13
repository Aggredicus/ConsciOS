// Controlled browser measurements; no claim about unmeasured devices.
export const STARTUP_TARGETS=Object.freeze({coldCatalogMs:1500,warmMedianCatalogMs:500,medianTabPaintMs:100});
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function assessStartup(cold,warm,targets=STARTUP_TARGETS){
 const rows=[cold,...(Array.isArray(warm)?warm:[])];
 const valid=Array.isArray(warm)&&warm.length===3&&rows.every(r=>r&&['catalogReadyMs','medianTabPaintMs','maxTabPaintMs','transferBytes'].every(k=>finite(r[k]))&&r.maxTabPaintMs>=r.medianTabPaintMs)&&Object.keys(STARTUP_TARGETS).every(k=>finite(targets[k])&&targets[k]>0);
 if(!valid)return {passed:false,reason:'missing or invalid performance observations',metrics:null};
 const metrics={coldCatalogMs:cold.catalogReadyMs,warmMedianCatalogMs:warm.map(r=>r.catalogReadyMs).sort((a,b)=>a-b)[1],medianTabPaintMs:Math.max(...rows.map(r=>r.medianTabPaintMs)),worstTabPaintMs:Math.max(...rows.map(r=>r.maxTabPaintMs)),coldTransferBytes:cold.transferBytes,warmTransferBytes:warm.map(r=>r.transferBytes)};
 const failures=Object.keys(STARTUP_TARGETS).filter(k=>metrics[k]>targets[k]);
 return {passed:failures.length===0,failures,metrics};
}
export function assessModelSmoke({text,marker,correction}={}){
 const valid=typeof text==='string'&&typeof marker==='string'&&/^TAG-[a-f0-9]{10}$/.test(marker)&&typeof correction==='string';
 if(!valid)return {passed:false,arithmeticCorrect:false,markerRetained:false,exactAnswer:false,correctionCorrect:false};
 const [answer,tag,...extra]=text.trim().split(/\s+/);
 const arithmeticCorrect=answer==='42',markerRetained=tag===marker,exactAnswer=arithmeticCorrect&&markerRetained&&!extra.length;
 const correctionCorrect=/^43[.!]?$/.test(correction.trim());
 return {passed:exactAnswer&&correctionCorrect,arithmeticCorrect,markerRetained,exactAnswer,correctionCorrect};
}
