// A bounded, fresh-context arithmetic probe. Expected values never enter inference.
export function createMathProbe(random=()=>crypto.getRandomValues(new Uint32Array(1))[0]){
 const pick=(n)=>{const x=random();if(!Number.isInteger(x)||x<0||x>0xffffffff)throw Error('Invalid probe entropy');return x%n};
 const a=12+pick(78),b=11+pick(69),c=3+pick(97),m=7+pick(23);
 const product=a*b,dividend=product+c,quotient=Math.floor(dividend/m),remainder=dividend%m;
 return {format:'conscios-math-probe/v1',operands:{a,b,c,m},expected:{product,dividend,quotient,remainder},prompt:`Calculate (${a} * ${b} + ${c}) % ${m}. Show your work by giving the multiplication product, dividend after addition, integer quotient and remainder. Return only a JSON object with exactly these keys: product, dividend, quotient, remainder. All values must be integers.`};
}
export function scoreMathProbe(challenge,raw){
 const keys=['product','dividend','quotient','remainder'];
 const text=String(raw??'').trim();
 let parsed=null;
 if(text.length<=6000){try{parsed=JSON.parse(text.replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i,'$1'))}catch{}}
 // Require each key exactly once (JSON.parse otherwise silently accepts duplicates).
 const valid=!!parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.keys(parsed).length===4&&keys.every(k=>Object.hasOwn(parsed,k)&&Number.isSafeInteger(parsed[k]))&&
 keys.every(k=>(text.match(new RegExp('"'+k+'"\\s*:','g'))||[]).length===1);
 const checks=Object.fromEntries(keys.map(k=>[k,valid&&parsed[k]===challenge.expected[k]]));
 const identity=valid&&parsed.dividend===parsed.quotient*challenge.operands.m+parsed.remainder&&parsed.remainder>=0&&parsed.remainder<challenge.operands.m;
 return {parseable:valid,checks,divisionIdentity:identity,answerCorrect:checks.remainder,allStepsCorrect:identity&&keys.every(k=>checks[k])};
}
export async function runMathProbe({provider,challenge=createMathProbe(),requestId,inputTokens=1024,outputTokens=256}){
 const input={requestId,requestingModule:'Expression',inferenceType:'conversation',contextManifest:[],causalSourceIds:[],conversationMessages:[{role:'user',content:challenge.prompt}],maxResponseUnits:Math.min(256,outputTokens),maxInputTokens:Math.min(1024,inputTokens),expectedEpistemicStatus:'inference',hiddenContextPolicy:'none'};
 const result=await provider.infer(input,{onText:()=>{}});
 const raw=String(result.content?.text??result.content?.result??'');
 const status=result.status??'error';
 return {format:challenge.format,requestId,challenge,status,provider:result.provider??provider.provenance?.()??null,timing:result.timing??null,raw:raw.slice(0,6000),truncated:raw.length>6000,score:status==='ok'&&raw.length<=6000?scoreMathProbe(challenge,raw):null};
}
