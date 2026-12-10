// Accept only already eligible proposals from a trusted caller; no evidence admission or authorization.
// All resource quantities are caller-normalized integer units (0..1000 per option).
export function expertProblem(request){
  const bad=()=>{throw Error("invalid reviewed expert proposal input")};
  if(!request||!Array.isArray(request.roles)||!request.roles.length||request.roles.length>14||!Array.isArray(request.options)||request.options.length<1||request.options.length>64||!request.budget||!Array.isArray(request.independentPairs)||request.independentPairs.length>91)bad();
  const canonicalRoles=new Set(["Sensorium","GlobalWorkspace","WorldModel","SelfModel","Memory","Counterfactual","Metacognition","Homeostasis","Guardian","Executive","Expression","ObserverScientist","ScientificAuditor","WelfareAuditor"]);
  const roles=new Set(request.roles);
  if(roles.size!==request.roles.length||[...roles].some(x=>!canonicalRoles.has(x)))bad();
  const ids=new Set();
  const integer=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
  const resources=["memoryMiB","tokens","milliseconds"];
  if(resources.some(k=>!integer(request.budget[k],64000000)))bad();
  const options=request.options.map((o,i)=>{
    if(!o||typeof o.id!=="string"||!o.id.length||o.id.length>128||ids.has(o.id)||!roles.has(o.role)||typeof o.identity!=="string"||!o.identity.length||o.identity.length>128||!integer(o.score,1000)||resources.some(k=>!integer(o[k],1000)))bad();
    ids.add(o.id);return {...o,variable:`x${i}`};
  });
  const constraints=[];
  for(const [i,role] of request.roles.entries()){
    const terms=Object.fromEntries(options.filter(o=>o.role===role).map(o=>[o.variable,1]));
    // Do not drop a required role even when no eligible option exists.
    if(!Object.keys(terms).length)return {status:"blocked",reason:"missing-required-role",role,executionAuthority:false};
    constraints.push({id:`role${i}`,terms,op:"=",rhs:1});
  }
  for(const k of resources)constraints.push({id:k,terms:Object.fromEntries(options.map(o=>[o.variable,o[k]])),op:"<=",rhs:request.budget[k]});
  const pairKeys=new Set();
  for(const pair of request.independentPairs){
    if(!Array.isArray(pair)||pair.length!==2||!roles.has(pair[0])||!roles.has(pair[1])||pair[0]===pair[1])bad();
    const key=JSON.stringify([...pair].sort());if(pairKeys.has(key))bad();pairKeys.add(key);
    for(const a of options.filter(o=>o.role===pair[0]))for(const b of options.filter(o=>o.role===pair[1]&&o.identity===a.identity)){
      if(constraints.length>=128)return {status:"blocked",reason:"constraint-cap",executionAuthority:false};
      constraints.push({id:`ind${constraints.length}`,terms:{[a.variable]:1,[b.variable]:1},op:"<=",rhs:1});
    }
  }
  return {status:"modeled",mode:"shadow",executionAuthority:false,optionIds:Object.fromEntries(options.map(o=>[o.variable,o.id])),problem:{version:1,variables:options.map(o=>({name:o.variable,min:0,max:1})),constraints,objective:{sense:"max",terms:Object.fromEntries(options.map(o=>[o.variable,o.score]))}}};
}
