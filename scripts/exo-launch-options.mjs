// Explicit launch configuration; no inferred hardware compatibility.
export function resolveExoLaunch({platform,connectOnly=false,backend,namespace,endpoint,forceSetup=false,skipSetup=false}={}){
 if(forceSetup&&skipSetup)throw Error('--setup and --no-setup cannot be combined');
 if(connectOnly&&(backend!==undefined||namespace!==undefined||forceSetup))throw Error('Connect-only does not change backend, cluster name or installation');
 if(!connectOnly&&endpoint!==undefined)throw Error('--endpoint is only for --connect-only');
 if(backend!==undefined&&!['metal','cpu','cuda12','cuda13'].includes(backend))throw Error('Backend must be metal, cpu, cuda12 or cuda13');
 if(!connectOnly&&platform!=='linux'&&platform!=='darwin')throw Error('Run native exo on Linux or macOS; on Windows use WSL2 or --connect-only');
 const chosen=backend??(platform==='darwin'?'metal':'cpu');
 if(!connectOnly&&(platform==='darwin'?chosen!=='metal':chosen==='metal'))throw Error('Selected backend is incompatible with the host OS');
 if(backend!==undefined&&skipSetup)throw Error('Explicit backend requires dependency setup; omit --no-setup');
 if(namespace!==undefined&&!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(namespace))throw Error('Cluster name must be 1–64 letters, digits, dots, underscores or hyphens');
 let target=null;
 if(endpoint!==undefined){
  const u=new URL(endpoint);
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Use an explicit trusted http(s) exo origin, without credentials, path or query');
  target=u.origin;
 }
 return {extra:{metal:'mlx',cpu:'mlx-cpu',cuda12:'mlx-cuda12',cuda13:'mlx-cuda13'}[chosen],explicitBackend:backend!==undefined,cuda:chosen.startsWith('cuda'),namespace:namespace??null,endpoint:target};
}
