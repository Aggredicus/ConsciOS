// Run only against trusted synthetic fixtures, in an operator-provisioned isolated environment.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {reference,witness} from '../../../runtime/nsrs/model.mjs';
import {shadow} from '../../../runtime/nsrs/shadow.mjs';
import {nativeFixtures} from './native-fixtures.mjs';

const worker=fileURLToPath(new URL('../../../runtime/nsrs/native_worker.py',import.meta.url));
const proof=fileURLToPath(new URL('../../../cognition/guardian/nsrs-invariants.lean',import.meta.url));
const flags=process.argv.slice(2);
if(flags.length>1||(flags.length===1&&flags[0]!=='--allow-missing'))throw Error('usage: node verify-native.mjs [--allow-missing]');
const allowMissing=flags.length===1;
const rows=[];
function run(cmd,args,input=''){
  return spawnSync(cmd,args,{input,encoding:'utf8',timeout:15000,maxBuffer:262144,windowsHide:true});
}
for(const backend of ['z3','pysat','ortools','minizinc']){
  for(const fixture of nativeFixtures){
    const p=fixture.problem,expected=reference(p);
    assert.equal(expected.status,fixture.expected,fixture.id);
    if(expected.status==='optimal')assert.equal(expected.objective,fixture.objective);
    const x=run('python3',[worker,backend],JSON.stringify(p));
    assert.ifError(x.error);assert.equal(x.status,0,backend+' '+fixture.id);
    const r=JSON.parse(x.stdout);
    assert.equal(r.backend,backend);assert.equal(r.executionAuthority,false);
    assert.equal(r.problemSha256,shadow('reference',p).problemSha256);
    if(r.status==='unavailable'){
      if(!allowMissing)throw Error(backend+' unavailable');
      rows.push({backend,id:fixture.id,status:'unavailable'});continue;
    }
    if(backend==='pysat'&&!fixture.boolean){
      assert.equal(r.status,'unknown');assert.equal(r.reason,'boolean-domains-required');
      rows.push({backend,id:fixture.id,status:'unsupported-as-expected'});continue;
    }
    if(expected.status==='unsat')assert.equal(r.status,'unsat');
    else {
      const optimizing=backend==='ortools'||backend==='minizinc';
      assert.equal(r.status,optimizing&&expected.status==='optimal'?'optimal':'sat');
      assert.equal(witness(p,r.assignment),true);
      if(optimizing&&expected.status==='optimal')assert.equal(r.objective,expected.objective);
    }
    const a=shadow('check',{problem:p,result:r});
    assert.equal(a.result.referenceCorroborated,true);
    rows.push({backend,id:fixture.id,status:'passed',packageVersion:r.packageVersion});
  }
}
const lean=run('lean',[proof]);
let leanStatus='passed';
if(lean.error?.code==='ENOENT'&&allowMissing)leanStatus='unavailable';
else {assert.ifError(lean.error);assert.equal(lean.status,0,lean.stderr||lean.stdout);}
const complete=leanStatus==='passed'&&rows.every(r=>r.status!=='unavailable');
console.log(JSON.stringify({kind:'nsrs-native-differential-fixtures',complete,lean:leanStatus,rows},null,2));
if(!complete)process.exitCode=2;
