// Reassessment proposes consultation, not implementation, authority, evidence
// admission or context expansion. No learned competency is inferred here.
export function proposeEngineeringConsultation(attention){
  const events=attention.admitted;
  if(!events.length)return null;
  const contradiction=events.find(e=>e.kind==='contradiction'||e.predictionError>=.7);
  if(contradiction)return {source:'Metacognition',target:'Counterfactual',reason:'prediction-discrepancy',evidenceIds:[contradiction.id]};
  const uncertainty=events.find(e=>e.kind==='uncertainty'||e.confidence<=.4);
  if(uncertainty)return {source:'Metacognition',target:'WorldModel',reason:'uncertainty-reduction',evidenceIds:[uncertainty.id]};
  const novel=events.find(e=>e.novelty>=.8);
  if(novel)return {source:'Metacognition',target:'Memory',reason:'novelty-context-check',evidenceIds:[novel.id]};
  return null;
}
