// Compare alternatives under a shared objective; never promote an accepted phenotype.
export function compareFutures(problem,alternatives,solve,{limit=10000}={}){
  if(typeof solve!=="function"||!Array.isArray(alternatives)||alternatives.length<1||alternatives.length>16||!Number.isSafeInteger(limit)||limit<1||limit>10000)throw Error("invalid counterfactual request");
  const ids=new Set();
  const outcomes=alternatives.map(a=>{
    if(!a||typeof a.id!=="string"||!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(a.id)||ids.has(a.id)||!Array.isArray(a.assumptions))throw Error("invalid alternative");
    ids.add(a.id);
    const r=solve({...problem,constraints:[...problem.constraints,...a.assumptions]},limit);
    return {id:a.id,status:r.status,objective:r.objective??null,assignment:r.assignment??null,assumptionIds:a.assumptions.map(c=>c.id)};
  });
  return {mode:"shadow",executionAuthority:false,outcomes};
}
