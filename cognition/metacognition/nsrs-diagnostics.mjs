// Explain bounded model contradictions without revising beliefs or policy.
export function diagnose(problem,solve,{limit=10000,maxChecks=16}={}){
  if(typeof solve!=="function"||!Number.isInteger(maxChecks)||maxChecks<1||maxChecks>16||!Number.isInteger(limit)||limit<1||limit>10000)throw Error("invalid diagnostic budget");
  const first=solve(problem,limit);
  if(first.status!=="unsat")return {mode:"shadow",status:first.status,conflictingConstraintIds:[],checks:1,executionAuthority:false};
  let core=[...problem.constraints],checks=1,fullyReduced=true;
  for(const c of [...core]){
    if(checks>=maxChecks){fullyReduced=false;break;}
    const subset=core.filter(x=>x.id!==c.id);
    const r=solve({...problem,constraints:subset,objective:null},limit);checks++;
    if(r.status==="unsat")core=subset;
    else if(r.status!=="sat"&&r.status!=="optimal")fullyReduced=false;
  }
  return {mode:"shadow",status:"unsat",conflictingConstraintIds:core.map(c=>c.id),subsetMinimal:fullyReduced,implicitDomainsRetained:true,checks,executionAuthority:false};
}
