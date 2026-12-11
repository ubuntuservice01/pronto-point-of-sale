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
