import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTaxAuthority,normalizeTaxRequest,taxRequestDocument} from '../src/tax-authority.js';
import {textDocumentPDF} from '../src/pronto-formal-pdf.js';
import {shopNavigation,canOpenShopView,shopNavigationChoices} from '../src/shop-navigation.js';
import {brandedDocumentHTML} from '../src/supabase-document-branding.js';
const input={company:'Empresa Demonstração, Lda.',nuit:'012345678',address:'Lichinga',office:'Direcção da Área Fiscal',representative:'Ana José',position:'Gerente',responsible:'Ana José',place:'Lichinga',date:'2026-12-10'};
test('tax request validates fields and never asserts certification',()=>{
 assert.deepEqual(normalizeTaxRequest(input),input);
 assert.throws(()=>normalizeTaxRequest({...input,nuit:'123'}));
 assert.throws(()=>normalizeTaxRequest({...input,date:'2026-02-30'}));
 assert.match(JSON.stringify(taxRequestDocument(input)),/012345678/);
 assert.doesNotMatch(JSON.stringify(taxRequestDocument(input)),/certificado|cumpre todos os requisitos/i);
 assert.doesNotMatch(JSON.stringify(taxRequestDocument(input,true)),/012345678/);
});
test('PDF includes A4, closed frame and valid xref offsets',()=>{
 const s=new TextDecoder().decode(textDocumentPDF(taxRequestDocument(input)));
 assert.match(s,/^%PDF-1\.4/);assert.match(s,/\/MediaBox \[0 0 595.28 841.89\]/);assert.match(s,/ re S/);
 const offset=Number(s.match(/startxref\n(\d+)/)[1]);assert.equal(s.slice(offset,offset+4),'xref');
 s.slice(offset).split('\n').filter(x=>/^\d{10} 00000 n/.test(x)).forEach((r,i)=>assert.ok(s.slice(Number(r.slice(0,10))).startsWith((i+1)+' 0 obj')));
});
test('tax workspace is role scoped and excluded from server preferences',()=>{
 for(const role of ['owner','manager','finance'])assert.ok(shopNavigation(role,'retail',[]).some(([id])=>id==='tax_authority'));
 for(const role of ['cashier','stock'])assert.equal(canOpenShopView('tax_authority',role),false);
 assert.ok(!shopNavigationChoices('owner','retail').some(([id])=>id==='tax_authority'));
 assert.equal(renderTaxAuthority({grant:{role:'cashier'}}),'');
 const html=renderTaxAuthority({grant:{role:'owner',name:'<script>x</script>'},branding:{nuit:input.nuit},today:input.date});
 assert.match(html,/012345678/);assert.doesNotMatch(html,/<script>/);
});
test('A4 reports use symmetric margins and a fully closed grid',()=>{
 const html=brandedDocumentHTML({title:'Extracto',sections:[{columns:['Descrição','Total'],rows:[['A','10 MT']]}],summary:[['Total','10 MT']]});
 assert.match(html,/@page\{size:A4;margin:25\.4mm\}/);assert.match(html,/th,td\{border:1px solid/);assert.match(html,/<table class="document-summary">/);
});
