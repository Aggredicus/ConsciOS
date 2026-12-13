#!/usr/bin/env node
import {mkdir,readFile,readdir,rm,stat,writeFile,copyFile,rename,lstat} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DEFAULT_OUTPUT='_site';
export const DEFAULT_MAX_BYTES=192000;
const MINIFY_ABOVE_BYTES=96000; // Optimization trigger, not a release ceiling.
const MAX_INITIAL_BYTES=26000;
const ENTRY='local/workbench/index.html';
const OUTPUT_MARKER='.conscios-pages-output';
const RESERVED_OUTPUT_ROOTS=new Set(['.git','.github','local','runtime','genome','agents','audits','governance','observer','scripts','interfaces','cognition','development','state','artifacts','schemas','phenotype','tools','live','encounter','ci']);

function args(argv){
  const out={output:DEFAULT_OUTPUT,maxBytes:DEFAULT_MAX_BYTES};
  for(let i=0;i<argv.length;i++){
    if(argv[i]==='--output')out.output=argv[++i];
    else if(argv[i]==='--max-bytes')out.maxBytes=Number(argv[++i]);
    else if(argv[i]==='--no-limit')out.maxBytes=Infinity;
    else if(argv[i]==='--assessment')out.assessment=true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if(!out.output)throw new Error('--output requires a path');
  if(!(out.maxBytes>0))throw new Error('--max-bytes must be positive');
  return out;
}
function localSpec(spec){return spec.startsWith('./')||spec.startsWith('../')}
function normalized(rel){return path.posix.normalize(rel.replaceAll('\\','/'))}
// Restrict the transitive publication closure to browser runtime assets.
export function assertPublishablePath(rel){
  if(typeof rel!=='string'||rel!==normalized(rel)||! /^(local\/workbench\/|runtime\/models\/)/.test(rel)||rel.split('/').some(p=>!p||p.startsWith('.'))||! /\.(mjs|js|html|css|svg|webmanifest)$/.test(rel))throw Error('Unexpected deployment source: '+rel);
  return rel;
}
async function inspectPath(full,{missing=false}={}){
  const relative=path.relative(root,full);
  if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Path must stay below repository root');
  let current=root,info;
  for(const part of relative.split(path.sep)){
    current=path.join(current,part);
    try{info=await lstat(current)}catch(e){if(missing&&e.code==='ENOENT')return null;throw e}
    if(info.isSymbolicLink())throw Error('Symlink not permitted in deployment path: '+current);
    if(current!==full&&!info.isDirectory())throw Error('Non-directory deployment ancestor');
  }
  return info;
}
async function sourceFile(rel){
  const src=path.join(root,assertPublishablePath(rel));
  if(!(await inspectPath(src)).isFile())throw Error('Expected regular deployment source');
  return src;
}
async function prepareOutput(outRoot){
  const info=await inspectPath(outRoot,{missing:true});
  if(info){
    if(!info.isDirectory())throw Error('Output must be a directory');
    const names=await readdir(outRoot);
    if(names.length){
      if(!names.includes(OUTPUT_MARKER))throw Error('Refusing to replace nonempty unmarked output directory; choose a new output or move the old build');
      const marker=await inspectPath(path.join(outRoot,OUTPUT_MARKER));
      if(!marker.isFile()||marker.size!==0)throw Error('Invalid generated-output marker');
    }
    await rm(outRoot,{recursive:true,force:true});
  }
  await mkdir(outRoot,{recursive:true});
  await writeFile(path.join(outRoot,OUTPUT_MARKER),'',{flag:'wx'});
}
async function ensureCopy(rel,outRoot){
  const src=await sourceFile(rel),dst=path.join(outRoot,rel);
  await mkdir(path.dirname(dst),{recursive:true});await copyFile(src,dst);
}
function staticSpecs(source){
  return [...source.matchAll(/(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(match=>match[1]);
}
function dynamicSpecs(source){
  return [...source.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match=>match[1]);
}
function assetSpecs(source){
  return [...source.matchAll(/new\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)].map(match=>match[1]);
}
async function visitModule(rel,outRoot,seen){
  rel=normalized(rel);if(seen.has(rel))return;seen.add(rel);
  const source=await readFile(await sourceFile(rel),'utf8');await ensureCopy(rel,outRoot);
  const base=path.posix.dirname(rel);
  for(const spec of new Set([...staticSpecs(source),...dynamicSpecs(source),...assetSpecs(source)])){
    if(!localSpec(spec))continue;
    await visitModule(normalized(path.posix.join(base,spec)),outRoot,seen);
  }
}
async function visitEager(rel,eager){
  rel=normalized(rel);if(eager.has(rel))return;eager.add(rel);
  const source=await readFile(await sourceFile(rel),'utf8'),base=path.posix.dirname(rel);
  for(const spec of staticSpecs(source)){
    if(localSpec(spec))await visitEager(normalized(path.posix.join(base,spec)),eager);
  }
}
async function dirSize(dir){
  let total=0;
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const p=path.join(dir,entry.name);total+=entry.isDirectory()?await dirSize(p):(await stat(p)).size;
  }
  return total;
}
function redirectHtml(){
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=./local/workbench/"><title>ConsciOS</title></head><body><a href="./local/workbench/">Open ConsciOS</a></body></html>';
}
export async function buildPagesSite({output=DEFAULT_OUTPUT,maxBytes=DEFAULT_MAX_BYTES,assessment=false}={}){
  const outRoot=path.resolve(root,output);
  if(outRoot===root||!outRoot.startsWith(root+path.sep))throw new Error('output must stay inside repository');
  const outputRelative=path.relative(root,outRoot).split(path.sep).join('/');
  // Exact existing CI destination only; generated marker and symlink checks still apply.
  if(outputRelative!=='artifacts/pages-smoke'&&RESERVED_OUTPUT_ROOTS.has(outputRelative.split('/')[0]))throw Error('Output overlaps reserved repository paths');
  if(!(maxBytes>0)||typeof assessment!=='boolean')throw Error('Invalid build policy');
  await prepareOutput(outRoot);
  const html=await readFile(await sourceFile(ENTRY),'utf8');
  await ensureCopy(ENTRY,outRoot);
  const seen=new Set(),initialFiles=new Set([ENTRY]),entryModules=[];
  for(const match of html.matchAll(/\b(?:src|href)=["']([^"'#?]+)["']/g)){
    const spec=match[1];if(!localSpec(spec))continue;
    const rel=normalized(path.posix.join(path.posix.dirname(ENTRY),spec));initialFiles.add(rel);
    if(/\.m?js$/.test(rel)){entryModules.push(rel);await visitModule(rel,outRoot,seen)}
    else {
      await ensureCopy(rel,outRoot);
      if(rel.endsWith('.webmanifest')){
        const manifest=JSON.parse(await readFile(await sourceFile(rel),'utf8'));
        for(const icon of manifest.icons??[]){
          if(!/^\.\/icon-(192|512)\.svg$/.test(icon.src))throw Error('Unexpected manifest asset');
          await ensureCopy(normalized(path.posix.join(path.posix.dirname(rel),icon.src)),outRoot);
        }
      }
    }
  }
  for(const rel of entryModules)await visitEager(rel,initialFiles);
  await writeFile(path.join(outRoot,'index.html'),redirectHtml(),'utf8');
  await writeFile(path.join(outRoot,'.nojekyll'),'','utf8');
  const rawBytes=await dirSize(outRoot);
  // Preserve lightweight output even with the larger total ceiling.
  // Optimize the emitted copy without changing source or removing diagnostics.
  const eagerSize=async()=>{let n=0;for(const rel of initialFiles)n+=(await stat(path.join(outRoot,rel))).size;return n};
  let optimized=false,splitOptimized=false;
  if(assessment||rawBytes>MINIFY_ABOVE_BYTES||rawBytes>maxBytes||await eagerSize()>MAX_INITIAL_BYTES){
    const modules=[...seen].filter(rel=>rel.endsWith('.mjs')).sort();
    if(!modules.length)throw Error('No JavaScript modules available for footprint optimization');
    const version='0.25.12';
    if(process.platform==='win32')throw Error('Oversize Pages optimization requires a Linux/macOS Node+npm build host (Windows: use WSL).');
    execFileSync('npm',['exec','--yes','--package=esbuild@'+version,'--','esbuild',...modules,
      '--format=esm','--target=es2022','--minify','--legal-comments=inline',
      '--charset=utf8','--out-extension:.js=.mjs','--outbase='+root,'--outdir='+outRoot,'--log-level=warning'],
      {cwd:root,stdio:'inherit',timeout:120000});
    // CSS has no external dependencies in this compact shell. Minify only the emitted copy.
    const css=path.join(outRoot,'local/workbench/app.css');
    execFileSync('npm',['exec','--yes','--package=esbuild@'+version,'--','esbuild',css,'--minify','--legal-comments=inline','--outfile='+css,'--allow-overwrite','--log-level=warning'],{cwd:root,stdio:'inherit',timeout:120000});
    optimized=true;
    // If independent module minification is insufficient, use split ESM
    // packaging. Source modules remain unchanged. Preserve every lazy entry
    // and worker URL, and keep all generated chunks beside the app.
    if(!assessment&&(await dirSize(outRoot)>maxBytes||await eagerSize()>MAX_INITIAL_BYTES)){
      const entries=new Set(entryModules);
      for(const rel of modules){
        const source=await readFile(path.join(root,rel),'utf8');
        const base=path.posix.dirname(rel);
        for(const spec of [...dynamicSpecs(source),...assetSpecs(source)]){
          if(!localSpec(spec))continue;
          const target=normalized(path.posix.join(base,spec));
          if(!target.startsWith('local/workbench/')||!target.endsWith('.mjs'))throw Error('Split optimizer cannot relocate entry '+target);
          entries.add(target);
        }
        if(source.includes('import.meta.url')&&(!rel.startsWith('local/workbench/')||!assetSpecs(source).length))throw Error('Unreviewed import.meta.url relocation: '+rel);
      }
      const temp=path.join(outRoot,'.split-build'),meta=path.join(temp,'meta.json');
      await mkdir(temp,{recursive:true});
      execFileSync('npm',['exec','--yes','--package=esbuild@'+version,'--','esbuild',...[...entries].sort(),
        '--bundle','--splitting','--platform=browser','--format=esm','--target=es2022','--minify','--legal-comments=inline','--charset=utf8',
        '--external:https://*','--external:http://*','--out-extension:.js=.mjs','--outbase='+root,'--outdir='+temp,
        '--chunk-names=local/workbench/chunk-[hash]','--entry-names=[dir]/[name]','--metafile='+meta,'--log-level=warning'],
        {cwd:root,stdio:'inherit',timeout:120000});
      const metadata=JSON.parse(await readFile(meta,'utf8')),outputs=new Map();
      for(const [key,value] of Object.entries(metadata.outputs)){
        const absolute=path.resolve(root,key),rel=normalized(path.relative(temp,absolute));
        if(!rel.startsWith('local/workbench/')||!rel.endsWith('.mjs'))throw Error('Unexpected split output '+rel);
        outputs.set(rel,value);
      }
      for(const entry of entries)if(!outputs.has(entry))throw Error('Missing split entry '+entry);
      // Account for all eager imports in the emitted graph (not just the app).
      const eager=new Set();
      function visit(rel){
        if(eager.has(rel))return;eager.add(rel);
        const record=outputs.get(rel);if(!record)throw Error('Missing eager output '+rel);
        for(const dep of record.imports??[]){
          if(dep.external)continue;
          const target=normalized(path.relative(temp,path.resolve(root,dep.path)));
          if(!outputs.has(target))throw Error('Unresolved split dependency '+dep.path);
          if(dep.kind==='import-statement')visit(target);
        }
      }
      for(const entry of entryModules)visit(entry);
      for(const rel of modules)await rm(path.join(outRoot,rel));
      for(const rel of outputs.keys()){
        const dst=path.join(outRoot,rel);await mkdir(path.dirname(dst),{recursive:true});await rename(path.join(temp,rel),dst);
      }
      await rm(temp,{recursive:true,force:true});
      for(const rel of modules)initialFiles.delete(rel);
      for(const rel of eager)initialFiles.add(rel);
      splitOptimized=true;
    }
  }
  const totalBytes=await dirSize(outRoot);
  const files=[];
  async function walk(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const p=path.join(dir,entry.name);
      if(entry.isDirectory())await walk(p);
      else files.push({path:path.relative(outRoot,p).replaceAll('\\','/'),bytes:(await stat(p)).size});
    }
  }
  await walk(outRoot);files.sort((a,b)=>b.bytes-a.bytes);
  const forbidden=files.filter(file=>/(?:^|\/)(?:workbench\.mjs|notebook-engine\.mjs|execution-providers\.mjs|context-selector\.mjs|conversation-test\.mjs|conscios-ui\.css)$/.test(file.path));
  if(forbidden.length)throw new Error(`Compact Pages closure pulled legacy UI code: ${forbidden.map(file=>file.path).join(', ')}`);
  const initialBytes=files.filter(file=>initialFiles.has(file.path)).reduce((sum,file)=>sum+file.bytes,0);
  if(initialBytes>MAX_INITIAL_BYTES)throw new Error(`Initial app shell ${initialBytes} bytes exceeds budget ${MAX_INITIAL_BYTES}`);
  const report={format:'conscios-pages-footprint/v1',rawBytes,optimized,optimizer:splitOptimized?'esbuild@0.25.12 split ESM':optimized?'esbuild@0.25.12':null,totalBytes,maxBytes:Number.isFinite(maxBytes)?maxBytes:null,initialBytes,maxInitialBytes:MAX_INITIAL_BYTES,fileCount:files.length,files};
  report.profile=assessment?'performance-assessment':'legacy-release';
  report.sizeTargets={total:DEFAULT_MAX_BYTES,initial:MAX_INITIAL_BYTES,totalExceeded:totalBytes>DEFAULT_MAX_BYTES,initialExceeded:initialBytes>MAX_INITIAL_BYTES};
  report.releaseApproval=false; // A build receipt is never a performance or security acceptance decision.
  if(!assessment&&totalBytes>maxBytes)throw new Error(`Pages footprint ${totalBytes} bytes exceeds budget ${maxBytes}`);
  return report;
}
if(path.resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
  console.log(JSON.stringify(await buildPagesSite(args(process.argv.slice(2))),null,2));
}
