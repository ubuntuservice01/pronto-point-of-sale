import test from 'node:test';
import assert from 'node:assert/strict';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';
import {restaurantReadyOrders,restaurantOrderNoticeCount} from '../src/restaurant-service-notices.js';
import {renderShopNotificationPanel} from '../src/supabase-shop-ui.js';

const [user,business,branch,orderId,key,tab,itemId]=[1,2,3,4,5,6,7].map(n=>`${n}`.repeat(8)+'-'+`${n}`.repeat(4)+'-4'+`${n}`.repeat(3)+'-8'+`${n}`.repeat(3)+'-'+`${n}`.repeat(12));
const item={name:'Prato',unit:'un',quantity:1,price_cents:1000,unit_total_cents:1100,line_total_cents:1100,note:'',
 extras:[{name:'Extra',quantity:1,price_cents:100}],line_index:0,decision_status:'accepted',service_status:'queued',
 preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null};
const decision={id:orderId,revision:2,status:'accepted',actionable:false,can_reject:false,invalid_reason:null,
 created_at:'2026-12-07T11:00:00Z',decided_at:'2026-12-07T11:01:00Z',decision_key:key,reason:null,
 total_cents:1100,accepted_total_cents:1100,items:[item]};
function setup(){
 const calls=[];let response;
 const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.includes('/auth/v1/token?'))return json({access_token:'counter-token',expires_in:3600,user:{id:user}});
  if(url.endsWith('/auth/v1/user'))return json({id:user,email:'counter@example.test'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'cashier',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  return json(response);
 };
 const client=createProntoIdentity({...prontoSupabaseConfig,fetchImpl,storage:null});
 return {client,calls,respond:value=>{response=value;},signIn:()=>client.signIn('counter@example.test','test-password')};
}
const input={orderId,revision:1,key,accepted:[0],reason:'',confirmed:true};

test('Digital decisions use authenticated POST, preserve operation keys and fail closed under PIN lock',async()=>{
 const api=setup();
 await assert.rejects(api.client.restaurantGuestOrderDecide(business,branch,input),/unauthorized/);
 assert.equal(api.calls.length,0);
 await api.signIn();api.respond(decision);
 const result=await api.client.restaurantGuestOrderDecide(business,branch,input);
 assert.equal(result.accepted_total_cents,1100);
 const write=api.calls.at(-1);
 assert.equal(write.options.method,'POST');assert.equal(write.options.cache,'no-store');
 assert.equal(write.options.headers.Authorization,'Bearer counter-token');
 assert.deepEqual(JSON.parse(write.options.body),{p_business:business,p_branch:branch,p_order:orderId,p_revision:1,
  p_key:key,p_accepted:[0],p_reason:'',p_confirmed:true});
 const count=api.calls.length;
 for(const invalid of [{...input,confirmed:false},{...input,accepted:[0,0]},{...input,accepted:[20]},
  {...input,revision:0},{...input,key:'not-a-key'}])
  await assert.rejects(api.client.restaurantGuestOrderDecide(business,branch,invalid),/restaurant_order_decision/);
 assert.equal(api.calls.length,count);
 api.client.lockScreen();
 await assert.rejects(api.client.restaurantGuestOrderLookup(business,branch,{orderId,key}));
 await assert.rejects(api.client.restaurantGuestItemDeliver(business,branch,tab,itemId));
 assert.equal(api.calls.length,count);
});

test('Decision and lookup responses must match both the requested order and exact decision key',async()=>{
 const api=setup();await api.signIn();
 for(const changed of [{id:tab},{decision_key:tab},{revision:3}]){
  api.respond({...decision,...changed});
  await assert.rejects(api.client.restaurantGuestOrderDecide(business,branch,input),/restaurant_order_response/);
 }
 api.respond({order:decision,matched:true});
 assert.equal((await api.client.restaurantGuestOrderLookup(business,branch,{orderId,key})).matched,true);
 api.respond({order:{...decision,decision_key:tab},matched:false});
 assert.equal((await api.client.restaurantGuestOrderLookup(business,branch,{orderId,key})).matched,false);
 api.respond({order:decision,matched:false});
 await assert.rejects(api.client.restaurantGuestOrderLookup(business,branch,{orderId,key}),/restaurant_order_response/);
 api.respond({order:{...decision,id:tab},matched:true});
 await assert.rejects(api.client.restaurantGuestOrderLookup(business,branch,{orderId,key}),/restaurant_order_response/);
});

test('Ready delivery uses the scoped digital RPC and requires the server timestamp and item identity',async()=>{
 const api=setup();await api.signIn();
 api.respond({id:itemId,status:'delivered',delivered_at:'2026-12-07T11:15:00Z',duplicate:false});
 assert.equal((await api.client.restaurantGuestItemDeliver(business,branch,tab,itemId)).status,'delivered');
 const write=api.calls.at(-1);
 assert.match(write.url,/pronto_restaurant_guest_item_deliver$/);
 assert.deepEqual(JSON.parse(write.options.body),{p_business:business,p_branch:branch,p_tab:tab,p_item:itemId});
 for(const changed of [{id:tab},{status:'ready'},{delivered_at:null}]){
  api.respond({id:itemId,status:'delivered',delivered_at:'2026-12-07T11:15:00Z',...changed});
  await assert.rejects(api.client.restaurantGuestItemDeliver(business,branch,tab,itemId),/restaurant_invalid_response/);
 }
});

test('The existing bell groups ready lines by order and removes delivered or cancelled work',()=>{
 const ready={...decision,table_name:'Mesa <1>',reference:'ABCD1234',items:[{...item,service_status:'ready'},
  {...item,line_index:1,service_status:'ready'}]};
 const queue={pending_count:2,orders:[ready,{...ready,id:tab,items:[{...item,service_status:'delivered'}]},
  {...ready,id:itemId,items:[{...item,service_status:'cancelled'}]}]};
 assert.equal(restaurantReadyOrders(queue).length,1);assert.equal(restaurantOrderNoticeCount(queue),3);
 const html=renderShopNotificationPanel({stock:{total:0,items:[]},orders:queue,canViewAlerts:false});
 assert.match(html,/3 alerta\(s\)/);assert.match(html,/Pedido pronto para entrega/);assert.match(html,/Mesa &lt;1&gt;/);
 assert.equal((html.match(/Pedido pronto para entrega/g)||[]).length,1);
 ready.items.forEach(line=>line.service_status='delivered');
 assert.equal(restaurantOrderNoticeCount(queue),2);
 assert.equal(restaurantOrderNoticeCount(null),0);
});
