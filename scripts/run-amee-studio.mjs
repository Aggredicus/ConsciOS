// Local-only operator UI. No remote bridge, CORS, arbitrary shell or file serving.
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {status} from './conscios-control-plane.mjs';
import {tools} from './amee-cognitive-mcp.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const MAX=128*1024;
const names=new Set(tools.map(t=>t.name));
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin'};
export async function startEngineeringStudio({port=8766}={}){
 if(!Number.isInteger(port)||port<0||port>65535||realpathSync(process.cwd())!==realpathSync(root))throw Error('Use reviewed checkout root and a valid local port');
 const initial=status(root);if(initial.dirty)throw Error('Clean reviewed checkout required');
 const token=randomBytes(32).toString('hex'),nonce=randomBytes(16).toString('hex');
 const template=readFileSync(path.join(root,'local/engineering/index.html'),'utf8');
 const page=template.replaceAll('@@NONCE@@',nonce).replace('@@TOKEN@@',JSON.stringify(token)).replace('@@COMMIT@@',JSON.stringify(initial.sourceCommit));
 const equalToken=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)&&timingSafeEqual(Buffer.from(value,'utf8'),Buffer.from(token,'utf8'));
 let origin;
 const server=createServer(async(req,res)=>{
 const reply=(code,data)=>{if(!res.headersSent)res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
 try{
  if(req.headers.host!==new URL(origin).host)return reply(403,{error:'Invalid host'});
  if(req.method==='GET'&&req.url==='/'){
   res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
   return res.end(page);
  }
  if(req.method!=='POST'||req.url!=='/rpc')return reply(404,{error:'Not found'});
  if(req.headers.origin!==origin||!equalToken(req.headers['x-amee-token']))return reply(403,{error:'Local operator request required'});
  if(req.headers['content-type']!=='application/json')return reply(415,{error:'JSON required'});
  const length=Number(req.headers['content-length']);
  if(!Number.isSafeInteger(length)||length<1||length>MAX)return reply(413,{error:'Request exceeds bounded length'});
  const chunks=[];let count=0;
  for await(const chunk of req){count+=chunk.length;if(count>length||count>MAX)return reply(413,{error:'Request exceeds bounded length'});chunks.push(chunk)}
  if(count!==length)return reply(400,{error:'Incomplete request'});
  const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  if(!input||Object.keys(input).length!==2||!names.has(input.name)||!input.args||typeof input.args!=='object'||Array.isArray(input.args))return reply(400,{error:'Unsupported operation'});
  const current=status(root);if(current.dirty||current.sourceCommit!==initial.sourceCommit)return reply(409,{error:'Restart from reviewed exact checkout'});
  const message={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:input.name,arguments:input.args}};
  const raw=execFileSync(process.execPath,['scripts/amee-cognitive-mcp.mjs'],{cwd:root,input:JSON.stringify(message)+'\n',encoding:'utf8',timeout:30000,maxBuffer:256*1024,stdio:['pipe','pipe','pipe']});
  const frame=JSON.parse(raw);if(frame.error||frame.result?.isError)return reply(422,{error:'MCP rejected request; inspect policy, source and input'});
  const result=JSON.parse(frame.result.content[0].text);
  const after=status(root);if(after.dirty||after.sourceCommit!==initial.sourceCommit)return reply(409,{error:'Source changed during request'});
  return reply(200,{result});
 }catch{return reply(400,{error:'Local request rejected'})}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;
 await new Promise((ok,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',ok)});
 origin='http://127.0.0.1:'+server.address().port;
 return {server,origin,sourceCommit:initial.sourceCommit};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);if(args.length>1||args.some(a=>!/^--port=\d+$/.test(a)))throw Error('Usage: node scripts/run-amee-studio.mjs [--port=8766]');
 const instance=await startEngineeringStudio({port:args.length?Number(args[0].slice(7)):8766});
 console.log('ConsciOS local Engineering Studio: '+instance.origin+' (loopback only)');
}
