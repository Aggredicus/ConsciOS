// Fixed synthetic cases; no repository data, secrets, or live inference.
const v=(name,min=0,max=1)=>({name,min,max});
const c=(id,terms,op,rhs)=>({id,terms,op,rhs});
const p=(variables,constraints,objective=null)=>({version:1,variables,constraints,objective});
export const nativeFixtures=[
  {id:'boolean-opt',problem:p([v('a'),v('b')],[c('choose',{a:1,b:1},'=',1)],{sense:'max',terms:{a:4,b:2}}),expected:'optimal',objective:4,boolean:true},
  {id:'boolean-unsat',problem:p([v('a'),v('b')],[c('choose',{a:1,b:1},'=',1),c('both',{a:1,b:1},'>=',2)]),expected:'unsat',boolean:true},
  {id:'signed-opt',problem:p([v('x',-2,2),v('y',-1,3)],[c('mix',{x:2,y:-1},'>=',1),c('bound',{x:1,y:1},'<=',2)],{sense:'min',terms:{x:1,y:3}}),expected:'optimal',objective:-3,boolean:false},
  {id:'free-booleans',problem:p([v('a'),v('b')],[]),expected:'sat',boolean:true},
  {id:'constant-false',problem:p([v('a')],[c('falseConstraint',{a:0},'=',1)]),expected:'unsat',boolean:true},
  {id:'constant-true',problem:p([v('a')],[c('trueConstraint',{a:0},'=',0)]),expected:'sat',boolean:true},
  {id:'fixed-boolean',problem:p([v('a',1,1),v('b')],[c('one',{a:1,b:1},'=',1)]),expected:'sat',boolean:true},
  {id:'signed-cardinality',problem:p([v('a'),v('b')],[c('diff',{a:1,b:-1},'=',-1)]),expected:'sat',boolean:true},
  {id:'wide-one-hot',problem:p(Array.from({length:13},(_,i)=>v('b'+i)),[c('one',Object.fromEntries(Array.from({length:13},(_,i)=>['b'+i,1])),'=',1)]),expected:'sat',boolean:true},
  {id:'weighted-boolean',problem:p([v('a'),v('b')],[c('budget',{a:2,b:3},'<=',3)],{sense:'max',terms:{a:1,b:2}}),expected:'optimal',objective:2,boolean:true},
  {id:'fixed-integer',problem:p([v('x',-2,-2)],[c('negative',{x:-3},'=',6)]),expected:'sat',boolean:false},
  {id:'fixed-unsat',problem:p([v('x',-2,-2)],[c('negative',{x:-3},'=',5)]),expected:'unsat',boolean:false},
];
