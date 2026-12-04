// Advisory veto only. Nothing returned here is an execution grant.
export function gateEngineeringProposal({planStatus,riskIds,resourcePressure,budget,consultation,agents}){
  if(planStatus!=='planned')return {disposition:'withheld',reason:'ownership-plan-blocked'};
  if(riskIds.length)return {disposition:'withheld',reason:'reported-security-risk'};
  if(resourcePressure)return {disposition:'withheld',reason:'reported-resource-pressure'};
  if(!consultation)return {disposition:'no-consultation',reason:'no-recruitment-signal'};
  if(!budget.mayProposeConsultation)return {disposition:'withheld',reason:'consultation-budget-exhausted'};
  if(consultation.source!=='Metacognition'||!agents.get(consultation.source)?.communicatesWith.includes(consultation.target))return {disposition:'withheld',reason:'undeclared-communication'};
  return {disposition:'proposal-only',reason:'bounded-consultation'};
}
