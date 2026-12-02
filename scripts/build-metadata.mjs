import { createHash } from 'node:crypto';
import { readdir,readFile,lstat } from 'node:fs/promises';
import { join } from 'node:path';
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function buildInventory(root,{exclude=[]}={}){
 const omitted=new Set(exclude),files=[];
 async function walk(rel=''){
  for(const entry of await readdir(join(root,rel),{withFileTypes:true})){
   const path=rel?rel+'/'+entry.name:entry.name;
   if(omitted.has(path))continue;
   if(entry.isDirectory())await walk(path);
   else if(entry.isFile()){
    const bytes=await readFile(join(root,path));
    files.push({path,bytes:bytes.length,sha256:sha256(bytes)});
   }else throw Error('Unsupported build entry: '+path);
  }
 }
 await walk();
 return files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export const inventoryHash=files=>sha256(JSON.stringify(files));
export function buildMetadata({version,revision=null,sourceHash,builtAt}){
 if(!/^\d+\.\d+\.\d+$/.test(version)||!/^[0-9a-f]{64}$/.test(sourceHash)||!Number.isFinite(Date.parse(builtAt)))throw Error('Invalid build metadata');
 if(revision!==null&&!/^[0-9a-f]{40}$/.test(revision))throw Error('Invalid source revision');
 const build_id=version+'-'+sourceHash.slice(0,16);
 return {product:'Pronto POS',version,revision,source_sha256:sourceHash,build_id,built_at:builtAt,provenance:revision?'git-revision-and-content':'content-only'};
}
export function checkInventory(actual,expected){
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Build inventory mismatch');
 return true;
}
