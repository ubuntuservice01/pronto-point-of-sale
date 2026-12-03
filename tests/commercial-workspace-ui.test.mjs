import test from 'node:test';
import assert from 'node:assert/strict';
import {expenseCategorySummary,renderFinanceView} from '../src/supabase-finance-ui.js';
const finance={suppliers:[{id:'s',name:'Fornecedor <A>',phone:'84',address:'Lichinga',active:true}],
 purchases:[{id:'p',supplier:'Fornecedor <A>',balance:5000,total:10000,documentNumber:'F-1'}],
 expenses:[{label:'Água',category:'Energia',amount:2000,date:'2026-12-03T10:00:00Z'},{label:'Luz',category:'Energia',amount:3000,date:'2026-12-03T11:00:00Z'},{label:'Outros',category:'Outras',amount:1000,date:'2026-12-02T11:00:00Z'}],
 schedules:[{label:'Renda',amount:10000,nextDue:'2026-12-01',active:true,repeatMonths:1}]};
test('category summary groups exact loaded amounts',()=>{
 assert.deepEqual(expenseCategorySummary(finance.expenses),[{category:'Energia',count:2,total:5000},{category:'Outras',count:1,total:1000}]);
});
test('supplier profile escapes values and retains save action',()=>{
 const html=renderFinanceView({view:'suppliers',finance,supplierId:'s',role:'owner'});
 assert.match(html,/Fornecedor &lt;A&gt;/);assert.match(html,/aria-pressed="true"/);
 assert.match(html,/data-shop-form="supplier_save"/);assert.doesNotMatch(html,/<A>/);
});
test('purchase and expense views retain operation contracts',()=>{
 const p=renderFinanceView({view:'purchases',finance,lines:15});
 assert.match(p,/data-finance-add-line disabled/);assert.match(p,/Contas por liquidar/);
 assert.match(p,/data-shop-form="purchase_receive"/);assert.match(p,/data-shop-form="purchase_payment"/);
 const e=renderFinanceView({view:'expenses',finance,today:'2026-12-03'});
 assert.match(e,/Despesas de hoje por categoria/);assert.match(e,/Data atingida/);
 assert.match(e,/data-shop-form="expense_add"/);assert.match(e,/data-shop-form="expense_schedule_save"/);
});
