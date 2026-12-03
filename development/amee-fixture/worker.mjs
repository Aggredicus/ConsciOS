#!/usr/bin/env node
// Deterministic synthetic worker. No actual model or benchmark is invoked.
let input='',size=0;
for await(const chunk of process.stdin){
  size+=chunk.length;
  if(size>8*1024*1024)throw new Error('Input exceeds fixture limit');
  input+=chunk.toString('utf8');
}
const job=JSON.parse(input);
if(job.mode!=='fixture-simulation')throw new Error('Fixture jobs only');
const file=job.assignedPaths.find(p=>p.path.endsWith('.mjs')&&p.baseSha256!==null);
const original=file&&job.files.find(f=>f.path===file.path&&f.sha256===file.baseSha256);
const changes=original?[{path:file.path,baseSha256:file.baseSha256,text:original.text+'\n// AMEE synthetic worker proposal; not a model-generated change.\n'}]:[];
process.stdout.write(JSON.stringify({version:1,jobId:job.jobId,role:job.role,sourceCommit:job.sourceCommit,changes,summary:'Synthetic fixture; no acceptance tests or model inference performed.'})+'\n');
