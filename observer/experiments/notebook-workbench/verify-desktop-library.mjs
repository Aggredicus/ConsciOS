import assert from 'node:assert/strict';
import {DESKTOP_MODELS,estimateDesktopFit} from '../../../local/workbench/desktop-library.mjs';
assert.equal(DESKTOP_MODELS.length,8);
assert.equal(new Set(DESKTOP_MODELS.map(m=>m.search)).size,8);
for(const m of DESKTOP_MODELS){assert.match(m.repo,/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);assert.ok(m.weightGB>0);assert.ok(estimateDesktopFit(m.weightGB,128).estimatedGiB<128)}
assert.equal(estimateDesktopFit(77.62,64).classification,'over estimate');
assert.equal(estimateDesktopFit(77.62,104).classification,'tight estimate');
assert.equal(estimateDesktopFit(22.29,128).classification,'within estimate');
assert.equal(estimateDesktopFit(77.62,128).remainingGiB,128-(77.62*1e9/2**30*1.25+16));
for(const args of [[-1,128],[10,16,16],[NaN,128],[10,0]])assert.throws(()=>estimateDesktopFit(...args));
console.log('Desktop library memory estimation contracts passed: 8 published artifacts; no hardware or model execution claimed.');
