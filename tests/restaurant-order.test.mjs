import test from 'node:test';
import assert from 'node:assert/strict';
import {createPendingRestaurantOrderStore,normalizeRestaurantGuestOrder,restaurantOrderError} from '../src/restaurant-order.js';
import {createRestaurantGuestClient} from '../src/restaurant-guest.js';

const slug='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
function memory(){const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key),values};}
test('pending order store keeps only a UUID, reuses it after reload and isolates session and table',()=>{
 const storage=memory(),store=createPendingRestaurantOrderStore({storage});
 const first=store.begin(slug,session);assert.match(first.key,/^[a-f0-9-]{36}$/);assert.deepEqual(Object.keys(first).sort(),['key','version']);
 const reloaded=createPendingRestaurantOrderStore({storage});assert.deepEqual(reloaded.begin(slug,session),first);
 assert.notEqual(store.begin(slug,other).key,first.key);assert.notEqual(store.begin(other,session).key,first.key);
 store.clear(slug,session,other);assert.deepEqual(store.read(slug,session),first);
 store.clear(slug,session,first.key);assert.equal(store.read(slug,session),null);
});
test('pending order cannot start without reliable storage and bad references fail closed',()=>{
 const store=createPendingRestaurantOrderStore({storage:{getItem:()=>null,setItem(){throw Error('quota');}}});assert.throws(()=>store.begin(slug,session),/storage/);
 const corrupted=createPendingRestaurantOrderStore({storage:{getItem:()=>'{"version":1,"key":"someone@example.com"}'}});assert.throws(()=>corrupted.read(slug,session),/storage/);
 const sticky=memory();sticky.removeItem=()=>{};const cannotClear=createPendingRestaurantOrderStore({storage:sticky}),record=cannotClear.begin(slug,session);assert.equal(cannotClear.clear(slug,session,record.key),false);
});
test('own order display uses verified snapshot totals and rejects unknown status or inconsistent sums',()=>{
 const input={id:other,key:slug,status:'pending',created_at:'2026-12-07T12:00:00Z',actionable:true,total_cents:25000,items:[{name:'Prato <img onerror=x>',quantity:1,unit:'un',line_total_cents:25000,note:'Sem sal',extras:[]}]};
 const value=normalizeRestaurantGuestOrder(input);assert.equal(value.total_cents,25000);assert.equal(value.items[0].name,input.items[0].name);
 assert.throws(()=>normalizeRestaurantGuestOrder({...input,total_cents:1}),/response/);assert.throws(()=>normalizeRestaurantGuestOrder({...input,status:'paid'}),/response/);
 assert.match(restaurantOrderError({detail:'restaurant_order_price_changed'}),/preço mudou/);
 assert.match(restaurantOrderError(Error('restaurant_cart_quantity_invalid')),/unidade/);assert.match(restaurantOrderError(Error('restaurant_cart_note_invalid')),/300/);assert.match(restaurantOrderError(Error('restaurant_cart_total_invalid')),/0,01 MT/);
 assert.ok(!restaurantOrderError(Error('sensitive user contact')).includes('sensitive'));
});
test('order API keeps the capability in a no-store POST body and sends only approved RPC parameters',async()=>{
 const storage=memory(),calls=[];storage.setItem('pronto.restaurant.guest.v1:'+slug,JSON.stringify({version:1,secret:'ab'.repeat(32)}));
 const client=createRestaurantGuestClient({storage,fetchImpl:async(url,options)=>{calls.push({url,options,body:JSON.parse(options.body)});return {ok:true,json:async()=>({orders:[]})};}});
 await client.orderCatalog(slug);await client.orderIdentify(slug,{name:'Ana',phone_normalized:'+258841234567',notice_version:'restaurant-guest-v1',privacy_accepted:true});
 await client.orderSubmit(slug,other,{menu_revision:2,expected_total_cents:25000,items:[{product_id:session,quantity:'1',extras:[],note:''}]});await client.orders(slug,other);
 assert.match(calls[0].url,/pronto_restaurant_guest_catalog$/);assert.match(calls[3].url,/pronto_restaurant_guest_orders$/);
 assert.deepEqual(calls[2].body,{p_slug:slug,p_secret:'ab'.repeat(32),p_key:other,p_menu_revision:2,p_expected_total_cents:25000,p_items:[{product_id:session,quantity:'1',extras:[],note:''}]});
 for(const call of calls){assert.equal(call.options.cache,'no-store');assert.equal(call.options.credentials,'omit');assert.equal(call.options.method,'POST');assert.ok(!call.url.includes('ab'.repeat(32)));}
 assert.equal(storage.values.size,1);assert.ok(![...storage.values.values()].join('').includes('Ana'));assert.ok(![...storage.values.values()].join('').includes('258841234567'));
});
