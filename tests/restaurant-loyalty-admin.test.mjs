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

test('financial drafts validate decimal amounts, points and validity',()=>{
 const base={name:'Desconto cliente',kind:'fixed_discount',points_cost:'10',min_spend:'100,00',valid_days:'30',discount:'25.50'};
 assert.deepEqual(parse(base,'reward_financial_create'),{name:'Desconto cliente',description:'',kind:'fixed_discount',points_cost:10,min_spend_cents:10000,valid_days:30,discount_cents:2550});
 assert.equal(parse({...base,kind:'percent_discount',discount:'12.50'},'reward_financial_create').discount_bps,1250);
 for(const patch of [{discount:'0'},{discount:'1.005'},{points_cost:'-1'},{valid_days:'366'},{kind:'percent_discount',discount:'100.01'},{kind:'free_product',product_id:'wrong'}])assert.throws(()=>parse({...base,...patch},'reward_financial_create'));
});
test('financial catalog is locked and only owners or managers can create drafts',()=>{
 const s={financial_drafts_supported:true,rewards:[{id:'aaaabbbb-cccc-4ddd-8eee-ffffffffffff',kind:'fixed_discount',name:'<svg onload=alert(1)>',points_cost:10,discount_cents:1000,enabled:false}]};
 const html=renderRestaurantLoyaltyAdmin(s);
 assert.match(html,/Bloqueado para resgate/);
 assert.match(html,/Guardar rascunho bloqueado/);
 assert.doesNotMatch(html,/<svg/);
 assert.doesNotMatch(html,/data-loyalty-action="reward_toggle"/);
 assert.doesNotMatch(renderRestaurantLoyaltyAdmin(s,{role:'cashier'}),/Guardar rascunho bloqueado/);
});

test('offer fiscal proposal does not allow inferred VAT or injected approval',()=>{
 const id='aaaabbbb-cccc-4ddd-8eee-ffffffffffff';
 const base={reward_id:id,expected_version:'0',tax_mode:'gratuitous_taxable',input_vat:'deducted',tax_reference:'Fundamento de teste',accounting_note:'Proposta contabilística de teste',basis:'50,00',rate:'16'};
 const parsed=parse({...base,approved:'true'},'offer_fiscal_review');
 assert.equal(parsed.basis_cents,5000);assert.equal(parsed.rate_bps,1600);assert.equal(parsed.approved,undefined);
 for(const patch of [{rate:'30.01'},{basis:'0'},{input_vat:'unknown'},{expected_version:'-1'},{tax_mode:'commercial_discount'}])assert.throws(()=>parse({...base,...patch},'offer_fiscal_review'));
 const proposal=parse({...base,tax_mode:'commercial_discount',basis:'',rate:'',input_vat:'unknown'},'offer_fiscal_review');
 assert.equal(proposal.basis_cents,undefined);assert.equal(proposal.rate_bps,undefined);
 const state={offer_review_supported:true,rewards:[{id,kind:'free_product',name:'Oferta de teste',offer_review:{version:1,created_at:'2026-12-08T00:00:00Z',snapshot:{product_name:'Produto',lot_number:'<svg onload=alert(1)>',unit_cost_cents:5000},proposal:{tax_mode:'gratuitous_taxable',input_vat:'deducted',proposed_vat_cents:800,tax_reference:'<script>bad</script>',accounting_note:'Proposta'}}}]};
 const html=renderRestaurantLoyaltyAdmin(state);
 assert.match(html,/Guardar proposta pendente/);assert.match(html,/Bloqueado para resgate/);assert.doesNotMatch(html,/<svg|<script>/);
 assert.doesNotMatch(renderRestaurantLoyaltyAdmin(state,{role:'manager'}),/Guardar proposta pendente/);
 assert.doesNotMatch(renderRestaurantLoyaltyAdmin(state,{role:'cashier'}),/Gestão fiscal dos produtos gratuitos/);
});
