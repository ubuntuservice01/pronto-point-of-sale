import { mkdir, copyFile, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { buildInventory, inventoryHash, buildMetadata } from './build-metadata.mjs';
const pkg=JSON.parse(await readFile('package.json','utf8'));
let revision=null;
// Only claim a revision when Git is present and the tracked source is clean.
// The content fingerprint remains available for builders without Git.
try{
 const dirty=execFileSync('git',['status','--porcelain','--untracked-files=normal','--','src','public','index.html','scripts','package.json'],{encoding:'utf8'}).trim();
 const git=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(!dirty&&/^[a-f0-9]{40}$/.test(git))revision=git;
}catch{}
await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await copyFile('index.html','dist/index.html');
await cp('src','dist/src',{recursive:true});
await cp('public','dist',{recursive:true});
const sourceHash=inventoryHash(await buildInventory('dist'));
const metadata=buildMetadata({version:pkg.version,revision,sourceHash,builtAt:new Date().toISOString()});
await writeFile('dist/src/software-build.js','export const SOFTWARE_BUILD=Object.freeze('+JSON.stringify(metadata)+');\n');
const sw=await readFile('dist/sw.js','utf8');
if(!sw.includes("const CACHE='pronto-pos-v160';"))throw Error('Unexpected service worker cache template');
await writeFile('dist/sw.js',sw.replace("const CACHE='pronto-pos-v160';","const CACHE="+JSON.stringify('pronto-pos-'+metadata.build_id)+";"));
const manifest={format:'pronto-build-manifest-v1',...metadata,files:await buildInventory('dist')};
await writeFile('dist/build-manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log('Pronto POS: static build ready in dist/ — '+metadata.build_id);
