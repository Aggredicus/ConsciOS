// Consultation units are a planning counter, not measured tokens, RAM or time.
export function engineeringBudget(limit,used,resourcePressure){
  if(!Number.isInteger(limit)||limit<0||limit>16||!Number.isInteger(used)||used<0||used>limit||typeof resourcePressure!=='boolean')throw Error('Invalid consultation budget');
  return {limit,used,remaining:limit-used,status:resourcePressure?'attention-required':used===limit?'exhausted':'stable',mayProposeConsultation:!resourcePressure&&used<limit};
}
