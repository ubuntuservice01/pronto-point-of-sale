import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantCheckoutStorageKey,restaurantCheckoutReferences,restaurantCheckoutInput,restaurantCheckoutSummary,renderRestaurantPaymentRecovery} from '../src/restaurant-checkout.js';

const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';
const reference={tabId:id(1),key:id(2),createdAt:'2026-12-07T16:00:00.000Z'};
const fields=values=>new Map(Object.entries(values));
test('Recovery stores scoped references without financial details and never silently evicts an uncertain payment',()=>{
 const scope={userId:id(3),businessId:id(4),branchId:id(5)};
 const key=restaurantCheckoutStorageKey(scope);
 for(const field of Object.keys(scope))assert.notEqual(key,restaurantCheckoutStorageKey({...scope,[field]:id(6)}));
 assert.throws(()=>restaurantCheckoutStorageKey({...scope,userId:''}));
 assert.deepEqual(restaurantCheckoutReferences(JSON.stringify([{...reference,total_cents:123456,reference:'PRIVATE RECEIPT',phone:'PRIVATE CONTACT',payload:{method:'mpesa'}}])),[reference]);
 assert.throws(()=>restaurantCheckoutReferences([reference,reference]));
 assert.throws(()=>restaurantCheckoutReferences([{...reference,key:'invalid'}]));
 assert.throws(()=>restaurantCheckoutReferences([{...reference,createdAt:'not a date'}]));
 assert.throws(()=>restaurantCheckoutReferences(Array.from({length:21},(_,n)=>({tabId:id(10+n),key:id(40+n),createdAt:reference.createdAt}))));
 assert.equal(restaurantCheckoutReferences(Array.from({length:20},(_,n)=>({tabId:id(10+n),key:id(40+n),createdAt:reference.createdAt}))).length,20);
});
test('Cash and digital payment inputs require actual receipt and preserve existing methods and cents',()=>{
 const context={total:12345,sessionId:id(7)};
 assert.throws(()=>restaurantCheckoutInput(fields({method:'cash',cash_received:'123,44'}),context),/inferior/);
 assert.throws(()=>restaurantCheckoutInput(fields({method:'cash',cash_received:'200'}),{total:12345}),/Abra o caixa/);
 assert.deepEqual(restaurantCheckoutInput(fields({method:'cash',cash_received:'200',reference:'UNUSED'}),context),{method:'cash',confirmed:false,session_id:id(7),cash_received_cents:20000,expected_total_cents:12345,reference:''});
 for(const method of ['mpesa','emola','transfer']){
  assert.throws(()=>restaurantCheckoutInput(fields({method,reference:'abc'}),context),/recebimento digital/);
  assert.deepEqual(restaurantCheckoutInput(fields({method,confirmed:'on',reference:' abc '}),context),{method,confirmed:true,session_id:id(7),cash_received_cents:0,expected_total_cents:12345,reference:'abc'});
 }
 assert.throws(()=>restaurantCheckoutInput(fields({method:'unknown',confirmed:'on'}),context));
 assert.throws(()=>restaurantCheckoutInput(fields({method:'mpesa',confirmed:'on',reference:'x'.repeat(129)}),context));
 assert.equal(restaurantCheckoutInput(fields({method:'cash',cash_received:'200'}),{total:12345,openingRequired:false}).session_id,null);
});
test('Review uses the server line composition and distinguishes paid elsewhere from the original payment',()=>{
 const quote={total_cents:12345,items:[{snapshot_name:'Prato confirmado',quantity:'1.5',line_total_cents:12345}]};
 const summary=restaurantCheckoutSummary(quote,{method:'cash',cash_received_cents:20000},'Mesa 1');
 assert.match(summary,/1.5 × Prato confirmado/);assert.match(summary,/123,45/);assert.match(summary,/76,55/);
 const html=renderRestaurantPaymentRecovery({references:[{...reference,status:'paid_elsewhere',result:{total_cents:999999,method:'cash'}}],tabs:[{id:reference.tabId,label:'Mesa <1>'}]});
 assert.match(html,/paga por outra operação/);assert.match(html,/Mesa &lt;1&gt;/);assert.doesNotMatch(html,/Abrir recibo|9999|Repetir/);
 const unknown=renderRestaurantPaymentRecovery({references:[{...reference,status:'unknown',payload:{reference:'PRIVATE RECEIPT',expected_total_cents:999999}}]});
 assert.match(unknown,/Consultar resultado/);assert.doesNotMatch(unknown,/PRIVATE RECEIPT|999999|Concluir verificação|Repetir/);
});
