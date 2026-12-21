import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sha256,buildInventory,inventoryHash,buildMetadata,checkInventory} from '../scripts/build-metadata.mjs';
import {mountSoftwareVersion,shortSoftwareVersion,softwareVersionLabel,softwareVersionEvidence} from '../src/software-version.js';
import {renderFiscalSettings} from '../src/supabase-fiscal-ui.js';
const hash=sha256('abc');
test('support presents only the commercial version, while fiscal exports keep build evidence',()=>{
 const build=buildMetadata({version:'1.2.3',revision:'a'.repeat(40),sourceHash:hash,builtAt:'2026-12-21T00:00:00Z'});
 const footer={};
 mountSoftwareVersion({querySelector:id=>id==='#pronto-software-version'?footer:null},build);
 assert.equal(footer.textContent,'Pronto POS v1.2.3');
 assert.equal(footer.title,undefined);
 assert.ok(softwareVersionLabel(build).includes(build.build_id));
 assert.equal(softwareVersionEvidence(build).source_sha256,hash);
});
test('fiscal settings display the short version without a technical identification panel',()=>{
 const page=renderFiscalSettings();
 assert.ok(page.includes(shortSoftwareVersion()));
 assert.doesNotMatch(page,/Revisão Git|Compilação UTC|compilação não identificada|SHA-256 dos conteúdos/);
});
test('known SHA-256 vector',()=>assert.equal(hash,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
test('source-only version does not claim a build',()=>{assert.match(softwareVersionLabel(),/compilação não identificada/);assert.equal(softwareVersionEvidence().revision,null);});
test('build identity is stable for same content; unknown revision remains null',()=>{const a=buildMetadata({version:'0.13.0',sourceHash:hash,builtAt:'2026-12-02T00:00:00Z'}),b=buildMetadata({version:'0.13.0',sourceHash:hash,builtAt:'2026-12-02T01:00:00Z'});assert.equal(a.build_id,b.build_id);assert.equal(a.provenance,'content-only');assert.throws(()=>buildMetadata({version:'0.13.0',revision:'fake',sourceHash:hash,builtAt:'2026-12-02T00:00:00Z'}));});
test('inventory detects modified, missing and extra files',async()=>{const root=await mkdtemp(join(tmpdir(),'pronto-build-'));try{await mkdir(join(root,'src'));await writeFile(join(root,'src/a.js'),'abc');const a=await buildInventory(root);assert.equal(checkInventory(a,a),true);await writeFile(join(root,'src/a.js'),'abd');const b=await buildInventory(root);assert.notEqual(inventoryHash(a),inventoryHash(b));assert.throws(()=>checkInventory(b,a));await rm(join(root,'src/a.js'));assert.throws(()=>checkInventory([],a));await writeFile(join(root,'src/a.js'),'abc');await writeFile(join(root,'extra'),'x');const extra=await buildInventory(root);assert.throws(()=>checkInventory(extra,a));}finally{await rm(root,{recursive:true,force:true});}});
