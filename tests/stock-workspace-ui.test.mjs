import test from 'node:test';
import assert from 'node:assert/strict';
import {productStockState,inventoryBatchState,renderInventoryResults,renderInventoryView} from '../src/supabase-inventory-ui.js';
const p={id:'p',name:'Óleo <Premium>',code:'P1',category:'Alimentação',unit:'l',priceCents:2500,stock:3,minStock:5,active:true,revision:1};
const inventory={products:[p],today:'2026-12-03',batches:[{productId:'p',lot:'B2',qty:1,expiry:'2027-01-01'},{productId:'p',lot:'B1',qty:2,expiry:'2026-12-01'}],movements:[{productId:'p',kind:'adjust',delta:-1,reason:'Contagem',date:'2026-12-02'}],suggestions:[]};
test('stock states and accent-insensitive search',()=>{
 assert.equal(productStockState(p).label,'Stock baixo');assert.equal(productStockState({...p,stock:0}).label,'Esgotado');
 assert.equal(productStockState({...p,active:false}).label,'Inactivo');
 assert.match(renderInventoryResults(inventory,'oleo'),/Óleo &lt;Premium&gt;/);
});
test('batch state preserves pharmacy expiry on current date and excludes empty lots',()=>{
 const batch={qty:1,expiry:inventory.today};
 assert.equal(inventoryBatchState(batch,inventory.today).label,'Vence hoje');
 assert.equal(inventoryBatchState(batch,inventory.today,{businessType:'pharmacy'}).label,'Vencido');
 assert.equal(inventoryBatchState({...batch,qty:0},inventory.today).label,'Sem saldo');
 assert.equal(inventoryBatchState({...batch,expiry:null},inventory.today,{businessType:'pharmacy'}).tone,'warning');
});
test('product profile retains audited operations and sorts expired lots first',()=>{
 const html=renderInventoryView({view:'inventory',inventory,role:'owner',selectedProductId:'p'});
 assert.match(html,/Stock registado/);assert.match(html,/Movimentos deste produto/);
 assert.match(html,/data-shop-form="inventory_adjust"/);assert.match(html,/data-shop-form="product_update"/);
 assert.ok(html.indexOf('<strong>B1</strong>')<html.indexOf('<strong>B2</strong>'));
 const stock=renderInventoryView({view:'inventory',inventory,role:'stock',selectedProductId:'p'});
 assert.doesNotMatch(stock,/data-shop-form="product_update"/);
});
