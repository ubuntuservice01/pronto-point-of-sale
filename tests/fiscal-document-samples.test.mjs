import test from 'node:test';
import assert from 'node:assert/strict';
import {SAMPLE_TYPES,sampleDocument,sampleDocumentPDF,samplePDFModel,samplePrintHTML} from '../src/fiscal-document-samples.js';
import {renderTaxAuthority} from '../src/tax-authority.js';
const text=b=>new TextDecoder().decode(b);
const hex=s=>Array.from(s,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
test('all six examples remain synthetic, balanced, and marked without official numbering',()=>{
 assert.equal(SAMPLE_TYPES.length,6);
 for(const [type] of SAMPLE_TYPES){
  const d=sampleDocument(type);
  assert.equal(d.preview,true);assert.equal(d.demonstrative,true);assert.equal(d.document_number,undefined);
  assert.match(d.example_reference,/DEMO/);assert.doesNotMatch(d.seller_snapshot.nuit,/\d{9}/);
  assert.equal(d.total_cents,d.lines_snapshot.reduce((n,l)=>n+l.total_cents,0));
  assert.equal(d.net_cents+d.vat_cents,d.total_cents);
  assert.ok(d.lines_snapshot.every(l=>l.net_cents+l.vat_cents===l.total_cents));
  const html=samplePrintHTML(type);assert.match(html,/SEM VALIDADE FISCAL/);assert.match(html,/@page\{size:A4;margin:25\.4mm\}/);
  const model=samplePDFModel(type);assert.equal(model.watermark,'SEM VALIDADE FISCAL');
  const lines=model.paragraphs.find(p=>p.table?.columns.length===8).table;
  assert.equal(lines.rows.length,6);assert.ok(lines.rows.every(r=>r.length===8));
  const pdf=text(sampleDocumentPDF(type));
  assert.match(pdf,/^%PDF-1\.4/);assert.match(pdf,/\/Count 1\b/);assert.ok(pdf.includes(hex('SEM VALIDADE FISCAL')));
  assert.ok((pdf.match(/ l S/g)||[]).length>=42);
 }
 assert.throws(()=>sampleDocument('invalid'));
});
test('receipt settles example invoice without new VAT; notes preserve references and reasons',()=>{
 const ft=sampleDocument('FT'),fr=sampleDocument('FR'),rc=sampleDocument('RC');
 assert.equal(ft.total_cents,156600);assert.equal(ft.payment_snapshot.amount_cents,0);
 assert.equal(fr.payment_snapshot.amount_cents,fr.total_cents);
 assert.equal(rc.original_document_number,ft.example_reference);
 assert.equal(rc.total_cents,ft.total_cents);assert.equal(rc.vat_cents,0);assert.equal(rc.payment_snapshot.settlement_only,true);assert.equal(rc.net_cents,rc.total_cents);
 for(const type of ['NC','ND']){const d=sampleDocument(type);assert.equal(d.original_document_number,ft.example_reference);assert.ok(d.correction_reason);}
 assert.match(samplePrintHTML('COMPRA'),/Não é factura do fornecedor/);
});
test('tax workspace lists preview and PDF download for every example, not for cashier',()=>{
 const html=renderTaxAuthority({grant:{role:'owner',name:'A'},today:'2026-12-10'});
 for(const [type] of SAMPLE_TYPES)assert.equal((html.match(new RegExp('data-tax-sample="'+type+'"','g'))||[]).length,2);
 assert.equal(renderTaxAuthority({grant:{role:'cashier'}}),'');
});

test('invoice and adjustment specimens reproduce the computer-processing mention without pretending certification',()=>{
 for(const type of ['FT','FR','NC','ND']){
  const html=samplePrintHTML(type),model=samplePDFModel(type);
  assert.match(html,/Menção prevista: Processada por computador/);
  assert.ok(model.paragraphs.some(p=>typeof p==='string'&&p.includes('Processada por computador')));
  assert.ok(text(sampleDocumentPDF(type)).includes(hex('Processada por computador')));
  assert.match(html,/SEM VALIDADE FISCAL/);
 }
});
