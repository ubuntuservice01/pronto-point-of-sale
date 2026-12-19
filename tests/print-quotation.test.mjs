import test from 'node:test';
import assert from 'node:assert/strict';
import {cartQuotationHTML} from '../src/cart-quotation.js';
import {brandedDocumentHTML} from '../src/supabase-document-branding.js';
import {shopPaymentPanel} from '../src/supabase-shop-ui.js';
import {textDocumentPDF} from '../src/pronto-formal-pdf.js';
const sale={
 shop:'Mercado',branch:'Principal',customer:{name:'Ana & Filhos'},
 cart:[{productId:'a',quantity:2},{productId:'b',quantity:0.5}],
 products:[{id:'a',name:'Leite',unit:'un',stock:4,priceCents:4800},{id:'b',name:'Farinha <kg>',unit:'kg',stock:10,priceCents:5000}],
 discount:'5',fiscal:{settings:{taxRegime:'vat_registered',defaultRateBps:1600,effectiveFrom:'2020-01-01',pricesIncludeVat:true}}
};
test('Quotation uses current prices, fractional units and discount without changing the cart',()=>{
 const before=structuredClone(sale);
 const html=cartQuotationHTML(sale);
 assert.deepEqual(sale,before);
 for(const s of ['Cotação sem valor fiscal','Ana &amp; Filhos','Farinha &lt;kg&gt;','121,00 MT','−5,00 MT','IVA incluído','16,00 MT','116,00 MT','Imprimir / Guardar PDF'])assert.ok(html.includes(s),s);
 assert.doesNotMatch(html,/Factura-recibo|Pagamento confirmado|<kg>/);
 assert.throws(()=>cartQuotationHTML({...sale,cart:[]}),/empty_quote/);
 assert.throws(()=>cartQuotationHTML({...sale,discount:'125'}),/discount_invalid/);
 assert.throws(()=>cartQuotationHTML({...sale,products:[]}),/product_unavailable/);
});
test('Quotations are available before payment in both shop modes, never during an uncertain transaction',()=>{
 for(const compact of [true,false]){
  const markup=opts=>shopPaymentPanel({...sale,compact,method:'cash',...opts});
  assert.match(markup({}),/data-sale-quotation/);
  assert.doesNotMatch(markup({pending:{}}),/data-sale-quotation/);
  assert.doesNotMatch(markup({cart:[]}),/data-sale-quotation/);
 }
});
test('Printed reports support landscape and keep readable dates and amounts',()=>{
 const html=brandedDocumentHTML({landscape:true,title:'Diário',meta:[['Período','2026-12-01 a 2026-12-19'],['Gerado em','2026-12-19 12:15:00']],sections:[{columns:['Data','Valor'],rows:[['2026-12-19','120,00 MT']]}]});
 assert.match(html,/@page\{size:A4 landscape;margin:25.4mm\}/);
 assert.match(html,/<td>19\/12\/2026<\/td><td data-number>120,00 MT/);
 assert.ok(html.includes('01/12/2026 a 19/12/2026')&&html.includes('19/12/2026 12:15:00'));
 assert.match(html,/table-header-group/);
 assert.match(html,/counter\(pages\)/);
});
test('Direct PDF repeats column headings and prints the last record',()=>{
 const rows=Array.from({length:100},(_,n)=>['Produto '+n,'12 400,00 MT']);
 const data=new TextDecoder().decode(textDocumentPDF({title:'Relatório',paragraphs:[{table:{columns:['Artigo','Total'],rows}}]}));
 const count=Number(data.match(/\/Count (\d+)/)[1]);
 assert.ok(count>1);
 assert.equal(data.split(Buffer.from('Artigo').toString('hex')).length-1,count);
 assert.ok(data.includes(Buffer.from('Produto 99').toString('hex')));
});
