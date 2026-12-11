import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyReceiptHTML,legacyReportHTML,openLegacyDocument} from '../src/legacy-document-print.js';
const money=n=>String(n)+' MT';
const sale={id:'local-123456',tenantId:'business-a',syncStatus:'pending',customerId:'c',method:'cash',lines:[{name:'<script>Exemplo</script>',quantity:2,unit:'un',price:50,total:100}],subtotal:100,discount:0,total:100,received:120,change:20,payments:[{method:'cash',amount:100}]};
test('legacy provisional receipt uses A4 grid, never a fiscal invoice, and rejects a different tenant',()=>{
 const opts={sale,tenantId:'business-a',tenantName:'Loja',customerName:'Cliente',money,methodLabel:m=>m};
 const html=legacyReceiptHTML(opts);
 assert.match(html,/VENDA PROVISÓRIA — NÃO CONFIRMADA/);
 assert.match(html,/SEM VALIDADE FISCAL/);assert.match(html,/Aguarda sincronização/);
 assert.match(html,/@page\{size:A4;margin:25\.4mm\}/);
 assert.match(html,/th,td\{border:1px solid/);
 assert.match(html,/&lt;script&gt;Exemplo/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/100 MT/);assert.match(html,/20 MT/);
 assert.throws(()=>legacyReceiptHTML({...opts,tenantId:'business-b'}));
});
test('legacy report preserves indicators and marks the document non-fiscal',()=>{
 const html=legacyReportHTML({report:{net:100,refundTotal:10,purchasesTotal:20,expensesTotal:30,estimatedGrossMargin:40,costedSales:1,transactions:2},tenantName:'Loja',from:'2026-12-01',to:'2026-12-11',money});
 assert.match(html,/Relatório de gestão não fiscal/);assert.match(html,/2026-12-01 — 2026-12-11/);
 for(const v of [100,10,20,30,40])assert.ok(html.includes(v+' MT'));
 assert.match(html,/1\/2/);
});
test('print popup is blocked gracefully, detached from opener and contains a print action',()=>{
 assert.equal(openLegacyDocument('',{win:{open:()=>null}}),false);
 let written='';const popup={opener:{},document:{open(){},write(s){written=s;},close(){}}};
 assert.equal(openLegacyDocument('<html><head></head><body>example</body></html>',{win:{open:()=>popup}}),true);
 assert.equal(popup.opener,null);assert.match(written,/window\.print\(\)/);assert.match(written,/@media print/);
});
