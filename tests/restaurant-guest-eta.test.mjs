import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRestaurantGuestEta,restaurantEtaText} from '../src/restaurant-guest-eta.js';
import {createRestaurantGuestClient} from '../src/restaurant-guest.js';

const slug='11111111-1111-4111-8111-111111111111',product='22222222-2222-4222-8222-222222222222',order='33333333-3333-4333-8333-333333333333';
const now='2026-12-07T12:00:00Z';
const eta=()=>({available:true,reason:null,lower_minutes:28,upper_minutes:36,ready_at:'2026-12-07T12:32:00Z',updated_at:now,source:'base'});
const unavailable=reason=>({available:false,reason,lower_minutes:null,upper_minutes:null,ready_at:null,updated_at:now,source:null});
const response=()=>({version:1,generated_at:now,cart:{...eta(),items:[{line_index:0,...eta()}]},orders:[{order_id:order,...eta(),items:[{line_index:1,...eta()}]}]});

test('guest ETA preserves server intervals and partial indices while stripping queue and private identifiers',()=>{
 const value=response();value.queue=[{table:'Other table',customer:'PRIVATE'}];value.orders[0].tab_id=product;value.orders[0].items[0].task_id=product;
 const normalized=normalizeRestaurantGuestEta(value,{cartLines:1});
 assert.equal(normalized.cart.upper_minutes,36);assert.equal(normalized.orders[0].items[0].line_index,1);
 assert.ok(!JSON.stringify(normalized).includes('PRIVATE'));assert.equal(normalized.queue,undefined);assert.equal(normalized.orders[0].tab_id,undefined);assert.equal(normalized.orders[0].items[0].task_id,undefined);
 assert.match(restaurantEtaText(normalized.cart),/28–36 min/);
 assert.doesNotMatch(restaurantEtaText(normalized.cart),/12:32/,'the exact server scheduling timestamp is never a delivery promise');
});

test('guest ETA rejects impossible intervals, malformed timestamps, duplicate lines and mismatched carts',()=>{
 for(const patch of [{lower_minutes:-1},{upper_minutes:27},{upper_minutes:NaN},{upper_minutes:1.5},{upper_minutes:1000001},{ready_at:'invalid'},{updated_at:null},{source:'customer declaration'},{reason:'closed'}]){
  const value=response();Object.assign(value.cart,patch);assert.throws(()=>normalizeRestaurantGuestEta(value,{cartLines:1}),/eta_response/);
 }
 const duplicate=response();duplicate.orders[0].items.push({...duplicate.orders[0].items[0]});assert.throws(()=>normalizeRestaurantGuestEta(duplicate),/eta_response/);
 const duplicateOrder=response();duplicateOrder.orders.push({...duplicateOrder.orders[0]});assert.throws(()=>normalizeRestaurantGuestEta(duplicateOrder),/eta_response/);
 assert.throws(()=>normalizeRestaurantGuestEta(response(),{cartLines:2}),/eta_response/);
 assert.throws(()=>normalizeRestaurantGuestEta(response(),{cartLines:0}),/eta_response/);
 const shifted=response();shifted.cart.items[0].line_index=1;assert.throws(()=>normalizeRestaurantGuestEta(shifted,{cartLines:1}),/eta_response/);
 assert.throws(()=>normalizeRestaurantGuestEta({...response(),version:2}),/eta_response/);
});

test('unconfigured, closed and completed sectors never become a zero-minute promise; stale forecasts hide the interval',()=>{
 for(const reason of ['unconfigured','disabled','closed','zero_capacity','queue_limit','completed','cancelled']){
  const value=response();value.cart={...unavailable(reason),items:[{line_index:0,...unavailable(reason)}]};
  const normalized=normalizeRestaurantGuestEta(value,{cartLines:1});assert.equal(normalized.cart.available,false);assert.doesNotMatch(restaurantEtaText(normalized.cart),/0.*min/);
 }
 const malformed=response();malformed.cart={...unavailable('closed'),lower_minutes:0,items:[]};assert.throws(()=>normalizeRestaurantGuestEta(malformed),/eta_response/);
 assert.match(restaurantEtaText(eta(),{stale:true}),/precisa de actualização/);assert.doesNotMatch(restaurantEtaText(eta(),{stale:true}),/28|36/);
 assert.equal(normalizeRestaurantGuestEta({...response(),cart:null},{cartLines:0}).cart,null);
});

test('guest ETA sends only bounded simulation choices and a rotated capability in a private POST body',async()=>{
 const values=new Map(),calls=[];values.set('pronto.restaurant.guest.v1:'+slug,JSON.stringify({version:1,secret:'ac'.repeat(32)}));
 const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
 const client=createRestaurantGuestClient({storage,fetchImpl:async(url,options)=>{calls.push({url,options,body:JSON.parse(options.body)});return {ok:true,json:async()=>response()};}});
 await client.orderEta(slug,{menu_revision:3,items:[{product_id:product,quantity:'1.25',note:'PRIVATE NOTE',extras:[{name:'PRIVATE EXTRA'}]}],name:'PRIVATE CUSTOMER',expected_total_cents:999});
 assert.match(calls[0].url,/pronto_restaurant_guest_eta$/);
 assert.deepEqual(calls[0].body,{p_slug:slug,p_secret:'ac'.repeat(32),p_menu_revision:3,p_items:[{product_id:product,quantity:'1.25'}]});
 assert.equal(calls[0].options.method,'POST');assert.equal(calls[0].options.cache,'no-store');assert.equal(calls[0].options.credentials,'omit');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.referrerPolicy,'no-referrer');assert.ok(!calls[0].url.includes('ac'.repeat(32)));
 await client.orderEta(slug);assert.equal(calls[1].body.p_menu_revision,null);assert.deepEqual(calls[1].body.p_items,[]);
 for(const input of [{items:[{product_id:product,quantity:'1'}]},{menu_revision:3,items:[{product_id:product,quantity:'0'}]},{menu_revision:3,items:[{product_id:product,quantity:'1e1'}]},{menu_revision:3,items:[{product_id:product,quantity:'20.001'}]},{menu_revision:3,items:[{product_id:'other',quantity:'1'}]}])assert.throws(()=>client.orderEta(slug,input),/eta_request/);
 values.set('pronto.restaurant.guest.v1:'+slug,JSON.stringify({version:1,secret:'ac'.repeat(32),claimSecret:'ab'.repeat(32)}));await assert.rejects(client.orderEta(slug),/unavailable/);
 assert.equal(calls.length,2);assert.ok(![...values.values()].join('').includes('PRIVATE'));
});
