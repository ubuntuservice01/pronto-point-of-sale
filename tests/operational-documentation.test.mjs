import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {memoryDocument} from '../src/software-memory-format.js';
import {textDocumentPDF} from '../src/pronto-formal-pdf.js';
import {renderTaxAuthority,taxRequestDocument} from '../src/tax-authority.js';
import {renderFiscalWorkbench,renderFiscalInterchange} from '../src/supabase-fiscal-ui.js';

const read=path=>readFileSync(new URL('../docs/'+path,import.meta.url),'utf8');
const obsolete=/para apreciação|avaliação (da|pela) AT|para avaliação|antes da homologação|homologação (pela AT )?pendente|até (à )?(aprovação|avaliação)|aprovação do software|funcionalidades ainda em avaliação|preparação para a AT|a ser (validado|apresentado)/i;

test('Memória descritiva uses the published identification once, with the Maputo publication date',()=>{
 const [title,body]=read('fiscal/MEMORIA-DESCRITIVA.md').trim().slice(2).split(/\n\n(?=IDENTIFICAÇÃO)/);
 assert.equal(title,'Memória descritiva');
 assert.ok(read('sql/pronto_software_memory_publication.sql').includes("'published','"+title+"',$memory$"+body+'$memory$'));
 const doc=memoryDocument({state:'published',title,body,revision:2,published_revision:2,created_at:'2026-12-19T22:30:00Z'});
 assert.match(doc.subtitle,/Revisão 2 · 20\/12\/2026/);
 assert.deepEqual(doc.paragraphs[0].table.rows[0],['Produto','Pronto POS']);
 assert.equal(JSON.stringify(doc).split('MD-PPOS-001').length,2);
 assert.doesNotMatch(JSON.stringify(doc),obsolete);
 assert.ok(doc.paragraphs.some(p=>p.table?.columns[0]==='Tipo documental'&&p.table.rows.length===5));
 assert.ok(textDocumentPDF(doc).length>0);
});

test('Both manual collections and installation texts use the same operational instructions',()=>{
 for(const [doc,seed,count] of [
  ['MANUAL-TECNICO-FUNCIONAL','pronto_software_manual_publication',20],
  ['MANUAL-PROCEDIMENTOS-FISCAIS-CONTABILISTICOS','pronto_fiscal_procedure_manual',12]
 ]){
  const source=read('fiscal/'+doc+'.md'),sql=read('sql/'+seed+'.sql');
  assert.doesNotMatch(source,obsolete);
  assert.doesNotMatch(sql,obsolete);
  const chapters=source.trim().split(/^## \d+\. /m).slice(1);
  assert.equal(chapters.length,count);
  for(const chapter of chapters){
   const [title,...lines]=chapter.trim().split('\n');
   const body=lines.filter(s=>!s.startsWith('**Destinatários:**')).join('\n').trim();
   assert.ok(sql.includes("'"+title.replaceAll("'","''")+"'"),title);
   assert.ok(sql.includes(body.replaceAll("'","''")),title);
  }
 }
});

test('A merchant request is separate from software documentation, company access and internal XML',()=>{
 const html=renderTaxAuthority({grant:{role:'owner',name:'Loja'}});
 assert.doesNotMatch(html,obsolete);
 assert.match(html,/Pedido de autorização do contribuinte/);
 assert.match(html,/sem validade fiscal/i);
 const request=JSON.stringify(taxRequestDocument({},true));
 assert.doesNotMatch(request,obsolete);
 assert.match(request,/solicitar autorização para utilizar/);
 assert.match(renderFiscalWorkbench({workbench:{issuance_enabled:false}}),/Emissão oficial bloqueada para esta empresa/);
 assert.match(renderFiscalWorkbench({workbench:{issuance_enabled:true}}),/Emissão autorizada/);
 const interchange=renderFiscalInterchange({});
 assert.doesNotMatch(interchange,obsolete);
 assert.match(interchange,/Não o submeta à AT como SAF-T/);
});
