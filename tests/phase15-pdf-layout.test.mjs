import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleDocumentPDF,samplePDFModel,SAMPLE_TYPES} from '../src/fiscal-document-samples.js';
import {textDocumentPDF} from '../src/pronto-formal-pdf.js';
const dec=b=>new TextDecoder().decode(b);
const hex=s=>Buffer.from(s,'latin1').toString('hex');
test('specimen header and amounts stay intact; currency is declared once for item grid',()=>{
 for(const [type] of SAMPLE_TYPES){
  const doc=samplePDFModel(type),grid=doc.paragraphs.find(p=>p.table?.columns.length===8).table;
  assert.match(doc.paragraphs[0],/Valores em MT/);
  assert.ok(grid.rows.every(row=>row.slice(2).every(v=>!v.endsWith(' MT'))));
  const pdf=dec(sampleDocumentPDF(type));
  assert.ok(pdf.includes('<'+hex('Qtd.')+'> Tj'));assert.ok(pdf.includes('<'+hex('Taxa')+'> Tj'));
  assert.match(pdf,/\/Count 1\b/);
 }
 const pdf=dec(sampleDocumentPDF('FT'));
 assert.ok(pdf.includes('<'+hex('1 160,00')+'> Tj'));
 assert.ok(pdf.includes('<'+hex('1 000,00')+'> Tj'));
});
test('wide letters are wrapped by glyph widths rather than character count',()=>{
 const pdf=dec(textDocumentPDF({title:'Teste',paragraphs:['W'.repeat(100),'M'.repeat(90)]}));
 const texts=[...pdf.matchAll(/\/F1 12 Tf [^\n]+ <([a-f0-9]+)> Tj/g)].map(m=>Buffer.from(m[1],'hex').toString('latin1'));
 assert.ok(texts.filter(s=>/^W+$/.test(s)).length>1);
 assert.equal(texts.filter(s=>/^W+$/.test(s)).join(''),'W'.repeat(100));
 assert.ok(texts.filter(s=>/^W+$/.test(s)).every(s=>s.length*11.328<=425.28));
});
