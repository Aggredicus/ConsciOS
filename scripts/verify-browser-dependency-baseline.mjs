// Explicit candidate preflight. No installation, network access, or release authorization.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
export const BASELINE=Object.freeze({platform:'linux',arch:'x64',osId:'ubuntu',osVersion:'24.04',nodeMajor:22,playwright:'1.66.0',playwrightCore:'1.66.0'});
export function assessBaseline(observed){
 const differences=Object.keys(BASELINE).filter(k=>observed?.[k]!==BASELINE[k]);
 return {passed:differences.length===0,differences};
}
export function parseOsRelease(text){
 const fields={};
 for(const line of text.split(/\r?\n/)){
  const m=/^(ID|VERSION_ID)=(?:"([^"]*)"|([A-Za-z0-9._-]+))$/.exec(line);
  if(m){if(Object.hasOwn(fields,m[1]))throw Error('Duplicate OS metadata');fields[m[1]]=m[2]??m[3]}
 }
 return {osId:fields.ID??null,osVersion:fields.VERSION_ID??null};
}
async function main(){
 const os=parseOsRelease(readFileSync('/etc/os-release','utf8'));
 const observed={platform:process.platform,arch:process.arch,...os,nodeMajor:Number(process.versions.node.split('.')[0]),
  playwright:require('playwright/package.json').version,playwrightCore:require('playwright-core/package.json').version};
 const assessment=assessBaseline(observed);
 console.log('BROWSER_DEPENDENCY_BASELINE '+JSON.stringify({expected:BASELINE,observed,node:process.versions.node,assessment}));
 if(!assessment.passed)throw Error('Browser dependency baseline mismatch: '+assessment.differences.join(', '));
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true,timeout:30000});
 try{
  const page=await browser.newPage();
  await page.setContent('<main>conscios-browser-preflight</main>',{timeout:10000});
  if(await page.locator('main').textContent()!=='conscios-browser-preflight'||await page.evaluate(()=>17+25)!==42)throw Error('Chromium evaluation failed');
  console.log('BROWSER_DEPENDENCY_SMOKE '+JSON.stringify({passed:true,browser:browser.version(),actualBrowser:true,releaseAuthorized:false}));
 }finally{await browser.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
