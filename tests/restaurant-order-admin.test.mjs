import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRestaurantGuestOrders,normalizeRestaurantGuestOrderDecision,normalizeRestaurantGuestOrderLookup,
 renderRestaurantOrderQueue,restaurantOrderTableLabel,restaurantOrderDecision,createRestaurantOrderDecisionStore} from '../src/restaurant-order-admin.js';
import {renderShopScreen} from '../src/supabase-shop-ui.js';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';

const [business,branch,table,id,session]=[1,2,3,4,5].map(n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12));
const item={name:'Pizza <img src=x>',unit:'un',quantity:2,price_cents:10000,unit_total_cents:12000,line_total_cents:24000,
 note:'Sem cebola <script>test</script>',extras:[{index:0,name:'Queijo',quantity:1,price_cents:2000}],fiscal_snapshot:{private:'settings'},
 line_index:0,decision_status:'pending',service_status:null,preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null};
const order={id,session_id:session,table_id:table,table_name:'Mesa <1>',reference:'ABCD1234',customer_name:'Cliente <b>',
 phone_masked:'•••• 1234',verified:false,status:'pending',actionable:true,invalid_reason:null,
 created_at:'2026-12-07T11:00:00Z',items:[item],total_cents:24000,revision:1,can_reject:true,
 decision_key:null,decided_at:null,reason:null,accepted_total_cents:null};
const queue={orders:[order],pending_count:1,visible_count:1,truncated:false};

test('Counter order snapshots discard credentials, full contacts and unused fiscal metadata',()=>{
 const clean=normalizeRestaurantGuestOrders({...queue,orders:[{...order,phone:'+258840001234',secret:'credential',key:'unneeded',items:[item]}]});
 assert.equal(clean.orders[0].phone_masked,order.phone_masked);
 assert.equal(clean.orders[0].items[0].line_total_cents,24000);
 assert.doesNotMatch(JSON.stringify(clean),/840001234|credential|fiscal_snapshot|settings|unneeded/);
 for(const change of [{phone_masked:'+258840001234'},{verified:true},{total_cents:1},{status:'approved'},{items:[{...item,quantity:Infinity}]}]){
  assert.throws(()=>normalizeRestaurantGuestOrders({...queue,orders:[{...order,...change}]}),/restaurant_order_response/);
 }
 assert.throws(()=>normalizeRestaurantGuestOrders({...queue,orders:[order,order]}));
});

test('Counter text limits accept the same Unicode characters as PostgreSQL',()=>{
 const unicodeItem={...item,name:'🍕'.repeat(200),note:'a'.repeat(200)+'🙂'.repeat(100),extras:[{...item.extras[0],name:'🧀'.repeat(80)}]};
 const unicodeOrder={...order,customer_name:'🙂'.repeat(80),items:[unicodeItem]};
 const clean=normalizeRestaurantGuestOrders({...queue,orders:[unicodeOrder]});
 assert.equal(clean.orders[0].items[0].note,unicodeItem.note);
 assert.equal(clean.orders[0].customer_name,unicodeOrder.customer_name);
 assert.throws(()=>normalizeRestaurantGuestOrders({...queue,orders:[{...unicodeOrder,items:[{...unicodeItem,note:unicodeItem.note+'x'}]}]}),/restaurant_order_response/);
 assert.throws(()=>normalizeRestaurantGuestOrders({...queue,orders:[{...unicodeOrder,customer_name:unicodeOrder.customer_name+'x'}]}),/restaurant_order_response/);
});

test('Pending digital orders show masked declarations and totals without confirmation or fiscal actions',()=>{
 const clean=normalizeRestaurantGuestOrders(queue);
 const html=renderRestaurantOrderQueue({queue:clean,role:'cashier'});
 assert.match(html,/Mesa &lt;1&gt;/);assert.match(html,/Cliente &lt;b&gt;/);
 assert.match(html,/Pizza &lt;img src=x&gt;/);assert.match(html,/&lt;script&gt;test&lt;\/script&gt;/);
 assert.match(html,/Total pendente/);assert.match(html,/ainda não integram a conta/);
 assert.doesNotMatch(html,/<script|<form|<button|840001234|fiscal_snapshot/);
 assert.equal(renderRestaurantOrderQueue({queue:clean,role:'kitchen'}),'');
 assert.equal(restaurantOrderTableLabel(clean,table),'1 pedido(s) digital(is) pendente(s)');
 assert.equal(restaurantOrderTableLabel(clean,branch),'');
 const cancelled=renderRestaurantOrderQueue({queue:{...clean,orders:[{...clean.orders[0],status:'cancelled',invalid_reason:'session_ended',actionable:false}],pending_count:0},role:'owner'});
 assert.match(cancelled,/Pedido sem efeito/);assert.match(cancelled,/sessão do cliente terminou/);
});

test('Final decisions expose immutable accepted totals and preparation state without private fields',()=>{
 const decided={...order,revision:2,status:'accepted',actionable:false,can_reject:false,decision_key:session,
  decided_at:'2026-12-07T11:01:00Z',accepted_total_cents:24000,
  items:[{...item,decision_status:'accepted',service_status:'preparing',preparing_at:'2026-12-07T11:02:00Z'}]};
 const clean=normalizeRestaurantGuestOrderDecision({...decided,phone:'+258840001234',secret:'private'});
 assert.equal(clean.accepted_total_cents,24000);assert.equal(clean.items[0].service_status,'preparing');
 assert.doesNotMatch(JSON.stringify(clean),/phone|secret|fiscal_snapshot|customer_name/);
 assert.equal(normalizeRestaurantGuestOrderLookup({order:decided,matched:true}).matched,true);
 assert.equal(normalizeRestaurantGuestOrderLookup({order,matched:false}).order.status,'pending');
 assert.throws(()=>normalizeRestaurantGuestOrderLookup({order,matched:true}),/restaurant_order_response/);
 for(const changed of [{revision:0},{accepted_total_cents:1},{decision_key:null},{decided_at:null},
  {items:[{...decided.items[0],line_index:1}]},{items:[{...item,service_status:'queued'}]},
  {items:[{...decided.items[0],service_status:'unknown'}]}])
  assert.throws(()=>normalizeRestaurantGuestOrderDecision({...decided,...changed}),/restaurant_order_response/);
 const cancelledLine={...decided,items:[{...decided.items[0],service_status:'cancelled',cancelled_at:'2026-12-07T11:03:00Z'}]};
 assert.equal(normalizeRestaurantGuestOrderDecision(cancelledLine).accepted_total_cents,24000,'line cancellation does not rewrite accepted history');
 const html=renderRestaurantOrderQueue({queue:normalizeRestaurantGuestOrders({...queue,orders:[decided],pending_count:0}),role:'cashier',decisionsEnabled:true});
 assert.match(html,/Aceite pelo balcão/);assert.match(html,/Total aceite pelo balcão/);assert.match(html,/Em preparação/);
 assert.doesNotMatch(html,/<form|value="accept"|value="reject"/);
});

test('Counter decisions require physical confirmation and a reason for every rejected subset',()=>{
 const rows={...order,items:[item,{...item,line_index:1,name:'Sumo'}],total_cents:48000};
 const data=({accepted=['0','1'],reason='',confirmed=false,revisionValue='1'}={})=>{
  const form=new FormData();form.set('order_id',id);form.set('revision',revisionValue);form.set('reason',reason);
  accepted.forEach(index=>form.append('accepted',index));if(confirmed)form.set('confirmed','on');return form;
 };
 assert.throws(()=>restaurantOrderDecision(data(),'accept',rows),/presencialmente/);
 assert.deepEqual(restaurantOrderDecision(data({confirmed:true}),'accept',rows),{
  orderId:id,revision:1,accepted:[0,1],reason:'',confirmed:true});
 assert.throws(()=>restaurantOrderDecision(data({accepted:['0'],confirmed:true}),'accept',rows),/motivo/);
 assert.deepEqual(restaurantOrderDecision(data({accepted:['1'],confirmed:true,reason:'  Artigo esgotado  '}),'accept',rows),{
  orderId:id,revision:1,accepted:[1],reason:'Artigo esgotado',confirmed:true});
 assert.deepEqual(restaurantOrderDecision(data({reason:'Cliente desistiu'}),'reject',{...rows,actionable:false}),{
  orderId:id,revision:1,accepted:[],reason:'Cliente desistiu',confirmed:false});
 for(const accepted of [[],['2'],['0','0'],['0.5'],['-1']])
  assert.throws(()=>restaurantOrderDecision(data({accepted,confirmed:true,reason:'Indisponível'}),'accept',rows));
 for(const reason of ['', 'ab','x'.repeat(181),'Motivo\ninválido'])
  assert.throws(()=>restaurantOrderDecision(data({reason}),'reject',rows),/motivo/);
 assert.throws(()=>restaurantOrderDecision(data({confirmed:true,revisionValue:'2'}),'accept',rows),/mudou/);
 assert.throws(()=>restaurantOrderDecision(data({reason:'Cliente desistiu'}),'reject',{...rows,can_reject:false}),/indisponível/);
 assert.throws(()=>restaurantOrderDecision(data({confirmed:true}),'accept',{...rows,actionable:false}),/indisponível/);
});

test('Selectable lines present their exact subtotal and disable decisions during uncertainty',()=>{
 const clean=normalizeRestaurantGuestOrders(queue),drafts=new Map([[id,{revision:1,accepted:[],reason:'Sem <stock>',confirmed:true}]]);
 const html=renderRestaurantOrderQueue({queue:clean,role:'cashier',decisionsEnabled:true,drafts});
 assert.match(html,/data-order-form="decide"/);assert.match(html,/name="accepted" value="0"/);
 assert.match(html,/Total seleccionado: <strong>0[,.]00 MT/);assert.match(html,/linhas não seleccionadas serão rejeitadas/);
 assert.match(html,/Sem &lt;stock&gt;/);assert.match(html,/name="confirmed" checked/);
 assert.match(html,/value="accept" disabled/);assert.match(html,/value="reject">/);
 const blocked=renderRestaurantOrderQueue({queue:clean,role:'cashier',decisionsEnabled:true,attempt:{orderId:id,key:session}});
 assert.match(blocked,/<fieldset disabled>/);assert.match(blocked,/value="accept" disabled/);assert.match(blocked,/value="reject" disabled/);
 assert.equal(renderRestaurantOrderQueue({queue:clean,role:'kitchen',decisionsEnabled:true}),'');
});

test('Decision recovery stores only scoped identifiers and requires verified removal before a new attempt',()=>{
 const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const store=createRestaurantOrderDecisionStore({storage,cryptoObject:{randomUUID:()=>session}}),scope=business+':'+branch;
 const pending=store.begin(scope,id,1);
 assert.deepEqual(pending,{version:1,orderId:id,revision:1,key:session});
 assert.deepEqual(store.read(scope),pending);assert.equal(store.read(scope+':other'),null);
 assert.doesNotMatch([...values.values()].join(),/reason|phone|name|accepted|confirmed/);
 assert.throws(()=>store.begin(scope,id,1),/decision_pending/);
 storage.removeItem=()=>{};
 assert.equal(store.clear(scope,session),false);assert.deepEqual(store.read(scope),pending);
 storage.removeItem=key=>values.delete(key);
 assert.equal(store.clear(scope,session),true);assert.equal(store.read(scope),null);
 const failing=createRestaurantOrderDecisionStore({storage:{getItem(){throw Error('blocked');}},cryptoObject:{randomUUID:()=>session}});
 assert.throws(()=>failing.begin(scope,id,1),/decision_storage/);
});

test('Order notifications use the existing bell and disclose no customer contact or name',()=>{
 const render=(type,role)=>{const grant={id:business,name:'Restaurante',businessType:type,role};return renderShopScreen({
  account:{userId:session},grants:[grant],grant,branches:[{id:branch,name:'Principal'}],branchId:branch,
  data:{products:[],sessions:[],sales:[]},cart:[],view:'counter',method:'cash',discount:'0',query:'',feedback:'',pending:null,
  orderNotices:queue,notificationsOpen:true,restaurant:{tables:[],tabs:[]}});};
 const html=render('restaurant','cashier');
 assert.match(html,/Notificações: 1 alerta\(s\)/);assert.match(html,/data-order-notice=/);
 assert.match(html,/Pedido digital recebido/);assert.doesNotMatch(html,/Cliente &lt;b&gt;|258\*+/);
 for(const [type,role] of [['pharmacy','cashier'],['retail','cashier'],['restaurant','kitchen'],['restaurant','stock']]){
  assert.doesNotMatch(render(type,role),/data-order-notice=/);
 }
});

test('The internal order queue uses authenticated, scoped, no-store RPCs',async()=>{
 const calls=[],json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.includes('/auth/v1/token?'))return json({access_token:'test-staff-token',expires_in:3600,user:{id:session}});
  if(url.endsWith('/auth/v1/user'))return json({id:session,email:'caixa@example.org'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'cashier',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  if(url.endsWith('/rpc/pronto_restaurant_guest_order_queue'))return json(queue);
  return json([]);
 };
 const client=createProntoIdentity({...prontoSupabaseConfig,fetchImpl,storage:null});
 await assert.rejects(client.restaurantGuestOrderQueue(business,branch),/unauthorized/);assert.equal(calls.length,0);
 await client.signIn('caixa@example.org','test-password');
 await client.restaurantGuestOrderQueue(business,branch);
 const read=calls.at(-1);assert.equal(read.options.method,'POST');assert.equal(read.options.cache,'no-store');
 assert.equal(read.options.headers.Authorization,'Bearer test-staff-token');
 assert.deepEqual(JSON.parse(read.options.body),{p_business:business,p_branch:branch});
 const before=calls.length;await assert.rejects(client.restaurantGuestOrderQueue('bad',branch),/restaurant_scope/);
 assert.equal(calls.length,before);
});
