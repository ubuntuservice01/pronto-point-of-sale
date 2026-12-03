import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFinanceSnapshot,renderFinanceView,supplierFinancialSummary} from '../src/supabase-finance-ui.js';
test('supplier totals from server and history by ID, not name',()=>{
 const finance=normalizeFinanceSnapshot({suppliers:[{id:'a',name:'Mesmo nome',purchase_count:250,purchase_total_cents:900000,payable_balance_cents:120000,open_purchase_count:8},{id:'b',name:'Mesmo nome'}],purchases:[{id:'p',supplier_id:'a',supplier:'Nome antigo',document_number:'CORRECT',total_cents:1000,balance_cents:500},{id:'q',supplier_id:'b',supplier:'Mesmo nome',document_number:'WRONG'},{id:'r',supplier:'Mesmo nome',document_number:'UNLINKED'}],expenses:[],schedules:[]});
 assert.deepEqual(supplierFinancialSummary(finance.suppliers[0]),{purchaseCount:250,purchaseTotal:900000,payableBalance:120000,openPurchaseCount:8});
 const html=renderFinanceView({view:'suppliers',finance,supplierId:'a'});
 assert.match(html,/CORRECT/);assert.doesNotMatch(html,/WRONG|UNLINKED/);assert.match(html,/250/);
 assert.match(renderFinanceView({view:'suppliers',finance,supplierId:'b'}),/Totais indisponíveis/);
});
