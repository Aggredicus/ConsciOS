// Native workspace salience rehearsal. Observer-owned, stateless, no live imports or external models.
// Feature order: novelty, goal relevance, prediction error, urgency.
function rng(seed){let s=seed>>>0;return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296}}

function model(h,seed){if(!Number.isInteger(h)||h<0||h>64)throw Error('invalid width');const r=rng(seed);return {h,w:Array.from({length:h?6*h+1:5},()=> (r()-.5)*.5)}}

function forward(m,x){if(!Array.isArray(x)||x.length!==4||x.some(v=>!Number.isFinite(v)||v<0||v>1))throw Error('invalid features');const {h,w}=m;let z=w[w.length-1],a=[];if(h){for(let j=0;j<h;j++){let t=w[j*5+4];for(let k=0;k<4;k++)t+=w[j*5+k]*x[k];a.push(Math.max(0,t));z+=w[5*h+j]*a[j]}}else{for(let k=0;k<4;k++)z+=w[k]*x[k]}return {p:1/(1+Math.exp(-z)),a,z}}

function gradient(m,x,y){if(y!==0&&y!==1)throw Error('invalid label');const {p,a}=forward(m,x),{h,w}=m,d=p-y,g=Array(w.length).fill(0);g[g.length-1]=d;if(h){for(let j=0;j<h;j++){g[5*h+j]=d*a[j];const q=a[j]>0?d*w[5*h+j]:0;for(let k=0;k<4;k++)g[j*5+k]=q*x[k];g[j*5+4]=q}}else{for(let k=0;k<4;k++)g[k]=d*x[k]}return g}

function fixture(seed,n){const r=rng(seed);return Array.from({length:n},()=>{const x=Array.from({length:4},r);const [novelty,relevance,error,urgency]=x;return {x,y:Number(Math.max(Math.min(novelty,error),Math.min(relevance,urgency))>.6)}})}

function train(m,data,seed){const r=rng(seed);for(let epoch=0;epoch<100;epoch++){const ids=data.map((_,i)=>i);for(let i=ids.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]]}for(const i of ids){const {x,y}=data[i],g=gradient(m,x,y);for(let j=0;j<g.length;j++)m.w[j]-=.035*g[j]}}if(m.w.some(v=>!Number.isFinite(v)))throw Error('nonfinite weights');return m}

function metrics(score,data){let correct=0,brier=0,rank=0,pairs=0;const ps=data.map(({x,y})=>{const p=score(x);if(!Number.isFinite(p)||p<0||p>1)throw Error('invalid prediction');correct+=Number(Number(p>=.5)===y);brier+=(p-y)**2;return p});for(let i=0;i<data.length;i+=2){if(data[i].y===data[i+1].y)continue;pairs++;const delta=(ps[i]-ps[i+1])*(data[i].y-data[i+1].y);rank+=delta>0?1:delta===0?.5:0}return {accuracy:correct/data.length,brier:brier/data.length,pairRanking:pairs?rank/pairs:null,pairs}}

function verify(){const x=[.17,.31,.63,.83],y=1;let maxError=0;for(const h of [0,8]){const m=model(h,51),g=gradient(m,x,y),loss=()=>{const z=forward(m,x).z;return Math.max(z,0)-y*z+Math.log1p(Math.exp(-Math.abs(z)))};for(let i=0;i<g.length;i++){const v=m.w[i],e=1e-5;m.w[i]=v+e;const hi=loss();m.w[i]=v-e;const lo=loss();m.w[i]=v;maxError=Math.max(maxError,Math.abs((hi-lo)/(2*e)-g[i]))}}if(maxError>1e-6)throw Error('gradient check failed');let invalid=false;try{forward(model(8,1),[1,2,3,4])}catch{invalid=true}if(!invalid)throw Error('input bounds failed');return {maxGradientError:maxError,invalidInputRejected:invalid}}

function experiment(){const checks=verify(),runs=[];for(const seed of [17,29,43]){const training=fixture(seed,1000),heldout=fixture(seed+10000,800);const linear=train(model(0,seed+20000),training,seed+30000),native=train(model(12,seed+20000),training,seed+30000);runs.push({seed,positiveRate:heldout.reduce((s,d)=>s+d.y,0)/heldout.length,linear:metrics(x=>forward(linear,x).p,heldout),native:metrics(x=>forward(native,x).p,heldout),equalWeightIllustration:metrics(x=>x.reduce((s,v)=>s+v,0)/4,heldout)})}return {scope:'synthetic, shadow-only; not runtime or competency evidence',checks,runs}}

export {model,forward,gradient,fixture,train,metrics,verify,experiment};
