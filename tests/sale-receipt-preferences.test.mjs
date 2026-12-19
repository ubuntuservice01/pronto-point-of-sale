import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_RECEIPT_PREFERENCES,normalizeSaleReceiptPreferences} from '../src/sale-receipt-preferences.js';
import {savedReceiptPaperOverride,saveReceiptPaperOverride,saveThermalPaperWidth} from '../src/ui/pronto-thermal-paper.js';
import {receiptMarkup,printSaleReceipt} from '../src/ui/pronto-sale-success.js';
import {renderSaleReceiptSettings,sampleSaleReceipt} from '../src/sale-receipt-settings-ui.js';

test('device width survives upgrade and can be reset to the business default',()=>{
 const values=new Map();
 const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 assert.deepEqual(normalizeSaleReceiptPreferences(),DEFAULT_RECEIPT_PREFERENCES);
 assert.equal(saveThermalPaperWidth(58,storage),58);
 assert.equal(savedReceiptPaperOverride(storage),'58');
 assert.equal(saveReceiptPaperOverride('a4',storage),'a4');
 assert.equal(savedReceiptPaperOverride(storage),'a4');
 assert.equal(saveReceiptPaperOverride('',storage),'');
 assert.equal(savedReceiptPaperOverride(storage),'');
 assert.equal(saveReceiptPaperOverride('58',{setItem(){throw Error('storage blocked');}}),'58');
});

test('configured footer and optional logo preserve the operational receipt and sale details',()=>{
 const receipt=sampleSaleReceipt('Café Teste','Balcão');
 const branding={displayName:'Café Teste',footerNote:'Mensagem dos documentos'};
 const html=receiptMarkup(receipt,{branding,logoUrl:'/logo.png',
  receiptPreferences:{paperFormat:'58',showLogo:false,footerNote:'<Volte>\nSempre'}});
 assert.match(html,/&lt;Volte&gt;\nSempre/);
 assert.doesNotMatch(html,/rec(eipt|ibo)-brand-logo|Mensagem dos documentos/);
 assert.match(html,/Troco/);
 assert.match(html,/Total/);
 assert.match(html,/Sempre<\/span><\/footer>/);
 const defaults=receiptMarkup(receipt,{branding,logoUrl:'/logo.png'});
 assert.match(defaults,/pronto-receipt-brand-logo/);
 assert.match(defaults,/Mensagem dos documentos/);
 const settings=renderSaleReceiptSettings({businessName:'Café Teste',branding,
  receiptPreferences:{paperFormat:'a4',showLogo:true,footerNote:''}});
 assert.match(settings,/value="a4" selected/);
 assert.match(settings,/Teste de impressão · Exemplo/);
 assert.match(settings,/data-shop-receipt-test/);
});

test('A4 skips thermal measurement and a new print cleans up the previous print rules',()=>{
 const sections=[],styles=[],listeners=new Set();
 const cls=()=>({add(){},remove(){}});
 const doc={
  createElement(tag){
   const element={classList:cls(),style:{setProperty(){}},remove(){this.removed=true;},
    getBoundingClientRect(){return {height:100};},scrollHeight:100};
   (tag==='style'?styles:sections).push(element);
   return element;
  },
  body:{classList:cls(),append(){}},head:{append(){}}
 };
 const win={addEventListener(e,fn){listeners.add(fn);},removeEventListener(e,fn){listeners.delete(fn);},print(){}};
 const receipt=sampleSaleReceipt('Loja','Filial');
 printSaleReceipt(receipt,{doc,win,paperFormat:'58'});
 const oldCleanup=[...listeners][0];
 printSaleReceipt(receipt,{doc,win,paperFormat:'a4',example:true});
 assert.equal(styles[0].removed,true);
 assert.equal(sections[0].removed,true);
 assert.equal(styles[1].textContent,'@page{size:A4 portrait;margin:25.4mm}');
 assert.match(sections[1].innerHTML,/Teste de impressão · Exemplo/);
 oldCleanup();
 assert.equal(sections[1].removed,undefined);
 assert.equal(listeners.size,1);
 [...listeners][0]();
 assert.equal(sections[1].removed,true);
});

test('A4 uses full article grid without changing thermal receipt markup',()=>{
 const r=sampleSaleReceipt('Loja','Filial');
 const thermal=receiptMarkup(r),a4=receiptMarkup(r,{a4:true});
 assert.match(thermal,/<th>Artigo<\/th><th>Valor<\/th>/);assert.doesNotMatch(thermal,/P\. unitário|não substitui documento fiscal/);
 assert.match(a4,/<th>Descrição<\/th><th>Qtd\.<\/th><th>P\. unitário<\/th><th>Total<\/th>/);
 assert.match(a4,/não substitui documento fiscal/);assert.match(a4,/Troco/);
});

test('Supermercado is opt-in per business, keeps A4 unchanged and previews the thermal sample',()=>{
 const retail=normalizeSaleReceiptPreferences({thermal_layout:'retail',paper_format:'58',show_logo:false,footer_note:'Volte sempre'});
 assert.deepEqual(retail,{layout:'retail',paperFormat:'58',showLogo:false,footerNote:'Volte sempre'});
 for(const raw of [null,{}, {layout:'constructor'},{thermal_layout:'other'}])
  assert.equal(normalizeSaleReceiptPreferences(raw).layout,'standard');
 const settings=renderSaleReceiptSettings({businessName:'Loja',branchName:'Principal',receiptPreferences:retail});
 for(const value of ['value="retail" selected>Supermercado','0,372 kg','0,218 kg','520,22 MT','71,75','Teste de impressão','Sem valor fiscal.'])
  assert.ok(settings.includes(value),value);
 const receipt=sampleSaleReceipt('Loja','Principal');
 const plain=receiptMarkup(receipt,{a4:true,receiptPreferences:{...retail,layout:'standard'}});
 assert.equal(receiptMarkup(receipt,{a4:true,receiptPreferences:retail}),plain);
 assert.doesNotMatch(receiptMarkup(receipt),/receipt-retail|520,22/);
});

test('Retail receipts use the recorded customer and VAT only for matching sales and totals',async()=>{
 const {confirmedSaleReceipt,savedSaleReceipt}=await import('../src/ui/pronto-sale-success.js');
 const sale={id:'a',created_at:'2026-12-19T14:00:00Z',subtotal_cents:12600,discount_cents:1000,total_cents:11600,
  customer_name_snapshot:'Ana & Filhos',net_subtotal_cents:10000,vat_amount_cents:1600,method:'cash'};
 const options={request:{items:[{product_id:'p',quantity:0.5}],allocations:[{method:'cash',amount_cents:11600}],cash_received_cents:12000,discount_cents:1000},
  result:{sale_id:'a',total_cents:11600},products:[{id:'p',name:'Arroz <kg>',unit:'kg',priceCents:25200}],shop:'Loja'};
 const render=receipt=>receiptMarkup(receipt,{receiptPreferences:{layout:'retail',footerNote:'<script>Volte</script>'}});
 const markup=render(confirmedSaleReceipt({...options,storedSale:sale}));
 for(const value of ['Ana &amp; Filhos','Arroz &lt;kg&gt;','0,5 kg','IVA incl.','16,00','116,00 MT','4,00','Troco','&lt;script&gt;Volte'])
  assert.ok(markup.includes(value),value);
 assert.doesNotMatch(markup,/<script>|EXEMPLO|520,22/);
 for(const raw of [undefined,{...sale,id:'b'},{...sale,total_cents:100}]){
  assert.doesNotMatch(render(confirmedSaleReceipt({...options,storedSale:raw})),/Ana|IVA incl\./);
 }
 const reprint=updated=>render(savedSaleReceipt({sale:{...sale,...updated},items:[{snapshot_name:'Arroz',qty:0.5,unit_price_cents:25200,line_total_cents:12600}],
  payments:[{method:'cash',amount_cents:11600}],shop:'Loja'}));
 assert.match(reprint({}),/Ana &amp; Filhos/);
 assert.match(reprint({}),/IVA incl\./);
 assert.doesNotMatch(reprint({}),/Troco|Recebido/);
 for(const incomplete of [{vat_amount_cents:1200},{net_subtotal_cents:null},{vat_amount_cents:null}])
  assert.doesNotMatch(reprint(incomplete),/IVA incl\.|Sem IVA/);
 assert.match(reprint({customer_name_snapshot:null,customer_id:null}),/Cliente ocasional/);
});

test('Supermercado retains split payments and the status of credit and returned sales',()=>{
 const r=sampleSaleReceipt('Loja','Principal');
 const html=receiptMarkup({...r,credit:true,refunded:true,payments:[{name:'M-Pesa',cents:10000},{name:'e-Mola',cents:5000}]},
  {receiptPreferences:{layout:'retail',showLogo:false},logoUrl:'/logo.png'});
 assert.match(html,/M-Pesa.*100,00 MT.*e-Mola.*50,00 MT/);
 assert.match(html,/pagamento pendente/);
 assert.match(html,/Venda devolvida/);
 assert.doesNotMatch(html,/Troco|Recebido|logo\.png/);
});
