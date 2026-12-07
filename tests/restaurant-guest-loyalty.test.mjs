import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeGuestLoyalty,normalizeLoyaltyRequests} from '../src/restaurant-guest-loyalty.js';
test('guest loyalty hides unknown/unverified members',()=>{
 assert.deepEqual(normalizeGuestLoyalty({enabled:true,verified:false}),{enabled:true,verified:false});
 assert.deepEqual(normalizeGuestLoyalty({enabled:false,verified:false}),{enabled:false,verified:false});
});
test('loyalty balances and history have strict contracts',()=>{
 const value={enabled:true,verified:true,points:5,points_debt:0,reserved:0,
  marketing_consent:false,generated_at:'2026-12-07T00:00:00Z',
  history:[{kind:'grant',points:5,at:'2026-12-07T00:00:00Z'}],rewards:[]};
 assert.equal(normalizeGuestLoyalty(value).points,5);
 for(const bad of [{points:-1},{marketing_consent:'true'},{reserved:-1},
 {history:[{kind:'fake',points:5,at:'2026-12-07T00:00:00Z'}]},
 {rewards:[{id:'wrong',name:'fake',description:'',kind:'benefit',points_cost:1}]}]){
  assert.throws(()=>normalizeGuestLoyalty({...value,...bad}),/loyalty_response/);
 }
});

test('guest balance keeps reserved points separate and validates integer amount',()=>{
 const value={enabled:true,verified:true,points:2,points_debt:0,reserved:3,
 marketing_consent:false,generated_at:'2026-12-07T00:00:00Z',history:[],rewards:[]};
 const dto=normalizeGuestLoyalty(value);assert.equal(dto.points,2);assert.equal(dto.reserved,3);
 assert.throws(()=>normalizeGuestLoyalty({...value,reserved:-1}),/loyalty_response/);
 assert.throws(()=>normalizeGuestLoyalty({...value,reserved:'3'}),/loyalty_response/);
});

test('guest requests preserve safe statuses and reject duplicates',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 const values={requests:[{key:id,reward_id:id,reward_name:'Acesso prioritário',points_cost:3,status:'pending',created_at:'2026-12-07T10:00:00Z'}]};
 const list=normalizeLoyaltyRequests(values);
 assert.equal(list[0].name,'Acesso prioritário');
 assert.equal(list[0].status,'pending');
 assert.throws(()=>normalizeLoyaltyRequests({requests:[values.requests[0],values.requests[0]]}),/loyalty_requests_invalid/);
 assert.throws(()=>normalizeLoyaltyRequests({requests:[{...values.requests[0],status:'paid'}]}),/loyalty_requests_invalid/);
 assert.throws(()=>normalizeLoyaltyRequests({requests:[{...values.requests[0],points_cost:-1}]}),/loyalty_requests_invalid/);
});

test('benefit delivery remains separate from mere reservation',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 const requests=normalizeLoyaltyRequests({requests:[{key:id,reward_id:id,reward_name:'Fila prioritária',points_cost:3,
  status:'fulfilled',created_at:'2026-12-07T10:00:00Z'}]});
 assert.equal(requests[0].status,'fulfilled');
});
