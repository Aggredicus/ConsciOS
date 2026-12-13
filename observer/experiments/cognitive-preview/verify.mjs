import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {runPreview,runRecurrencePreview} from '../../../runtime/cognitive-preview.mjs';
import {buildPreview} from '../../../scripts/build-cognitive-preview.mjs';

const a={text:'A human supplied a neutral observation.',novelty:.95,goalRelevance:.95,predictionError:.9,urgency:.9};
const b={text:'A second neutral observation.',novelty:.35,goalRelevance:.55,predictionError:.2,urgency:.2};
const results={};
for(const p of ['raw','diverse','soft']){
  const report=runPreview([a,b],p);
  assert.equal(report.stages.length,11);
  assert.equal(report.state.workspace.length,2);
  assert.equal(report.modelInvoked,false);
  assert.equal(report.persistentMemory,false);
  assert.equal(report.externalActionExecution,false);
  assert.equal(report.state.guardian.decision,'allow');
  assert.ok(report.state.traceRoot);
  assert.ok(Number.isFinite(report.elapsedMs)&&report.elapsedMs>=0);
  results[p]=report.state.workspace.map(x=>x.causalParents[0]);
}
assert.ok(results.raw.every(x=>x.endsWith('preview-1')));
assert.ok(results.diverse.some(x=>x.endsWith('preview-2')));
assert.throws(()=>runPreview([]),/1–8/);
assert.throws(()=>runPreview([a],'unknown'),/Unknown/);
assert.throws(()=>runPreview([{...a,novelty:NaN}]),/Invalid/);
assert.throws(()=>runPreview([{...a,text:'x'.repeat(1001)}]),/1000/);
assert.throws(()=>runPreview(Array(9).fill(a)),/1–8/);
const lab=runRecurrencePreview();
const recurrent=lab.cycles.cycle3Recurrent,stateless=lab.cycles.cycle3Stateless;
assert.deepEqual(recurrent.inputObservations,stateless.inputObservations);
assert.notEqual(recurrent.workspace.winnerObservationId,stateless.workspace.winnerObservationId);
assert.equal(lab.physicalTelemetry,false);
assert.equal(lab.causalAuthority,'none');

const artifact=readFileSync('local/cognitive-preview/standalone.html','utf8');
assert.equal(artifact,buildPreview(),'downloadable demo is not an exact reproduction from current source');
const embedded=artifact.split('<script>')[1].split('</script>')[0].split('const {runPreview,runRecurrencePreview}=load')[0];
const bundle=runInNewContext(embedded+"\nload('runtime/cognitive-preview.mjs')",{structuredClone,performance});
const direct=runPreview([a,b],'diverse'),bundled=bundle.runPreview([a,b],'diverse');
assert.equal(JSON.stringify(bundled.state),JSON.stringify(direct.state),'bundled scheduler diverges from direct ESM execution');
assert.equal(JSON.stringify(bundle.runRecurrencePreview()),JSON.stringify(lab));
console.log('Cognitive preview: direct Node execution and bundled parity passed; workspace roots '+JSON.stringify(results));

const requested=process.env.CONSCIOS_BROWSER_BINARY;
const candidates=requested?[requested]:['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'];
const chrome=candidates.find(x=>existsSync(x));
if(!chrome){
  console.log('Browser smoke BLOCKED: no installed Chromium/Chrome found; no browser pass claimed.');
  if(requested||process.argv.includes('--browser-required'))throw new Error('Browser required but unavailable');
}else{
  const dir=mkdtempSync(join(tmpdir(),'conscios-preview-'));
  try{
    const smoke=artifact.replace('</body>',`<script>
      const receipt=document.createElement('output');receipt.id='browser-smoke-receipt';
      try{
        document.getElementById('run').click();
        if(!document.getElementById('status').textContent.includes('Execution failed'))throw Error('Empty input was not rejected');
        document.getElementById('example').click();document.getElementById('run').click();
        if(document.querySelectorAll('#stages li').length!==11)throw Error('Eleven stages not rendered');
        if(document.getElementById('download').disabled)throw Error('Execution export unavailable');
        const trace=JSON.parse(document.getElementById('trace').textContent);
        if(trace.modelInvoked!==false||trace.state.guardian.decision!=='allow'||!trace.state.traceRoot)throw Error('Incorrect evidence');
        document.getElementById('recurrence').click();
        const lab=JSON.parse(document.getElementById('recurrenceResult').textContent);
        if(!lab.identicalFinalInput||lab.recurrent.winner===lab.stateless.winner)throw Error('Recurrence control failed');
        receipt.textContent='PASS eleven stages and recurrence, invalid-input rejection and evidence rendering';
      }catch(e){receipt.textContent='FAIL '+e.message}
      document.body.append(receipt);
    </script></body>`);
    const file=join(dir,'smoke.html');writeFileSync(file,smoke);
    // Trusted local HTML only. Isolated temporary browser profile, no network destinations.
    const output=execFileSync(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--user-data-dir='+join(dir,'profile'),'--dump-dom','file://'+file],{timeout:30000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe'],encoding:'utf8'});
    assert.match(output,/<output id="browser-smoke-receipt">PASS eleven stages and recurrence, invalid-input rejection and evidence rendering<\/output>/,'actual Chromium DOM smoke failed');
    console.log('Cognitive preview: actual Chromium DOM smoke passed; '+execFileSync(chrome,['--version'],{encoding:'utf8'}).trim());
  }finally{rmSync(dir,{recursive:true,force:true})}
}

await import('./verify-neural.mjs');
// Actual model execution in CI is a separate, fail-closed test, not a fixture pass.
if(process.env.GITHUB_ACTIONS==='true'||process.argv.includes('--real-model'))await import('./e2e-neural.mjs');
