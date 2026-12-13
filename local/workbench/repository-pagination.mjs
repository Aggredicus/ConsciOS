export const api=url=>fetch(url,{headers:{Accept:'application/vnd.github+json'}}).then(async r=>{if(!r.ok)throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0,120)}`);return r.json()});
// GitHub returns at most 100 public repositories per request. Follow all pages,
// de-duplicate IDs, and never report a failed or interrupted scan as complete.
export async function fetchPublicRepositories(owner,{fetchPage=api,onProgress=()=>{},isCurrent=()=>true}={}){
  if(!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner))throw Error('Enter a valid GitHub username.');
  const seen=new Map();let page=1;
  while(isCurrent()){
    const rows=await fetchPage(`https://api.github.com/users/${encodeURIComponent(owner)}/repos?type=owner&sort=full_name&direction=asc&per_page=100&page=${page}`);
    if(!isCurrent())throw Error('Repository scan superseded.');
    if(!Array.isArray(rows)||rows.length>100)throw Error('Unexpected repository response.');
    let added=0;
    for(const row of rows){
      if(!row||!Number.isSafeInteger(row.id)||typeof row.full_name!=='string')throw Error('Invalid repository record.');
      if(!seen.has(row.id))added++;
      seen.set(row.id,row);
    }
    onProgress(seen.size,page);
    if(rows.length<100)return [...seen.values()];
    if(!added)throw Error('Pagination returned a repeated page; repository scan incomplete.');
    page++;
  }
  throw Error('Repository scan superseded.');
}

