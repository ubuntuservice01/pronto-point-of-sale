import test from 'node:test';
import assert from 'node:assert/strict';
import {customerFinancialSummary,renderCreditView} from '../src/supabase-credit-ui.js';
const credit={customers:[{id:'a',name:'Ana <A>',active:true,creditLimit:10000},{id:'b',name:'Beto',active:true,creditLimit:20000}],
 debts:[{id:'d1',customerId:'a',balance:4000,original:7000,state:'em_dia',dueOn:'2027-01-01'},{id:'d2',customerId:'a',balance:2000,original:3000,state:'vencido',dueOn:'2026-11-01'},{id:'d3',customerId:'b',balance:9000,original:9000,state:'em_dia'}],
 payments:[{debtId:'d1',amount:3000,method:'cash'},{debtId:'d3',amount:500,method:'cash'}],sales:[]};
test('customer summary does not include other customers',()=>{
 assert.deepEqual(customerFinancialSummary(credit,'a'),{balance:6000,overdue:2000,received:3000});
});
test('customer profile shows accessible selection, retained searchable rows and permission controls',()=>{
 const html=renderCreditView({view:'customers',credit,role:'cashier',query:'Ana',selectedCustomerId:'a'});
 assert.match(html,/Ana &lt;A&gt;/);assert.match(html,/data-credit-customer="a" aria-pressed="true"/);
 assert.match(html,/data-credit-customer="b" aria-pressed="false" hidden/);
 assert.match(html,/Histórico de cobranças/);assert.match(html,/data-credit-statement="a"/);
 assert.doesNotMatch(html,/data-shop-form="credit_policy"/);
});
test('overdue debts appear first, no collection without cash session',()=>{
 const html=renderCreditView({view:'debts',credit,role:'owner',filter:'open'});
 assert.ok(html.indexOf('data-credit-state="vencido"')<html.indexOf('data-credit-state="em_dia"'));
 assert.match(html,/Abra o seu caixa/);assert.match(html,/disabled>Registar cobrança/);
});
