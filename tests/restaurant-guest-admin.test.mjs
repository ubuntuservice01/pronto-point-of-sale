import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRestaurantTableQrs,normalizeRestaurantGuestQueue,restaurantGuestDecision,restaurantGuestTableLabel} from '../src/restaurant-guest-admin-model.js';
import {renderShopScreen} from '../src/supabase-shop-ui.js';
import {restaurantTableMap,renderRestaurantTabs} from '../src/restaurant-tabs-ui.js';
import {createProntoIdentity} from '../src/supabase-identity.js';
import {prontoSupabaseConfig} from '../src/pronto-supabase-config.js';
import {createPreviewServer} from '../scripts/dev.mjs';

const [business,branch,table,id,slug]=[1,2,3,4,5].map(n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12));
const session={id,table_id:table,table_name:'Mesa <1>',reference:'ABCD1234',status:'pending',
 created_at:'2026-12-07T10:00:00Z',expires_at:'2026-12-07T10:05:00Z',device:'Android · Chrome',tab_id:null,revision:1,table_occupied:false};
const queue={sessions:[session],pending_count:1,premium_active:true};
const qrs={business_name:'Restaurante',branch_name:'Principal',premium_active:true,
 tables:[{table_id:table,table_name:'Mesa 1',slug,active:true,revision:1}]};

test('Staff snapshots retain only authorized display fields and reject malformed/duplicate rows',()=>{
 const normalized=normalizeRestaurantGuestQueue({...queue,sessions:[{...session,token_hash:'private',secret:'private'}]});
 assert.equal(normalized.sessions[0].id,id);
 assert.ok(!JSON.stringify(normalized).includes('private'));
 assert.deepEqual(normalizeRestaurantTableQrs(qrs),qrs);
 assert.throws(()=>normalizeRestaurantTableQrs({...qrs,tables:[...qrs.tables,...qrs.tables]}));
 assert.throws(()=>normalizeRestaurantGuestQueue({...queue,sessions:[session,session]}));
 assert.throws(()=>normalizeRestaurantGuestQueue({...queue,sessions:[{...session,status:'admin'}]}));
 assert.throws(()=>normalizeRestaurantGuestQueue({...queue,sessions:[{...session,revision:NaN}]}));
});
test('Approval requires physical confirmation and other decisions require an auditable reason',()=>{
 const form=new FormData();form.set('session_id',id);form.set('revision','1');
 assert.throws(()=>restaurantGuestDecision(form,'approve'),/presença/);
 form.set('confirmed','on');
 assert.deepEqual(restaurantGuestDecision(form,'approve'),{sessionId:id,revision:1,action:'approve',confirmed:true,reason:''});
 assert.throws(()=>restaurantGuestDecision(form,'reject'),/motivo/);
 form.set('reason','Cliente não está presente');
 assert.equal(restaurantGuestDecision(form,'reject').reason,'Cliente não está presente');
 form.set('revision','1.5');assert.throws(()=>restaurantGuestDecision(form,'revoke'));
});
test('Pending device badges do not occupy a free table or expose another table session',()=>{
 const snapshot={tables:[{id:table,name:'Mesa 1',occupied:false}],tabs:[]};
 assert.equal(restaurantTableMap(snapshot)[0].status,'free');
 assert.equal(restaurantGuestTableLabel(queue,table),'1 acesso(s) pendente(s)');
 assert.equal(restaurantGuestTableLabel(queue,branch),'');
 const html=renderRestaurantTabs({snapshot,products:[],role:'cashier',session:null,openingRequired:true,
  view:'restaurant',tableMap:true,guestQueue:queue});
 assert.match(html,/data-state="free"/);assert.match(html,/1 acesso\(s\) pendente\(s\)/);
 assert.doesNotMatch(html,/data-state="occupied" aria-pressed/);
});
test('Guest notifications integrate the existing bell only for restaurant counter roles',()=>{
 const render=(type,role)=>{const grant={id:business,name:'Restaurante',businessType:type,role};return renderShopScreen({
  account:{userId:id},grants:[grant],grant,branches:[{id:branch,name:'Principal'}],branchId:branch,
  data:{products:[],sessions:[],sales:[]},cart:[],view:'counter',method:'cash',discount:'0',query:'',feedback:'',pending:null,
  guestNotices:queue,notificationsOpen:true,restaurant:{tables:[],tabs:[]}});};
 const html=render('restaurant','cashier');
 assert.match(html,/Notificações: 1 alerta\(s\)/);assert.match(html,/data-guest-notice=/);
 assert.match(html,/Mesa &lt;1&gt;/);assert.match(html,/data-restaurant-guest-admin/);
 for(const [type,role] of [['pharmacy','cashier'],['retail','cashier'],['restaurant','stock']])assert.doesNotMatch(render(type,role),/data-guest-notice=/);
});
test('Authenticated scoped RPCs validate requests before sending and never use anonymous staff calls',async()=>{
 const calls=[],json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.includes('/auth/v1/token?'))return json({access_token:'test-staff-token',expires_in:3600,user:{id}});
  if(url.endsWith('/auth/v1/user'))return json({id,email:'caixa@example.org'});
  if(url.endsWith('/rpc/pronto_admin_status'))return json(false);
  if(url.includes('/pronto_memberships?'))return json([{business_id:business,role:'cashier',active:true}]);
  if(url.includes('/pronto_businesses?'))return json([{id:business,name:'Restaurante',business_type:'restaurant',status:'active'}]);
  if(url.endsWith('/rpc/pronto_restaurant_table_qr'))return json(qrs);
  if(url.endsWith('/rpc/pronto_restaurant_guest_queue'))return json(queue);
  if(url.endsWith('/rpc/pronto_restaurant_guest_decide'))return json(session);
  return json([]);
 };
 const client=createProntoIdentity({...prontoSupabaseConfig,fetchImpl,storage:null});
 await assert.rejects(client.restaurantGuestQueue(business,branch),/unauthorized/);
 assert.equal(calls.length,0);
 await client.signIn('caixa@example.org','test-password');
 await client.restaurantGuestQueue(business,branch);await client.restaurantTableQr(business,branch);
 const before=calls.length;
 await assert.rejects(client.restaurantGuestDecide(business,branch,{sessionId:id,revision:1,action:'approve'}));
 await assert.rejects(client.restaurantTableQr(business,branch,'rotate',table));
 assert.equal(calls.length,before);
 await client.restaurantGuestDecide(business,branch,{sessionId:id,revision:1,action:'approve',confirmed:true});
 const write=calls.at(-1);assert.equal(write.options.method,'POST');
 assert.equal(write.options.headers.Authorization,'Bearer test-staff-token');
 assert.equal(write.options.cache,'no-store');
 assert.deepEqual(JSON.parse(write.options.body),{p_business:business,p_branch:branch,p_session:id,p_action:'approve',p_revision:1,p_confirmed:true,p_reason:''});
});
test('Public table directory route serves its own page with no-store and rejects writes',async()=>{
 const server=createPreviewServer(process.cwd());await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const url='http://127.0.0.1:'+server.address().port+'/mesa/?mesa='+slug;
  const response=await fetch(url);assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/^text\/html/);assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match(await response.text(),/id="guest-access"/);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
