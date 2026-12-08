import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRestaurantLoyaltyAdmin,loyaltyFormData} from '../src/restaurant-loyalty-admin.js';

const fake=(data)=>{
 const original=globalThis.FormData;
 globalThis.FormData=class {get(k){return data[k]??null;}has(k){return Object.hasOwn(data,k);}};
 return {restore:()=>{globalThis.FormData=original;}};
};
function parse(data,action){const s=fake(data);try{return loyaltyFormData({},action);}finally{s.restore();}}

test('challenge rule follows the three visits in 30 days example',()=>{
 assert.deepEqual(parse({kind:'frequency',points:'5',min_spend:'1000',visits_required:'3',window_days:'30',priority:'2'},'rule'),
  {kind:'frequency',points:5,min_spend_cents:100000,visits_required:3,window_days:30,priority:2});
});
test('rejects invalid and financially unsafe rules',()=>{
 for(const v of [
  {kind:'visit',visits_required:'3'}, {kind:'frequency',visits_required:'1'},
  {points:'-1'}, {points:'0'}, {min_spend:'0'}, {min_spend:'12.345'},
  {window_days:'366'},{priority:'-1'}
 ])assert.throws(()=>parse({kind:'frequency',points:'5',min_spend:'1000',visits_required:'3',window_days:'30',priority:'0',...v},'rule'));
});
test('in-person verification requires authorised session and explicit presence',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 assert.deepEqual(parse({session_id:id,present:'on'},'verify'),{session_id:id,present:true});
 assert.throws(()=>parse({session_id:id},'verify'));
 assert.throws(()=>parse({session_id:'fake',present:'on'},'verify'));
});
test('reward admin defaults to unavailable without a loaded snapshot',()=>{
 assert.match(renderRestaurantLoyaltyAdmin(null),/indisponível/);
 assert.equal(renderRestaurantLoyaltyAdmin({}, {role:'kitchen'}),'');
});
test('escapes user-supplied labels and hides management from cashier',()=>{
 const value={enabled:true,total_members:1,total_visits:1,points_issued:5,rules:[{
  kind:'frequency',visits_required:3,window_days:30,min_spend_cents:100000,points:5,version:1}]};
 const html=renderRestaurantLoyaltyAdmin(value,{role:'cashier',guestQueue:{sessions:[{
  id:'aaaabbbb-cccc-4ddd-8eee-ffffffffffff',status:'authorized',table_name:'<img src=x onerror=alert(1)>',reference:'ABC123'}]}});
 assert.match(html,/ABC123/);
 assert.ok(!html.includes('<img src=x'));
 assert.ok(!html.includes('Nova regra de fidelização'));
});

test('campaign suspension validates version and identity without deleting rules',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 assert.deepEqual(parse({rule_key:id,expected_version:'2'},'pause'),{rule_key:id,expected_version:2});
 assert.throws(()=>parse({rule_key:id,expected_version:'0'},'pause'));
 assert.throws(()=>parse({rule_key:'wrong',expected_version:'1'},'pause'));
 const html=renderRestaurantLoyaltyAdmin({enabled:true,total_members:0,total_visits:0,points_issued:0,
  rules:[{rule_key:id,version:2,enabled:true,kind:'visit',points:5,min_spend_cents:100,visits_required:1,window_days:30}]});
 assert.match(html,/Suspender/);
});

test('only non-financial rewards can be authored in merchant form',()=>{
 assert.deepEqual(parse({name:'Atendimento VIP',description:'Prioridade de atendimento',points_cost:'3'},'reward_create'),
  {name:'Atendimento VIP',description:'Prioridade de atendimento',points_cost:3});
 assert.throws(()=>parse({name:'X',description:'',points_cost:'3'},'reward_create'));
 assert.throws(()=>parse({name:'Prémio',description:'',points_cost:'0'},'reward_create'));
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 assert.deepEqual(parse({reward_id:id,enabled:'true'},'reward_toggle'),{reward_id:id,enabled:true});
 assert.throws(()=>parse({reward_id:'fake',enabled:'true'},'reward_toggle'));
});
test('merchant sees only benefit names escaped and catalog activation controls',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 const state={enabled:true,total_members:0,total_visits:0,points_issued:0,rules:[],
  rewards:[{id,name:'<svg onload=alert(1)>',points_cost:3,enabled:false}]};
 const html=renderRestaurantLoyaltyAdmin(state,{role:'owner'});
 assert.ok(!html.includes('<svg'));
 assert.match(html,/Criar benefício/);
 assert.match(html,/Activar/);
 assert.doesNotMatch(renderRestaurantLoyaltyAdmin(state,{role:'cashier'}),/Criar benefício/);
});

test('cashier can refresh and approve requests, without owner-only controls',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 assert.deepEqual(parse({},'reward_refresh'),{});
 assert.deepEqual(parse({request_id:id},'reward_approve'),{request_id:id});
 assert.throws(()=>parse({request_id:'bad'},'reward_reject'));
 const html=renderRestaurantLoyaltyAdmin({enabled:true,total_members:1,total_visits:1,points_issued:5,rules:[],rewards:[],
  pendingRewards:[{id,session_reference:'AB123456',reward_name:'<script>alert(1)</script>',points_cost:3}]},{role:'cashier'});
 assert.match(html,/Actualizar pedidos/);assert.match(html,/Autorizar benefício/);
 assert.match(html,/Recusar pedido/);assert.match(html,/AB123456/);
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('Criar benefício'));
});

test('cashier can confirm delivery but not mark benefits as paid',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 assert.deepEqual(parse({request_id:id},'reward_fulfill'),{request_id:id});
 const html=renderRestaurantLoyaltyAdmin({enabled:true,total_members:1,total_visits:1,points_issued:5,
  rules:[],rewards:[],pendingRewards:[],awaitingDelivery:[{id,session_reference:'ABCD1234',reward_name:'Fila prioritária',points_cost:3}]},{role:'cashier'});
 assert.match(html,/Confirmar benefício entregue/);
 assert.match(html,/ABCD1234/);
});

test('company settings and balances require explicit server-side company scope',()=>{
 const base={enabled:true,total_members:12345,total_visits:4,points_issued:98765,company_metrics_visible:false,can_configure_program:false};
 const html=renderRestaurantLoyaltyAdmin(base,{role:'manager'});
 assert.doesNotMatch(html,/12345|98765|data-loyalty-action="configure"/);
 assert.match(html,/4 visitas desta filial/);
 assert.match(html,/Nova regra de fidelização/);
 const allowed=renderRestaurantLoyaltyAdmin({...base,company_metrics_visible:true,can_configure_program:true},{role:'owner'});
 assert.match(allowed,/12345/);
 assert.match(allowed,/98765/);
 assert.match(allowed,/data-loyalty-action="configure"/);
 assert.doesNotMatch(renderRestaurantLoyaltyAdmin({...base,can_configure_program:true},{role:'cashier'}),/data-loyalty-action="configure"/);
});
