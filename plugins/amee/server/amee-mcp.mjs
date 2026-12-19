// Local-only launcher. AMEE_REPO_ROOT is set by the human operator.
// The root must contain a reviewed ConsciOS checkout. No download or install.
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=process.env.AMEE_REPO_ROOT;
if(!root||!path.isAbsolute(root)){console.error('Set AMEE_REPO_ROOT to your trusted ConsciOS checkout.');process.exit(2)}
const script=path.join(root,'scripts','amee-mcp.mjs');
const result=spawnSync(process.execPath,[script,root],{stdio:'inherit',shell:false});
if(result.error){console.error('ConsciOS server failed to start.');process.exit(2)}
process.exit(result.status??2);
