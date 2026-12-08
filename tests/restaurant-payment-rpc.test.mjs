import test from 'node:test';
import assert from 'node:assert/strict';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';
import {normalizeRestaurantCheckoutQuote,normalizeRestaurantCheckoutLookup} from '../src/restaurant-payment-model.js';

const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const [user,business,branch,tab,operation,sale,product,shift,other]=[1,2,3,4,5,6,7,8,9].map(id);
const at='2026-12-07T16:00:00Z',hash='a'.repeat(64);
const quote=()=>({tab_id:tab,state:'open',total_cents:12500,fingerprint:hash,
 items:[{product_id:product,snapshot_name:'Refeição com extra',quantity:'1.000',unit_price_cents:12500,line_total_cents:12500}],
 blockers:[],can_pay:true,quoted_at:at});
const payment=()=>({operation_id:operation,method:'cash',confirmed:false,session_id:shift,
 cash_received_cents:15000,expected_total_cents:12500,reference:'',quote_fingerprint:hash});
const result=()=>({tab_id:tab,operation_id:operation,sale_id:sale,total_cents:12500,change_cents:2500,
 paid_at:at,method:'cash',duplicate:false});
const lookup=()=>({tab_id:tab,state:'paid',operation_id:operation,status:'paid',found:true,result:{...result(),duplicate:true}});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
function api(){
 const calls=[];let response=quote();
 const client=createProntoIdentity({...prontoSupabaseConfig,storage:null,fetchImpl:async(url,options)=>{
  const body=options.body?JSON.parse(options.body):null;calls.push({url,options,body});
  if(url.includes('/auth/v1/token?'))return json({access_token:'checkout-test-token',expires_in:3600,user:{id:user}});
  if(url.endsWith('/auth/v1/user'))return json({id:user,email:'cashier@example.test'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'cashier',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  if(url.endsWith('/auth/v1/logout'))return json({});
  const value=typeof response==='function'?await response(body):response;
  return value instanceof Response?value:json(value);
 }});
 return {client,calls,respond:value=>{response=value;},signIn:()=>client.signIn('cashier@example.test','test-password'),
  requests:()=>calls.filter(call=>call.url.endsWith('/rpc/pronto_restaurant_checkout'))};
}

test('Restaurant checkout authenticates all actions and sends only the selected scope and payment contract',async()=>{
 const a=api();
 await assert.rejects(a.client.restaurantCheckoutQuote(business,branch,tab),/unauthorized/);
 await assert.rejects(a.client.restaurantCheckoutLookup(business,branch,tab,operation),/unauthorized/);
 await assert.rejects(a.client.restaurantCheckoutPay(business,branch,tab,payment()),/unauthorized/);
 assert.equal(a.calls.length,0);await a.signIn();
 const controller=new AbortController();
 await a.client.restaurantCheckoutQuote(business,branch,tab,{signal:controller.signal});
 assert.deepEqual(a.requests().at(-1).body,{p_business:business,p_branch:branch,p_tab:tab,p_action:'quote',p_data:{}});
 a.respond(result());
 await a.client.restaurantCheckoutPay(business,branch,tab,{...payment(),actor:other,business_id:other,tab_id:other,discount_cents:12500},{signal:controller.signal});
 assert.deepEqual(a.requests().at(-1).body,{p_business:business,p_branch:branch,p_tab:tab,p_action:'pay',p_data:payment()});
 a.respond(lookup());await a.client.restaurantCheckoutLookup(business,branch,tab,operation,{signal:controller.signal});
 assert.deepEqual(a.requests().at(-1).body,{p_business:business,p_branch:branch,p_tab:tab,p_action:'lookup',p_data:{operation_id:operation}});
 for(const {url,options} of a.requests()){
  assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer checkout-test-token');
  assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.equal(options.signal,controller.signal);assert.ok(!url.includes(operation));
 }
});

test('Payment transport rejects invalid scope, unconfirmed digital receipts and invalid amounts before sending',async()=>{
 const a=api();await a.signIn();
 for(const bad of ['bad',null,'',42]){
  await assert.rejects(a.client.restaurantCheckoutQuote(bad,branch,tab),/restaurant_checkout_invalid/);
  await assert.rejects(a.client.restaurantCheckoutLookup(business,branch,tab,bad),/restaurant_checkout_invalid/);
 }
 for(const patch of [{operation_id:'bad'},{session_id:'bad'},{method:'credit'},{confirmed:1},
  {method:'mpesa',confirmed:false,cash_received_cents:0},{method:'mpesa',confirmed:true},
  {cash_received_cents:12499},{cash_received_cents:-1},{cash_received_cents:15000.5},
  {cash_received_cents:Number.MAX_SAFE_INTEGER+1},{expected_total_cents:0},{expected_total_cents:12500.5},
  {quote_fingerprint:'not-a-quote'},{reference:'x'.repeat(129)}])
  await assert.rejects(a.client.restaurantCheckoutPay(business,branch,tab,{...payment(),...patch}),/restaurant_checkout_invalid/);
 assert.equal(a.requests().length,0);
 a.respond({...result(),method:'mpesa',change_cents:0});
 await a.client.restaurantCheckoutPay(business,branch,tab,{...payment(),method:'mpesa',confirmed:true,cash_received_cents:0,reference:'  RX-123  '});
 assert.equal(a.requests()[0].body.p_data.reference,'RX-123');
});

test('Quote validation binds composition and total and strips unneeded customer data',()=>{
 const raw=quote();raw.customer_phone='PRIVATE';raw.items[0].session_secret='PRIVATE';
 assert.doesNotMatch(JSON.stringify(normalizeRestaurantCheckoutQuote(raw,{tabId:tab})),/PRIVATE|customer_phone|session_secret/);
 const blocked={...quote(),blockers:[{code:'restaurant_guest_orders_pending',count:2}],can_pay:false};
 assert.equal(normalizeRestaurantCheckoutQuote(blocked).can_pay,false);
 for(const patch of [{tab_id:other},{total_cents:12499},{can_pay:false},{fingerprint:'x'},
  {blockers:[{code:'restaurant_guest_orders_pending',count:1}]},
  {blockers:[{code:'paid',count:1}],can_pay:false},
  {blockers:[{code:'restaurant_counter_pending',count:0}],can_pay:false},
  {state:'cancelled',can_pay:false},{state:'paid',can_pay:true},
  {items:[{...quote().items[0],quantity:'-1'}]},{items:[{...quote().items[0],quantity:'1e3'}]},
  {items:[{...quote().items[0],line_total_cents:12500.1}]}])
  assert.throws(()=>normalizeRestaurantCheckoutQuote({...quote(),...patch},{tabId:tab}),/restaurant_checkout_response/);
 assert.equal(normalizeRestaurantCheckoutQuote({...quote(),state:'paid',can_pay:false}).state,'paid');
 assert.equal(normalizeRestaurantCheckoutQuote({...quote(),state:'cancelled',items:[],total_cents:0,can_pay:false}).state,'cancelled');
});

test('Repeated products with different confirmed variants remain distinct in the conference',()=>{
 const raw=quote();raw.items=[raw.items[0],{...raw.items[0],snapshot_name:'Refeição sem extra',unit_price_cents:10000,line_total_cents:10000}];raw.total_cents=22500;
 const normalized=normalizeRestaurantCheckoutQuote(raw);assert.equal(normalized.items.length,2);assert.equal(normalized.total_cents,22500);
});

test('Lookup never presents another operation as this payment or leaks an attached foreign receipt',()=>{
 assert.equal(normalizeRestaurantCheckoutLookup(lookup(),{tabId:tab,operationId:operation}).found,true);
 for(const [status,state] of [['not_found','open'],['paid_elsewhere','paid'],['closed','cancelled']]){
  const raw={tab_id:tab,operation_id:operation,state,status,found:false,result:null,customer_phone:'PRIVATE'};
  const value=normalizeRestaurantCheckoutLookup(raw,{tabId:tab,operationId:operation});
  assert.equal(value.found,false);assert.equal(value.result,null);assert.doesNotMatch(JSON.stringify(value),/PRIVATE/);
  assert.throws(()=>normalizeRestaurantCheckoutLookup({...raw,result:result()}),/restaurant_checkout_response/);
 }
 for(const patch of [{tab_id:other},{operation_id:other},{state:'open'},{found:false},{result:null},
  {result:{...result(),duplicate:false}},{result:{...result(),operation_id:other,duplicate:true}}])
  assert.throws(()=>normalizeRestaurantCheckoutLookup({...lookup(),...patch},{tabId:tab,operationId:operation}),/restaurant_checkout_response/);
});

test('A payment response must match the operation, tab, amount, method and change before success',async()=>{
 const a=api();await a.signIn();
 for(const patch of [{tab_id:other},{operation_id:other},{sale_id:'bad'},{total_cents:10000},{change_cents:0},
  {method:'mpesa',change_cents:0},{paid_at:'unknown'},{duplicate:'yes'}]){
  a.respond({...result(),...patch});
  await assert.rejects(a.client.restaurantCheckoutPay(business,branch,tab,payment()),/restaurant_checkout_response/);
 }
 a.respond({...result(),duplicate:true});assert.equal((await a.client.restaurantCheckoutPay(business,branch,tab,payment())).duplicate,true);
});

test('A failed or uncertain payment is never retried by transport and server conflict detail is preserved',async()=>{
 const a=api();await a.signIn();a.respond(()=>{throw Error('lost response after commit');});
 await assert.rejects(a.client.restaurantCheckoutPay(business,branch,tab,payment()),/supabase_unavailable/);
 assert.equal(a.requests().length,1);
 a.respond(json({message:'restaurant_conflict'},409));
 await assert.rejects(a.client.restaurantCheckoutPay(business,branch,tab,payment()),error=>error.detail==='restaurant_conflict');
 assert.equal(a.requests().length,2);
});

test('PIN lock prevents every checkout operation and rejects a response received after locking',async()=>{
 const a=api();await a.signIn();a.client.lockScreen();
 await assert.rejects(a.client.restaurantCheckoutQuote(business,branch,tab),/pin_screen_locked/);
 await assert.rejects(a.client.restaurantCheckoutLookup(business,branch,tab,operation),/pin_screen_locked/);
 await assert.rejects(a.client.restaurantCheckoutPay(business,branch,tab,payment()),/pin_screen_locked/);
 assert.equal(a.requests().length,0);
 const b=api();await b.signIn();let finish,started;
 const sent=new Promise(resolve=>{started=resolve;});
 b.respond(()=>new Promise(resolve=>{finish=resolve;started();}));
 const pending=b.client.restaurantCheckoutQuote(business,branch,tab);await sent;b.client.lockScreen();finish(quote());
 await assert.rejects(pending,/restaurant_checkout_context/);
});

test('Late payment results after logout or cancellation are not announced in the old context',async()=>{
 for(const action of ['logout','abort']){
  const a=api();await a.signIn();let finish,started;
  const sent=new Promise(resolve=>{started=resolve;});a.respond(()=>new Promise(resolve=>{finish=resolve;started();}));
  const controller=new AbortController();
  const pending=a.client.restaurantCheckoutPay(business,branch,tab,payment(),{signal:controller.signal});await sent;
  if(action==='logout')await a.client.signOut();else controller.abort();
  finish(result());await assert.rejects(pending,/restaurant_checkout_context/);
  assert.equal(a.requests().length,1);
 }
});

test('A quick PIN lock and sign-in cannot revive a checkout response from before the lock',async()=>{
 const a=api();await a.signIn();let finish,started;
 const sent=new Promise(resolve=>{started=resolve;});a.respond(()=>new Promise(resolve=>{finish=resolve;started();}));
 const pending=a.client.restaurantCheckoutQuote(business,branch,tab);await sent;
 a.client.lockScreen();await a.signIn();assert.equal(a.client.isScreenLocked(),false);
 finish(quote());await assert.rejects(pending,/restaurant_checkout_context/);
});

test('The submitted payment is an immutable snapshot even if the caller edits its form while awaiting a result',async()=>{
 const a=api();await a.signIn();let finish,started;
 const sent=new Promise(resolve=>{started=resolve;});a.respond(()=>new Promise(resolve=>{finish=resolve;started();}));
 const input=payment(),pending=a.client.restaurantCheckoutPay(business,branch,tab,input);await sent;
 input.expected_total_cents=1;input.operation_id=other;input.cash_received_cents=1;finish(result());
 const confirmed=await pending;assert.equal(confirmed.total_cents,12500);assert.equal(confirmed.operation_id,operation);
 assert.deepEqual(a.requests()[0].body.p_data,payment());
});

test('discounted quote must reconcile gross items, monetary discount and reward details',()=>{
 const financial={redemption_id:operation,reward_id:other,name:'Desconto 10%',kind:'percent_discount',points_cost:10,expires_at:at,discount_cents:1250,private_member:'PRIVATE'};
 const raw={...quote(),subtotal_cents:12500,discount_cents:1250,total_cents:11250,financial_reward:financial};
 const q=normalizeRestaurantCheckoutQuote(raw,{tabId:tab});
 assert.equal(q.total_cents,11250);assert.equal(q.discount_cents,1250);assert.equal(q.financial_reward.points_cost,10);
 assert.doesNotMatch(JSON.stringify(q),/PRIVATE/);
 for(const patch of [{financial_reward:null},{discount_cents:1249},{subtotal_cents:12501},{total_cents:12500},{financial_reward:{...financial,points_cost:0}},{financial_reward:{...financial,kind:'free_product'}}])assert.throws(()=>normalizeRestaurantCheckoutQuote({...raw,...patch}),/restaurant_checkout_response/);
 assert.equal(normalizeRestaurantCheckoutQuote({...raw,state:'paid',can_pay:false,financial_reward:null}).total_cents,11250);
});
