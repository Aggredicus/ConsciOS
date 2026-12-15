import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
export const SOURCE_BASELINE='cddf7d11a6bd69dbe2c5b4d3d16f74fb2cb4626b';
export function buildPreview(){
  const modules=new Map();
  function visit(file){
    if(modules.has(file))return;
    if(!/^(runtime|cognition)\/[a-zA-Z0-9_./-]+\.mjs$/.test(file)||file.split('/').includes('..'))throw new Error('Unsupported path '+file);
    let source=readFileSync(path.join(root,file),'utf8'),names=[];
    source=source.replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];\s*$/gm,(_,bindings,spec)=>{
      if(!spec.startsWith('.'))throw new Error('External import not supported');
      const dep=path.posix.normalize(path.posix.join(path.posix.dirname(file),spec));
      visit(dep);
      return 'const {'+bindings+'}=load('+JSON.stringify(dep)+');';
    }).replace(/^export\s+(const|async function|function|let|class)\s+(\w+)/gm,(_,kind,name)=>{names.push(name);return kind+' '+name});
    if(/^\s*(import|export)\b/m.test(source)||/<\/script/i.test(source))throw new Error('Unsupported syntax in '+file);
    modules.set(file,'function(){\n'+source+'\nreturn {'+names.join(',')+'};\n}');
  }
  visit('runtime/cognitive-preview.mjs');
  visit('runtime/model-assisted-preview.mjs');
  visit('runtime/models/preview-model-worker.mjs');
  const bundle='const factories={'+[...modules].map(([k,v])=>JSON.stringify(k)+':'+v).join(',\n')+'};\nconst cache=new Map();\nfunction load(id){if(!cache.has(id)){if(!Object.hasOwn(factories,id))throw new Error("Missing module "+id);cache.set(id,factories[id]());}return cache.get(id);}\n';
  return readFileSync(path.join(root,'local/cognitive-preview/template.html'),'utf8').replace('@@BASE@@',SOURCE_BASELINE).replace('@@BUNDLE@@',()=>bundle+'\nconst MODEL_WORKER_SOURCE='+JSON.stringify(bundle+"\nload('runtime/models/preview-model-worker.mjs').installPreviewModelWorker();").replace(/</g,'\\u003c')+';\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const output=process.argv[2]||'local/cognitive-preview/standalone.html';
  writeFileSync(output,buildPreview());
  console.log('Built '+output);
}
