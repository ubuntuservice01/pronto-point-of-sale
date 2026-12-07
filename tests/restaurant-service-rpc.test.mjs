import test from 'node:test';
import assert from 'node:assert/strict';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {createRestaurantGuestClient} from '../src/restaurant-guest.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';
import {normalizeGuestServiceResponse,normalizeRestaurantServiceQueue} from '../src/restaurant-service-model.js';

const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const [user,business,branch,requestId,tab,table,slug,session,key]=[1,2,3,4,5,6,7,8,9].map(id);
const at='2026-12-07T15:00:00Z',later='2026-12-07T15:01:00Z';
const base=()=>({id:requestId,kind:'waiter',status:'pending',revision:1,created_at:at,updated_at:at,
 acknowledged_at:null,resolved_at:null,cancelled_at:null});
const staffRequest=()=>({...base(),tab_id:tab,table_id:table,table_name:'Mesa 1',reason:null});
const guestRequest=()=>({...base(),key});
const bill=()=>({requested:false,requested_at:null});
const guestSnapshot=()=>({version:1,generated_at:at,session_id:session,requests:[guestRequest()],
 bill:{...bill(),can_request:true},allowed_kinds:['waiter','cutlery','napkins','assistance','bill'],has_more:false});
const queue=()=>({version:1,generated_at:at,requests:[staffRequest()],pending_count:1,acknowledged_count:0,
 total_count:1,has_more:false,next_cursor:null});
const decision=()=>({request:{...staffRequest(),status:'acknowledged',revision:2,acknowledged_at:later,updated_at:later},duplicate:false});
const input=()=>({requestId,revision:1,action:'acknowledge',key,reason:''});
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
function staffApi(){
 const calls=[];let reply=queue();
 const client=createProntoIdentity({...prontoSupabaseConfig,storage:null,fetchImpl:async(url,options)=>{
  calls.push({url,options,body:options.body?JSON.parse(options.body):null});
  if(url.includes('/auth/v1/token?'))return json({access_token:'staff-service-test-token',expires_in:3600,user:{id:user}});
  if(url.endsWith('/auth/v1/user'))return json({id:user,email:'staff@example.test'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'cashier',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  return json(reply);
 }});
 return {client,calls,respond:value=>{reply=value;},signIn:()=>client.signIn('staff@example.test','test-password')};
}
function guestApi({saved=true,claim=false}={}){
 const calls=[];let reply=guestSnapshot();
 const secret='a'.repeat(64),storage={getItem:storageKey=>saved&&storageKey==='pronto.restaurant.guest.v1:'+slug?
  JSON.stringify({version:1,secret,...(claim?{claimSecret:'b'.repeat(64)}:{})}):null};
 const client=createRestaurantGuestClient({storage,fetchImpl:async(url,options)=>{
  calls.push({url,options,body:JSON.parse(options.body)});return json(reply);
 }});
 return {client,calls,secret,respond:value=>{reply=value;}};
}

test('Service staff reads and writes require authentication and transmit a narrow tenant/branch contract',async()=>{
 const api=staffApi();
 await assert.rejects(api.client.restaurantServiceQueue(business,branch),/unauthorized/);
 await assert.rejects(api.client.restaurantServiceDecide(business,branch,input()),/unauthorized/);
 await assert.rejects(api.client.restaurantServiceLookup(business,branch,requestId,key),/unauthorized/);
 assert.equal(api.calls.length,0);await api.signIn();
 await api.client.restaurantServiceQueue(business,branch,{cursor:{created_at:at,id:requestId,secret:'DO_NOT_SEND'}});
 assert.deepEqual(api.calls.at(-1).body,{p_business:business,p_branch:branch,p_after_created_at:at,p_after_id:requestId});
 api.respond(decision());await api.client.restaurantServiceDecide(business,branch,{...input(),actor:user,tab_id:tab});
 const write=api.calls.at(-1);
 assert.deepEqual(write.body,{p_business:business,p_branch:branch,p_request:requestId,p_revision:1,p_action:'acknowledge',p_key:key,p_reason:''});
 assert.equal(write.options.method,'POST');assert.equal(write.options.cache,'no-store');
 assert.equal(write.options.headers.Authorization,'Bearer staff-service-test-token');
 api.respond({request:decision().request,matched:true});await api.client.restaurantServiceLookup(business,branch,requestId,key);
 assert.deepEqual(api.calls.at(-1).body,{p_business:business,p_branch:branch,p_request:requestId,p_key:key});
});

test('Service staff wrappers reject invalid cursor, revision, scope, action and cancellation reason before sending',async()=>{
 const api=staffApi();await api.signIn();const count=api.calls.length;
 for(const cursor of [{id:requestId,created_at:'tomorrow'},{id:'invalid',created_at:at},{id:requestId}])
  await assert.rejects(api.client.restaurantServiceQueue(business,branch,{cursor}),/restaurant_service_invalid/);
 for(const patch of [{requestId:'bad'},{revision:0},{revision:1.1},{revision:2**31},{key:'bad'},
  {action:'pay'},{action:'cancel',reason:' '},{reason:'x'.repeat(181)}])
  await assert.rejects(api.client.restaurantServiceDecide(business,branch,{...input(),...patch}),/restaurant_service_invalid/);
 await assert.rejects(api.client.restaurantServiceQueue('bad',branch),/restaurant_service_invalid/);
 await assert.rejects(api.client.restaurantServiceLookup(business,'bad',requestId,key),/restaurant_service_invalid/);
 assert.equal(api.calls.length,count);
});

test('Service staff PIN lock blocks queue, decisions and receipt lookup without a request',async()=>{
 const api=staffApi();await api.signIn();api.client.lockScreen();const count=api.calls.length;
 await assert.rejects(api.client.restaurantServiceQueue(business,branch));
 await assert.rejects(api.client.restaurantServiceDecide(business,branch,input()));
 await assert.rejects(api.client.restaurantServiceLookup(business,branch,requestId,key));
 assert.equal(api.calls.length,count);
});

test('Decision receipts must match the selected request, expected revision and action',async()=>{
 const api=staffApi();await api.signIn();
 for(const patch of [{id:tab},{revision:3},{status:'pending',acknowledged_at:null},{acknowledged_at:null}]){
  api.respond({...decision(),request:{...decision().request,...patch}});
  await assert.rejects(api.client.restaurantServiceDecide(business,branch,input()),/restaurant_service_response/);
 }
 api.respond({...decision(),duplicate:true});assert.equal((await api.client.restaurantServiceDecide(business,branch,input())).duplicate,true);
 api.respond({request:null,matched:false});assert.equal((await api.client.restaurantServiceLookup(business,branch,requestId,key)).matched,false);
 api.respond({request:staffRequest(),matched:false});await assert.rejects(api.client.restaurantServiceLookup(business,branch,requestId,key),/restaurant_service_response/);
 api.respond({request:{...staffRequest(),id:tab},matched:true});await assert.rejects(api.client.restaurantServiceLookup(business,branch,requestId,key),/restaurant_service_response/);
});

test('Guest service is a no-store capability POST and never includes credentials in URLs or identity supplied by the caller',async()=>{
 const api=guestApi(),controller=new AbortController();
 const snapshot=await api.client.service(slug,'snapshot',{session_id:user},{signal:controller.signal});
 assert.equal(snapshot.session_id,session);
 assert.deepEqual(api.calls[0].body,{p_slug:slug,p_secret:api.secret,p_action:'snapshot',p_data:{}});
 api.respond({request:{...guestRequest(),kind:'cutlery'},duplicate:false,bill:bill()});
 await api.client.service(slug,'request',{key,kind:'cutlery',confirmed:false,session_id:user,tab_id:tab,p_secret:'spoof',total_cents:0});
 assert.deepEqual(api.calls.at(-1).body,{p_slug:slug,p_secret:api.secret,p_action:'request',p_data:{key,kind:'cutlery',confirmed:false}});
 for(const call of api.calls){
  assert.equal(call.options.method,'POST');assert.equal(call.options.cache,'no-store');
  assert.equal(call.options.credentials,'omit');assert.equal(call.options.referrerPolicy,'no-referrer');
  assert.equal(call.options.redirect,'error');assert.ok(!call.url.includes(api.secret));
  assert.equal(call.options.headers.Authorization,undefined);
 }
 assert.equal(api.calls[0].options.signal,controller.signal);
});

test('Guest service rejects missing credentials, staged rotation and invalid actions before transport',async()=>{
 for(const options of [{saved:false},{claim:true}]){
  const api=guestApi(options);await assert.rejects(api.client.service(slug),/guest_unavailable/);assert.equal(api.calls.length,0);
 }
 const api=guestApi();
 for(const [action,data] of [['delete',{}],['request',{key,kind:'pay',confirmed:true}],
  ['request',{key,kind:'bill'}],['request',{key,kind:'bill',confirmed:1}],['request',{key:'bad',kind:'waiter'}],['lookup',{}]])
  await assert.rejects(api.client.service(slug,action,data),/restaurant_service_invalid/);
 await assert.rejects(api.client.service('bad'),/guest_invalid_slug|guest_storage_unavailable/);
 assert.equal(api.calls.length,0);
});

test('Guest bill request requires explicit confirmation and keeps the same receipt key for recovery',async()=>{
 const api=guestApi();api.respond({request:{...guestRequest(),kind:'bill'},duplicate:false,bill:{requested:true,requested_at:at}});
 assert.equal((await api.client.service(slug,'request',{key,kind:'bill',confirmed:true})).bill.requested,true);
 api.respond({request:{...guestRequest(),kind:'bill'},matched:true});
 assert.equal((await api.client.service(slug,'lookup',{key})).request.key,key);
 assert.deepEqual(api.calls.at(-1).body,{p_slug:slug,p_secret:api.secret,p_action:'lookup',p_data:{key}});
 api.respond({request:{...guestRequest(),key:requestId},matched:true});
 await assert.rejects(api.client.service(slug,'lookup',{key}),/restaurant_service_response/);
});

test('Exact guest retry after a session ends can confirm its original receipt without returning current account data',async()=>{
 const api=guestApi();
 api.respond({request:{...guestRequest(),kind:'bill'},duplicate:true,recovery:true,bill:{private_total:'PRIVATE'}});
 const result=await api.client.service(slug,'request',{key,kind:'bill',confirmed:true});
 assert.equal(result.recovery,true);assert.equal(result.duplicate,true);assert.equal(result.bill,undefined);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|private_total/);
 api.respond({request:{...guestRequest(),kind:'bill'},duplicate:false,recovery:true});
 await assert.rejects(api.client.service(slug,'request',{key,kind:'bill',confirmed:true}),/restaurant_service_response/);
 api.respond({request:guestRequest(),duplicate:false,bill:bill()});
 await assert.rejects(api.client.service(slug,'request',{key,kind:'bill',confirmed:true}),/restaurant_service_response/);
});

test('Guest DTOs discard contact, table ownership and secret fields, including reduced receipts after session end',()=>{
 const snapshot=guestSnapshot();snapshot.contact='PRIVATE';snapshot.requests[0].session_secret='PRIVATE';snapshot.bill.table_total='PRIVATE';
 assert.doesNotMatch(JSON.stringify(normalizeGuestServiceResponse('snapshot',snapshot)),/PRIVATE|contact|session_secret|table_total/);
 const reduced={id:requestId,key,kind:'bill',status:'resolved',created_at:at,updated_at:later,customer_phone:'PRIVATE',tab_id:tab};
 assert.deepEqual(normalizeGuestServiceResponse('lookup',{matched:true,request:reduced},{key}),
  {matched:true,request:{id:requestId,kind:'bill',status:'resolved',created_at:at,updated_at:later,key}});
 assert.throws(()=>normalizeGuestServiceResponse('snapshot',{...guestSnapshot(),requests:[reduced]}),/restaurant_service_response/);
});

test('Guest snapshots fail closed for unknown states, duplicate rows, impossible bill flags or kinds',()=>{
 for(const patch of [{version:2},{generated_at:null},{has_more:true},{allowed_kinds:['bill','bill']},
  {allowed_kinds:['pay']},{requests:[guestRequest(),guestRequest()]},
  {requests:[{...guestRequest(),status:'paid'}]},{bill:{requested:true,requested_at:null,can_request:true}}])
  assert.throws(()=>normalizeGuestServiceResponse('snapshot',{...guestSnapshot(),...patch}),/restaurant_service_response/);
 assert.throws(()=>normalizeGuestServiceResponse('lookup',{matched:false,request:guestRequest()}),/restaurant_service_response/);
 assert.throws(()=>normalizeGuestServiceResponse('request',{request:guestRequest(),duplicate:false,bill:bill()},{key:requestId}),/restaurant_service_response/);
});

test('Staff service pages preserve scoped counts and validate pagination while stripping personal data',()=>{
 const raw=queue();raw.requests[0].customer_phone='PRIVATE';raw.session_secret='PRIVATE';
 assert.doesNotMatch(JSON.stringify(normalizeRestaurantServiceQueue(raw)),/PRIVATE|customer_phone|session_secret/);
 const paginated={...queue(),pending_count:2,total_count:2,has_more:true,next_cursor:{created_at:at,id:requestId}};
 assert.deepEqual(normalizeRestaurantServiceQueue(paginated).next_cursor,{created_at:at,id:requestId});
 for(const patch of [{pending_count:2},{total_count:0,pending_count:0},{requests:[staffRequest(),staffRequest()]},
  {has_more:true,next_cursor:null},{next_cursor:{created_at:at,id:requestId}},
  {has_more:true,next_cursor:{created_at:at,id:table}},{requests:[{...staffRequest(),status:'resolved',resolved_at:later}]}])
  assert.throws(()=>normalizeRestaurantServiceQueue({...queue(),...patch}),/restaurant_service_response/);
});
