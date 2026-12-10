// Bounded finite-integer reasoning; advisory only. Browser-compatible, no imports.
export function validate(input){
  const fail=()=>{throw Error("invalid NSRS problem")};
  const exact=(o,keys)=>o&&typeof o==="object"&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null)&&Object.keys(o).every(k=>keys.includes(k));
  const int=(x,max)=>Number.isSafeInteger(x)&&Math.abs(x)<=max;
  const name=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(x)&&!["__proto__","constructor","prototype"].includes(x);
  if(!exact(input,["version","variables","constraints","objective"])||input.version!==1||!Array.isArray(input.variables)||input.variables.length<1||input.variables.length>64||!Array.isArray(input.constraints)||input.constraints.length>128)fail();
  const names=new Set(),ids=new Set();
  for(const v of input.variables){
    if(!exact(v,["name","min","max"])||!name(v.name)||names.has(v.name)||!int(v.min,1000)||!int(v.max,1000)||v.min>v.max)fail();
    names.add(v.name);
  }
  const terms=t=>exact(t,[...names])&&Object.keys(t).length>0&&Object.values(t).every(x=>int(x,1000));
  for(const c of input.constraints){
    if(!exact(c,["id","terms","op","rhs"])||!name(c.id)||ids.has(c.id)||!terms(c.terms)||!["<=",">=","="].includes(c.op)||!int(c.rhs,64000000))fail();
    ids.add(c.id);
  }
  if(input.objective!==undefined&&input.objective!==null){
    const o=input.objective;
    if(!exact(o,["sense","terms"])||!["min","max"].includes(o.sense)||!terms(o.terms))fail();
  }
  return JSON.parse(JSON.stringify(input));
}

function value(terms,assignment){return Object.entries(terms).reduce((s,[k,w])=>s+w*assignment[k],0)}

export function witness(problem,assignment){
  const p=validate(problem);
  if(!assignment||typeof assignment!=="object"||Array.isArray(assignment)||Object.keys(assignment).length!==p.variables.length)return false;
  if(!p.variables.every(v=>Object.prototype.hasOwnProperty.call(assignment,v.name)&&Number.isSafeInteger(assignment[v.name])&&assignment[v.name]>=v.min&&assignment[v.name]<=v.max))return false;
  return p.constraints.every(c=>{const n=value(c.terms,assignment);return c.op==="="?n===c.rhs:c.op==="<="?n<=c.rhs:n>=c.rhs});
}

export function reference(problem,limit=100000){
  const p=validate(problem);
  if(!Number.isSafeInteger(limit)||limit<1||limit>100000)throw Error("invalid enumeration cap");
  let space=1;for(const v of p.variables){space*=v.max-v.min+1;if(space>limit)return {status:"unknown",reason:"enumeration-cap",examined:0};}
  const termWork=p.constraints.reduce((n,c)=>n+Object.keys(c.terms).length+1,0)+(p.objective?Object.keys(p.objective.terms).length+1:0)+p.variables.length;
  if(space*termWork>10000000)return {status:"unknown",reason:"operation-cap",examined:0};
  let best=null,score=null,examined=0;const a=Object.create(null);
  function walk(i){if(i===p.variables.length){examined++;if(!p.constraints.every(c=>{const n=value(c.terms,a);return c.op==="="?n===c.rhs:c.op==="<="?n<=c.rhs:n>=c.rhs}))return;
    const q=p.objective?value(p.objective.terms,a):0;
    if(best===null||(p.objective?.sense==="max"?q>score:q<score)){best={...a};score=q;}return;}
    const v=p.variables[i];for(let k=v.min;k<=v.max;k++){a[v.name]=k;walk(i+1);}
  }
  walk(0);return best===null?{status:"unsat",examined}:{status:p.objective?"optimal":"sat",assignment:best,objective:p.objective?score:null,examined};
}

export function smtlib(problem){
  const p=validate(problem);
  const num=n=>n<0?`(- ${-n})`:String(n);
  const sym=n=>`v_${n}`;
  const lin=t=>{const xs=Object.entries(t).map(([k,w])=>`(* ${num(w)} ${sym(k)})`);return xs.length===1?xs[0]:`(+ ${xs.join(" ")})`};
  const lines=["; NSRS v1 feasibility export; objective retained in JSON only","(set-logic QF_LIA)"];
  for(const v of p.variables)lines.push(`(declare-const ${sym(v.name)} Int)`,`(assert (<= ${num(v.min)} ${sym(v.name)}))`,`(assert (<= ${sym(v.name)} ${num(v.max)}))`);
  for(const c of p.constraints)lines.push(`(assert (${c.op} ${lin(c.terms)} ${num(c.rhs)}))`);
  lines.push("(check-sat)");return lines.join("\n")+"\n";
}

export function minizinc(problem){
  const p=validate(problem);
  const sym=n=>`v_${n}`;
  const lin=t=>Object.entries(t).map(([k,w])=>`(${w} * ${sym(k)})`).join(" + ");
  const lines=p.variables.map(v=>`var ${v.min}..${v.max}: ${sym(v.name)};`);
  for(const c of p.constraints)lines.push(`constraint (${lin(c.terms)}) ${c.op} ${c.rhs};`);
  lines.push(p.objective?`solve ${p.objective.sense==="max"?"maximize":"minimize"} ${lin(p.objective.terms)};`:"solve satisfy;");
  return lines.join("\n")+"\n";
}

export function falsify(problem,property,limit=100000){
  const p=validate(problem);
  if(!property||!["<=",">=","="].includes(property.op))throw Error("invalid property");
  validate({...p,constraints:[property],objective:null});
  const premise=reference({...p,objective:null},limit);
  if(premise.status==="unsat")return {status:"inconsistent-premises"};
  const branches=property.op==="="?[[">=",property.rhs+1],["<=",property.rhs-1]]:property.op==="<="?[[">=",property.rhs+1]]:[["<=",property.rhs-1]];
  let unknown=false;
  const ids=new Set(p.constraints.map(c=>c.id));let id="negatedProperty",i=0;while(ids.has(id))id="negatedProperty"+(++i);
  for(const [op,rhs] of branches){let r;try{r=reference({...p,objective:null,constraints:[...p.constraints,{...property,id,op,rhs}]},limit);}catch(e){unknown=true;continue;}
    if(r.status==="sat")return {status:"counterexample",assignment:r.assignment};if(r.status!=="unsat")unknown=true;}
  return {status:unknown||premise.status!=="sat"?"unknown":"no-counterexample-in-model"};
}

export function advise(problem,backendResult){
  const p=validate(problem),r=backendResult;
  if(!r||!["sat","optimal","unsat","unknown","unavailable","error"].includes(r.status))throw Error("invalid result");
  const has=r.status==="sat"||r.status==="optimal";
  const verified=has&&witness(p,r.assignment);
  const baseline=reference(p);
  const corroborated=has?verified&&(r.status==="sat"||!!p.objective&&baseline.status==="optimal"&&value(p.objective.terms,r.assignment)===baseline.objective):r.status==="unsat"&&baseline.status==="unsat";
  return {mode:"shadow",executionAuthority:false,reportedStatus:r.status,witnessVerified:verified,referenceCorroborated:corroborated,objective:verified&&p.objective?value(p.objective.terms,r.assignment):null,referenceStatus:baseline.status};
}
