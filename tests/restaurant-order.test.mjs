import test from 'node:test';
import assert from 'node:assert/strict';
import {createPendingRestaurantOrderStore,normalizeRestaurantGuestOrder,restaurantOrderError,restaurantGuestConsumption} from '../src/restaurant-order.js';
import {createRestaurantGuestClient} from '../src/restaurant-guest.js';

const slug='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
function memory(){const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key),values};}
function pendingOrder(){return {id:other,key:slug,status:'pending',revision:1,created_at:'2026-12-07T12:00:00Z',decided_at:null,reason:null,actionable:true,total_cents:25000,accepted_total_cents:null,
 items:[{name:'Prato <img onerror=x>',quantity:1,unit:'un',line_total_cents:25000,note:'Sem sal',extras:[],line_index:0,decision_status:'pending',service_status:null,preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null}]};}
function decidedOrder(input,accepted,reason=null){const order=structuredClone(input);return {...order,status:accepted.length===order.items.length?'accepted':accepted.length?'partially_accepted':'rejected',revision:2,actionable:false,reason,decided_at:'2026-12-07T12:01:00Z',
 accepted_total_cents:order.items.filter(item=>accepted.includes(item.line_index)).reduce((sum,item)=>sum+item.line_total_cents,0),
 items:order.items.map(item=>({...item,decision_status:accepted.includes(item.line_index)?'accepted':'rejected',service_status:accepted.includes(item.line_index)?'queued':null}))};}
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
 const input=pendingOrder();
 const value=normalizeRestaurantGuestOrder(input);assert.equal(value.total_cents,25000);assert.equal(value.accepted_total_cents,null);assert.equal(value.items[0].name,input.items[0].name);
 assert.throws(()=>normalizeRestaurantGuestOrder({...input,total_cents:1}),/response/);assert.throws(()=>normalizeRestaurantGuestOrder({...input,status:'paid'}),/response/);
 assert.throws(()=>normalizeRestaurantGuestOrder({...input,accepted_total_cents:0}),/response/,'pending is not a confirmed zero-value order');
 assert.equal(normalizeRestaurantGuestOrder({...input,status:'cancelled',actionable:false}).accepted_total_cents,null);
 assert.match(restaurantOrderError({detail:'restaurant_order_price_changed'}),/preço mudou/);
 assert.match(restaurantOrderError(Error('restaurant_cart_quantity_invalid')),/unidade/);assert.match(restaurantOrderError(Error('restaurant_cart_note_invalid')),/300/);assert.match(restaurantOrderError(Error('restaurant_cart_total_invalid')),/0,01 MT/);
 assert.ok(!restaurantOrderError(Error('sensitive user contact')).includes('sensitive'));
});
test('public decisions preserve requested totals and expose only the sum of whole accepted lines as confirmed',()=>{
 const input=pendingOrder();input.items.push({...input.items[0],name:'Bebida',line_index:1,line_total_cents:5000});input.total_cents=30000;
 const partial=decidedOrder(input,[0],'Bebida indisponível <script>seguro</script>');
 const value=normalizeRestaurantGuestOrder({...partial,decision_key:session,customer_name:'PRIVATE',tab_item_id:other});
 assert.equal(value.status,'partially_accepted');assert.equal(value.total_cents,30000);assert.equal(value.accepted_total_cents,25000);assert.equal(value.reason,partial.reason);
 assert.deepEqual(value.items.map(item=>[item.line_index,item.decision_status,item.service_status]),[[0,'accepted','queued'],[1,'rejected',null]]);
 for(const field of ['decision_key','customer_name','tab_item_id'])assert.ok(!(field in value));
 const accepted=normalizeRestaurantGuestOrder(decidedOrder(input,[0,1]));assert.equal(accepted.status,'accepted');assert.equal(accepted.accepted_total_cents,30000);
 const rejected=normalizeRestaurantGuestOrder(decidedOrder(input,[],'Artigos indisponíveis'));assert.equal(rejected.status,'rejected');assert.equal(rejected.accepted_total_cents,0);assert.equal(rejected.total_cents,30000);
 for(const malformed of [{...partial,accepted_total_cents:30000},{...partial,status:'accepted'},{...partial,status:'rejected'},{...partial,reason:null},{...partial,revision:1},{...partial,decided_at:null},{...partial,actionable:true}])assert.throws(()=>normalizeRestaurantGuestOrder(malformed),/response/);
 const duplicate=structuredClone(partial);duplicate.items[1].line_index=0;assert.throws(()=>normalizeRestaurantGuestOrder(duplicate),/response/);
});
test('service progress is server supplied and later cancellation preserves the original confirmation amount',()=>{
 const order=decidedOrder(pendingOrder(),[0]);
 for(const [state,field] of [['preparing','preparing_at'],['ready','ready_at'],['delivered','delivered_at'],['cancelled','cancelled_at']]){
  const changed=structuredClone(order);changed.items[0].service_status=state;changed.items[0][field]='2026-12-07T12:03:00Z';
  const value=normalizeRestaurantGuestOrder(changed);assert.equal(value.items[0].service_status,state);assert.equal(value.items[0][field],changed.items[0][field]);assert.equal(value.accepted_total_cents,25000);
 }
 const invalid=structuredClone(order);invalid.items[0].service_status='paid';assert.throws(()=>normalizeRestaurantGuestOrder(invalid),/response/);
 invalid.items[0].service_status='preparing';invalid.items[0].preparing_at='not a date';assert.throws(()=>normalizeRestaurantGuestOrder(invalid),/response/);
 const rejected=decidedOrder(pendingOrder(),[],'Sem disponibilidade');rejected.items[0].service_status='queued';assert.throws(()=>normalizeRestaurantGuestOrder(rejected),/response/);
});
test('own consumption separates pending requests and excludes rejected or subsequently cancelled lines',()=>{
 const input=pendingOrder();input.items.push({...input.items[0],name:'Bebida',line_index:1,line_total_cents:5000});input.total_cents=30000;
 const confirmed=decidedOrder(input,[0,1]);confirmed.items[0].service_status='cancelled';confirmed.items[0].cancelled_at='2026-12-07T12:03:00Z';confirmed.items[0].cancel_reason='Produto indisponível <script>seguro</script>';
 const clean=normalizeRestaurantGuestOrder(confirmed),pending=normalizeRestaurantGuestOrder(pendingOrder()),rejected=normalizeRestaurantGuestOrder(decidedOrder(pendingOrder(),[],'Sem disponibilidade'));
 const cancelled=normalizeRestaurantGuestOrder({...pendingOrder(),status:'cancelled',actionable:false});
 assert.equal(clean.accepted_total_cents,30000,'the original decision amount is retained');
 assert.equal(clean.items[0].cancel_reason,confirmed.items[0].cancel_reason);
 assert.deepEqual(restaurantGuestConsumption([clean,pending,rejected,cancelled]),{confirmed_cents:5000,pending_cents:25000});
 const tooLong=structuredClone(confirmed);tooLong.items[0].cancel_reason='x'.repeat(181);assert.throws(()=>normalizeRestaurantGuestOrder(tooLong),/response/);
 const hidden=structuredClone(confirmed);hidden.items[1].cancel_reason='NOT A CANCELLATION';assert.equal(normalizeRestaurantGuestOrder(hidden).items[1].cancel_reason,null);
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
