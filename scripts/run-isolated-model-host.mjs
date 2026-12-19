import {createServer as httpServer} from 'node:http';
import {createServer as httpsServer} from 'node:https';
import {readFile,realpath,stat,mkdtemp,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPagesSite} from './build-pages-site.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const headers=Object.freeze({'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'credentialless','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
export const isolationHeaders=headers;
export async function prepareIsolatedSite(){
 const root=await mkdtemp(path.join(repo,'.isolated-site-'));
 try{
  const report=await buildPagesSite({output:path.relative(repo,root)});
  // Static hosting platforms supporting _headers can publish these same files.
  const rules='/*\n'+Object.entries(headers).map(([k,v])=>'  '+k+': '+v+'\n').join('');
  await writeFile(path.join(root,'_headers'),rules);
  return {root,report,cleanup:()=>rm(root,{recursive:true,force:true})};
 }catch(e){await rm(root,{recursive:true,force:true});throw e}
}
export async function createIsolatedHost({site,isolated=true,tls=null}={}){
 const root=await realpath(site.root);
 const allowed=new Map(site.report.files.filter(f=>/\.(html|mjs|js|css|webmanifest|svg|png)$/.test(f.path)).map(f=>['/'+f.path,f]));
 const files=new Map();
 // Read only builder-approved files; freeze content before accepting requests.
 for(const [url,f] of allowed){
  const full=path.resolve(root,f.path),actual=await realpath(full);
  if(!actual.startsWith(root+path.sep)||!(await stat(actual)).isFile())throw Error('Invalid deployment file');
  const bytes=await readFile(actual);
  if(bytes.length!==f.bytes)throw Error('Deployment file changed: '+f.path);
  files.set(url,bytes);
 }
 const handler=(req,res)=>{
  const base=isolated?headers:{'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{...base,Allow:'GET, HEAD'});return res.end()}
  let key;try{key=new URL(req.url,'http://localhost').pathname}catch{res.writeHead(400,base);return res.end()}
  if(key.endsWith('/'))key+='index.html';
  const bytes=files.get(key);
  if(!bytes){res.writeHead(404,base);return res.end('Not found')}
  const type=key.endsWith('.html')?'text/html':key.endsWith('.css')?'text/css':key.endsWith('.webmanifest')?'application/manifest+json':key.endsWith('.svg')?'image/svg+xml':key.endsWith('.png')?'image/png':'text/javascript';
  res.writeHead(200,{...base,'Content-Type':type.startsWith('image/')?type:type+'; charset=utf-8','Content-Length':bytes.length,'Cache-Control':'public, max-age=600'});
  res.end(req.method==='HEAD'?undefined:bytes);
 };
 return tls?httpsServer(tls,handler):httpServer(handler);
}
async function main(){
 const argv=process.argv.slice(2),arg=n=>argv.find(x=>x.startsWith(n+'='))?.slice(n.length+1);
 if(argv.some(x=>x!=='--export'&&!/^--(host|port|cert|key)=/.test(x)))throw Error('Use --export or --host=127.0.0.1 --port=8443 --cert=PATH --key=PATH');
 const host=arg('--host')||'127.0.0.1',port=Number(arg('--port')||8443),cert=arg('--cert'),key=arg('--key');
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
 if(Boolean(cert)!==Boolean(key))throw Error('TLS certificate and key must be supplied together');
 if(!argv.includes('--export')&&!['127.0.0.1','::1','localhost'].includes(host)&&!cert)throw Error('Non-loopback requires operator-supplied trusted TLS; no insecure LAN mode');
 const site=await prepareIsolatedSite();
 if(argv.includes('--export')){console.log('Static deployment directory: '+site.root+'\nDeploy to an HTTPS static host that honors _headers. GitHub Pages does not.');return}
 try{
 const tls=cert?{cert:await readFile(cert),key:await readFile(key)}:null;
 const server=await createIsolatedHost({site,tls});
 await new Promise((ok,no)=>{server.once('error',no);server.listen(port,host,ok)});
 const address=host.includes(':')?'['+host+']':host;
 console.log('ConsciOS isolated model host: '+(tls?'https':'http')+'://'+address+':'+port+'/local/workbench/?provider=browser');
 console.log('Only generated static files are served. On a phone, the certificate must be trusted and match the address.');
 const stop=()=>server.close(()=>site.cleanup().catch(e=>{console.error(e);process.exitCode=1}));
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 }catch(e){await site.cleanup();throw e}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
