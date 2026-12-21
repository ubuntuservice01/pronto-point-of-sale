import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryDocument} from '../src/software-memory-format.js';
import {textDocumentPDF} from '../src/pronto-formal-pdf.js';
import {fiscalDocumentPrintHTML} from '../src/supabase-fiscal-ui.js';
const r={title:'Memória descritiva',revision:1,published_revision:1,state:'published',created_at:'2026-12-02T12:00:00Z',body:'IDENTIFICAÇÃO\n\n1. Finalidade\nTexto da revisão original.\n\nComponente — Função\nCliente web: Interface.\nServidor: Validação.\n\n2. Segurança\nSem certificação.'};
test('memory keeps original content and revision, generates index and closed grids',()=>{
 const doc=memoryDocument(r),table=doc.paragraphs.find(p=>p.table);
 assert.deepEqual(table.table.rows,[['Cliente web','Interface.'],['Servidor','Validação.']]);
 assert.ok(doc.paragraphs.includes('Texto da revisão original.'));
 assert.ok(doc.paragraphs.some(p=>p.text==='ÍNDICE GERAL'));
 assert.throws(()=>memoryDocument({...r,state:'draft'}));
 assert.equal(doc.cover.organisation,'Ubuntu Service, Lda.');
 assert.equal(doc.cover.recipient,'Autoridade Tributária de Moçambique');
 assert.equal(doc.signature,true);
 const pdf=new TextDecoder().decode(textDocumentPDF(doc));
 assert.match(pdf,/\/Count 4/);assert.match(pdf,/ re f/);assert.match(pdf,/ l S/);
});
test('fiscal print contains closed party, line and total tables; retains non-fiscal warning',()=>{
 const doc={document_type:'FR',preview:true,document_date:'2026-12-10',seller_snapshot:{name:'Emitente & Filhos'},customer_snapshot:{name:'Cliente'},payment_snapshot:{method:'cash',amount_cents:11600},lines_snapshot:[{description:'Artigo',qty:1,unit_net_price_cents:10000,net_cents:10000,vat_cents:1600,rate_bps:1600,total_cents:11600}],net_cents:10000,vat_cents:1600,total_cents:11600};
 const html=fiscalDocumentPrintHTML(doc);
 assert.match(html,/SEM VALOR FISCAL/);assert.match(html,/Emitente &amp; Filhos/);
 assert.match(html,/class="fiscal-parties"/);assert.match(html,/class="fiscal-lines"/);
 assert.match(html,/Resumo e totais/);assert.equal((html.match(/<tr class="fiscal-blank"/g)||[]).length,5);
 const rc=fiscalDocumentPrintHTML({...doc,document_type:'RC',original_document_number:'FT-01'});
 assert.match(rc,/FT-01/);assert.match(rc,/Não representa uma nova venda nem novo IVA/);
});
