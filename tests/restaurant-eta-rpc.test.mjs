import test from 'node:test';
import assert from 'node:assert/strict';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';

const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const [user,business,branch,item,tab,order]=[1,2,3,4,5,6].map(id);
const config=()=>({capacity:2,enabled:true,open_days:[1,2,3,4,5],opens_at:'08:00',closes_at:'22:00',batch_units:1,extra_batch_percent:100,history_min_samples:10,history_days:30,min_minutes:1,max_minutes:360,fallback_minutes:15,overdue_minutes:5});
const snapshot=()=>({version:1,generated_at:'2026-12-07T13:00:00Z',sectors:[{...config(),sector:'kitchen',revision:2,configured:true,available:true,reason:null}],products:[],
 items:[{item_id:item,tab_id:tab,order_id:order,line_index:0,sector:'kitchen',priority:3,priority_revision:2,available:true,reason:null,lower_minutes:28,upper_minutes:36,ready_at:'2026-12-07T13:32:00Z',updated_at:'2026-12-07T13:00:00Z',source:'base',sample_count:0,duration_minutes:20}]});
function setup(){
 const calls=[];let reply=snapshot();
 const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
 const client=createProntoIdentity({...prontoSupabaseConfig,storage:null,fetchImpl:async(url,options)=>{
  calls.push({url,options,body:options.body?JSON.parse(options.body):null});
  if(url.includes('/auth/v1/token?'))return json({access_token:'eta-manager-token',expires_in:3600,user:{id:user}});
  if(url.endsWith('/auth/v1/user'))return json({id:user,email:'manager@example.test'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'manager',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  return json(reply);
 }});
 return {client,calls,respond:value=>{reply=value;},signIn:()=>client.signIn('manager@example.test','test-password')};
}
const configure=()=>({sector:'kitchen',revision:1,config:config(),reason:'  Nova equipa de cozinha  '});
const prioritize=()=>({itemId:item,revision:1,priority:3,reason:'  Preparação prioritária autorizada  '});

test('ETA operations require authentication and transmit only the selected tenant, branch and expected revision',async()=>{
 const api=setup();
 await assert.rejects(api.client.restaurantEta(business,branch),/unauthorized/);
 await assert.rejects(api.client.configureRestaurantEta(business,branch,configure()),/unauthorized/);
 await assert.rejects(api.client.prioritizeRestaurantEta(business,branch,prioritize()),/unauthorized/);
 assert.equal(api.calls.length,0);await api.signIn();
 const input=configure();input.config.secret='PRIVATE';input.actor='UNTRUSTED';
 const value=await api.client.configureRestaurantEta(business,branch,input);assert.equal(value.sectors[0].revision,2);
 const write=api.calls.at(-1);assert.match(write.url,/pronto_restaurant_eta_configure$/);
 assert.deepEqual(write.body,{p_business:business,p_branch:branch,p_sector:'kitchen',p_revision:1,p_config:config(),p_reason:'Nova equipa de cozinha'});
 assert.equal(write.options.method,'POST');assert.equal(write.options.cache,'no-store');assert.equal(write.options.headers.Authorization,'Bearer eta-manager-token');
 const priority=await api.client.prioritizeRestaurantEta(business,branch,prioritize());assert.equal(priority.items[0].priority,3);assert.equal(priority.items[0].priority_revision,2);
 assert.deepEqual(api.calls.at(-1).body,{p_business:business,p_branch:branch,p_item:item,p_revision:1,p_priority:3,p_reason:'Preparação prioritária autorizada'});
 await api.client.restaurantEta(business,branch);assert.deepEqual(api.calls.at(-1).body,{p_business:business,p_branch:branch});
});

test('ETA configuration and priority reject invalid scopes, schedules, revisions and values before a network request',async()=>{
 const api=setup();await api.signIn();const count=api.calls.length;
 for(const change of [{sector:'other'},{revision:-1},{revision:2**31},{reason:'  a  '},{reason:'x'.repeat(181)},
  {config:{...config(),capacity:33}},{config:{...config(),open_days:[1,1]}},{config:{...config(),opens_at:'24:00'}},
  {config:{...config(),history_min_samples:2}},{config:{...config(),min_minutes:20,fallback_minutes:15}}])
  await assert.rejects(api.client.configureRestaurantEta(business,branch,{...configure(),...change}),/restaurant_eta_/);
 for(const change of [{itemId:'bad'},{revision:0},{revision:1.5},{priority:11},{priority:-11},{priority:0.5},{reason:''}])
  await assert.rejects(api.client.prioritizeRestaurantEta(business,branch,{...prioritize(),...change}),/restaurant_eta_priority/);
 await assert.rejects(api.client.restaurantEta('bad',branch),/restaurant_scope/);
 await assert.rejects(api.client.configureRestaurantEta(business,'bad',configure()),/restaurant_eta_config/);
 await assert.rejects(api.client.prioritizeRestaurantEta('bad',branch,prioritize()),/restaurant_eta_priority/);
 assert.equal(api.calls.length,count);
});

test('ETA mutation responses are fully normalized and PIN lock blocks reads and writes',async()=>{
 const api=setup();await api.signIn();const raw=snapshot();raw.customer_phone='PRIVATE';raw.items[0].session_secret='PRIVATE';api.respond(raw);
 const safe=await api.client.configureRestaurantEta(business,branch,configure());assert.doesNotMatch(JSON.stringify(safe),/PRIVATE|customer_phone|session_secret/);
 for(const malformed of [{...snapshot(),version:2},{...snapshot(),items:[{...snapshot().items[0],upper_minutes:2}]},{...snapshot(),generated_at:null}]){
  api.respond(malformed);await assert.rejects(api.client.configureRestaurantEta(business,branch,configure()),/restaurant_eta_response/);
  await assert.rejects(api.client.prioritizeRestaurantEta(business,branch,prioritize()),/restaurant_eta_response/);
 }
 const count=api.calls.length;api.client.lockScreen();
 await assert.rejects(api.client.restaurantEta(business,branch));await assert.rejects(api.client.configureRestaurantEta(business,branch,configure()));await assert.rejects(api.client.prioritizeRestaurantEta(business,branch,prioritize()));
 assert.equal(api.calls.length,count);
});
