import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTaxDossier} from '../src/tax-dossier.js';
import {taxRequestDocument,renderTaxAuthority} from '../src/tax-authority.js';
import {buildZIP} from '../src/pronto-zip.js';
const decode=b=>new TextDecoder().decode(b);
const memory={title:'Memória descritiva',revision:2,published_revision:2,state:'published',created_at:'2026-12-02T12:00:00Z',body:'1. Finalidade\nDescrição técnica.'};
const manual=(key,position)=>({chapter_key:key,position,revision:3,published_revision:3,state:'published',title:'Capítulo '+key,audience:'Comerciante',body:'Instruções de utilização.',created_at:memory.created_at});
const manuals=[manual('general',1),manual('pf_intro',21)];
const request=taxRequestDocument({company:'Empresa Teste',nuit:'012345678',address:'Lichinga',office:'DAF',representative:'Ana',position:'Gerente',responsible:'Ana',place:'Lichinga',date:'2026-12-10'});
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};
function unpack(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),entries=new Map(),offsets=new Map();let i=0;
 while(v.getUint32(i,true)===0x04034b50){
  const crc=v.getUint32(i+14,true),size=v.getUint32(i+18,true),nl=v.getUint16(i+26,true),extra=v.getUint16(i+28,true);
  const name=decode(bytes.slice(i+30,i+30+nl)),start=i+30+nl+extra,data=bytes.slice(start,start+size);
  assert.equal(v.getUint16(i+8,true),0);assert.equal(crc32(data),crc);assert.ok(!entries.has(name));
  offsets.set(name,i);entries.set(name,data);i=start+size;
 }
 const centralStart=i;let count=0;
 while(v.getUint32(i,true)===0x02014b50){
  const n=v.getUint16(i+28,true),e=v.getUint16(i+30,true),c=v.getUint16(i+32,true),name=decode(bytes.slice(i+46,i+46+n));
  assert.equal(v.getUint32(i+42,true),offsets.get(name));assert.equal(v.getUint32(i+16,true),crc32(entries.get(name)));count++;i+=46+n+e+c;
 }
 assert.equal(v.getUint32(i,true),0x06054b50);assert.equal(v.getUint16(i+10,true),count);assert.equal(v.getUint32(i+16,true),centralStart);assert.equal(count,entries.size);assert.equal(i+22,bytes.length);
 return entries;
}
test('dossier contains exactly ten valid PDFs, index, both manual collections and six examples',()=>{
 const e=unpack(buildTaxDossier({requestDocument:request,memory,manuals}));
 assert.equal(e.size,11);assert.ok(e.has('01-Requerimento-preenchido.pdf'));assert.ok(e.has('02-Memoria-descritiva-r2.pdf'));
 assert.ok(e.has('03-Manual-tecnico-e-funcional.pdf'));assert.ok(e.has('04-Manual-de-procedimentos-fiscais.pdf'));
 for(const [name,bytes] of e)if(name.endsWith('.pdf')){assert.match(decode(bytes),/^%PDF-1\.4/);assert.match(decode(bytes),/%%EOF/);}
 const specimens=[...e].filter(([name])=>name.startsWith('Exemplares/'));assert.equal(specimens.length,6);
 const marker=Array.from('SEM VALIDADE FISCAL',s=>s.charCodeAt(0).toString(16).padStart(2,'0')).join('');
 for(const [,bytes] of specimens)assert.ok(decode(bytes).includes(marker));
 const readme=decode(e.get('00-LEIA-ME.txt'));assert.match(readme,/revisão publicada 2/);assert.match(readme,/pf_intro — revisão 3/);
});
test('blank request, missing collection, and drafts are handled without partial dossier',()=>{
 const blank=taxRequestDocument({},true);
 assert.ok(unpack(buildTaxDossier({requestDocument:blank,memory,manuals,blank:true})).has('01-Requerimento-em-branco.pdf'));
 for(const bad of [[],[manuals[0]],[manuals[1]],[manuals[0],{...manuals[1],state:'draft'}]])assert.throws(()=>buildTaxDossier({requestDocument:request,memory,manuals:bad}));
 assert.throws(()=>buildTaxDossier({requestDocument:request,memory:{...memory,state:'draft'},manuals}));
 assert.throws(()=>buildTaxDossier({requestDocument:request,memory:{...memory,revision:3},manuals}));
 assert.throws(()=>buildZIP([['../secret','a']]));assert.throws(()=>buildZIP([['a','a'],['a','b']]));
});
test('authorized module displays two dossier actions only for authorized roles',()=>{
 for(const role of ['owner','manager','finance']){
  const html=renderTaxAuthority({grant:{role,name:'Teste'},today:'2026-12-10'});
  assert.match(html,/data-tax-action="dossier"/);assert.match(html,/data-tax-action="dossier-blank"/);
 }
 assert.equal(renderTaxAuthority({grant:{role:'cashier'}}),'');
});
