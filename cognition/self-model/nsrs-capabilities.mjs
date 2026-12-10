// Finite-model claim audit; evidence identifiers are caller-provided, not authenticated.
export function assessSelfCapabilities({problem,claims}, {solve,searchCounterexample}){
  if(!Array.isArray(claims)||claims.length>8||typeof solve!=="function"||typeof searchCounterexample!=="function")throw Error("invalid SelfModel claim batch");
  const premise=solve({...problem,objective:null},10000),seen=new Set();
  const results=claims.map(c=>{
    if(!c||typeof c.id!=="string"||!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(c.id)||seen.has(c.id)||!Array.isArray(c.evidenceIds)||!c.evidenceIds.length||c.evidenceIds.length>32||new Set(c.evidenceIds).size!==c.evidenceIds.length||c.evidenceIds.some(id=>typeof id!=="string"||!id.length||id.length>128))throw Error("invalid self claim provenance");
    seen.add(c.id);
    const r=searchCounterexample(problem,c.property,10000);
    return {id:c.id,evidenceIds:[...c.evidenceIds],propertyId:c.property.id,status:r.status==="no-counterexample-in-model"?"entailed-in-finite-model":r.status,counterexample:r.assignment??null,capabilityGrant:false};
  });
  return {source:"SelfModel",mode:"shadow",executionAuthority:false,premiseStatus:premise.status,claims:results,epistemicLimit:"formalized caller-supplied capability model; never a capability grant"};
}
