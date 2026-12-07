import test from 'node:test';
import assert from 'node:assert/strict';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';

const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';
const [user,business,branch,other,tab]=[1,2,3,4,5].map(id);
const at='2026-12-07T13:00:00.000Z';
const order=n=>({id:id(100+n),tab_id:tab,branch_id:branch,service_sector:'kitchen',kitchen_status:'queued',added_at:at,eta_priority:0});
const page=()=>({branches:[{id:branch,name:'Principal'}],orders:Array.from({length:50},(_,n)=>order(n)),has_more:true,
 next_cursor:{id:id(149),time:at,priority:0,state:'queued'}});
function setup(){
 const calls=[];let response;
 const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.includes('/auth/v1/token?'))return json({access_token:'kitchen-token',expires_in:3600,user:{id:user}});
  if(url.endsWith('/auth/v1/user'))return json({id:user,email:'kitchen@example.test'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'cashier',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  return json(response);
 };
 const client=createProntoIdentity({...prontoSupabaseConfig,fetchImpl,storage:null});
 return {client,calls,respond:value=>{response=value;},signIn:()=>client.signIn('kitchen@example.test','test-password')};
}

test('priority queue carries state and priority cursors and remains authenticated and PIN guarded',async()=>{
 const api=setup();await assert.rejects(api.client.kitchenEtaQueue(business,branch),/unauthorized/);assert.equal(api.calls.length,0);
 await api.signIn();api.respond(page());const result=await api.client.kitchenEtaQueue(business,branch);
 assert.equal(result.orders.length,50);
 const first=api.calls.at(-1);assert.match(first.url,/pronto_kitchen_eta_queue$/);assert.equal(first.options.headers.Authorization,'Bearer kitchen-token');assert.equal(first.options.cache,'no-store');
 assert.deepEqual(JSON.parse(first.options.body),{p_business:business,p_branch:branch,p_after_time:null,p_after_id:null,p_after_priority:null,p_after_state:null});
 api.respond({branches:page().branches,orders:[order(50)],has_more:false,next_cursor:null});
 await api.client.kitchenEtaQueue(business,branch,result.next_cursor);
 assert.deepEqual(JSON.parse(api.calls.at(-1).options.body),{p_business:business,p_branch:branch,p_after_time:at,p_after_id:id(149),p_after_priority:0,p_after_state:'queued'});
 const count=api.calls.length;api.client.lockScreen();await assert.rejects(api.client.kitchenEtaQueue(business,branch));assert.equal(api.calls.length,count);
});

test('invalid cursors never hit the API and malformed scope or continuation responses fail closed',async()=>{
 const api=setup();await api.signIn();const before=api.calls.length;
 for(const cursor of [{id:id(100),time:at},{id:id(100),time:at,priority:11,state:'queued'},
  {id:id(100),time:at,priority:1,state:'preparing'},{id:id(100),time:at,priority:0,state:'ready'},
  {id:'wrong',time:at,priority:0,state:'queued'}])await assert.rejects(api.client.kitchenEtaQueue(business,branch,cursor),/kitchen_scope/);
 assert.equal(api.calls.length,before);
 for(const mutate of [raw=>raw.orders[0].branch_id=other,raw=>raw.orders[0].service_sector='bar',
  raw=>raw.next_cursor.id=id(999),raw=>raw.next_cursor.priority=5,raw=>raw.next_cursor.state='preparing',
  raw=>raw.orders.pop(),raw=>raw.has_more=false]){
  const raw=page();mutate(raw);api.respond(raw);await assert.rejects(api.client.kitchenEtaQueue(business,branch),/kitchen_invalid_response/);
 }
});

test('daily kitchen history retains its existing chronological endpoint and counts',async()=>{
 const api=setup();await api.signIn();api.respond({branches:page().branches,orders:[{...order(0),kitchen_status:'ready'}],has_more:false,date:'2026-12-07',counts:{total:1,ready:1}});
 const result=await api.client.kitchenEtaQueue(business,null,null,true);
 assert.equal(result.counts.ready,1);assert.match(api.calls.at(-1).url,/pronto_kitchen_today$/);
 assert.deepEqual(JSON.parse(api.calls.at(-1).options.body),{p_business:business,p_branch:null,p_after_time:null,p_after_id:null});
});
