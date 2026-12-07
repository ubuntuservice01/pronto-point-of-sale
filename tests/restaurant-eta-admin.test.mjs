import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStaffEta,mergeRestaurantEtaSnapshot,renderRestaurantEtaAdmin,renderRestaurantItemEta,renderRestaurantEtaPriority,restaurantPreparationOrder} from '../src/restaurant-eta-admin.js';

const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const at='2026-12-07T13:00:00.000Z';
const config=(sector='kitchen')=>({sector,revision:0,configured:false,capacity:0,enabled:true,open_days:[0,1,2,3,4,5,6],opens_at:'00:00',closes_at:'00:00',batch_units:1,extra_batch_percent:100,history_min_samples:10,history_days:30,min_minutes:1,max_minutes:360,fallback_minutes:15,overdue_minutes:5,available:false,reason:'unconfigured'});
const item=()=>({item_id:id(1),tab_id:id(2),order_id:id(3),line_index:0,sector:'kitchen',priority:0,priority_revision:1,available:true,reason:null,lower_minutes:28,upper_minutes:37,ready_at:'2026-12-07T13:32:00.000Z',updated_at:at,source:'base',sample_count:0,duration_minutes:20});
const snapshot=()=>({version:1,generated_at:at,sectors:[config(),config('bar')],items:[item()],products:[{product_id:id(4),sector:'kitchen',source:'history',sample_count:12,base_minutes:20,estimated_minutes:18}]});

test('staff ETA normalization allows only scoped operational fields',()=>{
 const raw=snapshot();Object.assign(raw,{phone:'secret',credentials:'secret'});Object.assign(raw.items[0],{customer_name:'secret',price_cents:123456,session_token:'secret'});
 const normalized=normalizeStaffEta(raw);
 assert.equal(normalized.items[0].lower_minutes,28);assert.equal(normalized.products[0].source,'history');
 assert.doesNotMatch(JSON.stringify(normalized),/secret|price_cents|customer_name/);
 raw.items[0].lower_minutes=900;assert.equal(normalized.items[0].lower_minutes,28);
});

test('malformed ETA and duplicate identities never reach preparation rendering',()=>{
 for(const mutate of [raw=>raw.items.push(item()),raw=>raw.sectors.push(config()),raw=>raw.items[0].tab_id='bad',
  raw=>raw.items[0].upper_minutes=10,raw=>raw.items[0].ready_at=null,raw=>raw.items[0].priority=11,
  raw=>raw.sectors[0].open_days=[1,1],raw=>raw.sectors[0].capacity=-1,raw=>raw.sectors[0].opens_at='25:00',
  raw=>raw.sectors[0].fallback_minutes=500,raw=>raw.products[0].source='invented']){
  const raw=snapshot();mutate(raw);assert.throws(()=>normalizeStaffEta(raw),/restaurant_eta_response/);
 }
 const raw=snapshot();Object.assign(raw.items[0],{available:false,reason:'zero_capacity',lower_minutes:null,upper_minutes:null,ready_at:null,source:null});
 assert.equal(normalizeStaffEta(raw).items[0].available,false);
});

test('ETA joins require both item and tab and a failed read removes older predictions',()=>{
 const eta=normalizeStaffEta(snapshot()),base={tabs:[{id:id(2),items:[{id:id(1),kitchen_status:'queued'}]},{id:id(5),items:[{id:id(1),kitchen_status:'queued'}]}]};
 const merged=mergeRestaurantEtaSnapshot(base,eta);
 assert.equal(merged.tabs[0].items[0].eta.lower_minutes,28);
 assert.equal(merged.tabs[0].items[0].eta.checked_at,at);
 assert.equal(merged.tabs[1].items[0].eta,null);
 assert.equal(base.tabs[0].items[0].eta,undefined);
 assert.equal(mergeRestaurantEtaSnapshot(merged,null).tabs[0].items[0].eta,null);
 const kitchen=mergeRestaurantEtaSnapshot({orders:[{id:id(1),tab_id:id(2)}]},eta);
 assert.equal(kitchen.orders[0].eta.upper_minutes,37);
});

test('settings use explicit unsaved suggestions and product source provenance',()=>{
 const eta=normalizeStaffEta(snapshot()),html=renderRestaurantEtaAdmin(eta,{role:'owner',products:[{id:id(4),name:'Pizza <img onerror=bad>'}]});
 assert.match(html,/Confirme os valores propostos/);assert.match(html,/name="capacity" value="2"/);assert.match(html,/name="capacity" value="1"/);
 assert.match(html,/Mediana do histórico/);assert.match(html,/12 preparações válidas/);assert.match(html,/Pizza &lt;img/);
 assert.doesNotMatch(html,/<img/);assert.equal(eta.sectors[0].capacity,0);
 assert.equal(renderRestaurantEtaAdmin(eta,{role:'cashier'}),'');assert.equal(renderRestaurantEtaAdmin(eta,{role:'kitchen'}),'');
});

test('staff readout shows ranges rather than an exact promise and expires offline',()=>{
 const row={id:id(1),kitchen_status:'preparing',eta:item()};
 const html=renderRestaurantItemEta(row,{now:Date.parse(at)+60000});
 assert.match(html,/28–37 min/);assert.match(html,/sujeito ao andamento da fila/);assert.match(html,/15:00/);
 assert.doesNotMatch(html,/13:32/);
 const stale=renderRestaurantItemEta(row,{now:Date.parse(at)+121000});assert.match(stale,/sem actualização recente/);assert.doesNotMatch(stale,/28–37 min/);
 const finished=renderRestaurantItemEta({...row,kitchen_status:'ready'},{now:Date.parse(at)});assert.match(finished,/ hidden/);assert.doesNotMatch(finished,/28–37 min/);
 const closed=renderRestaurantItemEta({...row,eta:{...row.eta,available:false,reason:'closed'}},{now:Date.parse(at)});assert.match(closed,/fora do horário/);
});

test('priority changes have a revision and required reason and never appear to kitchen or cashier',()=>{
 const row={id:id(1),kitchen_status:'queued',counter_status:'pending',eta:item()};
 const html=renderRestaurantEtaPriority(row,{role:'manager'});assert.match(html,/restaurant_eta_priority/);assert.match(html,/name="revision" value="1"/);assert.match(html,/name="reason" minlength="3" maxlength="180" required/);
 for(const role of ['cashier','comanda','kitchen'])assert.equal(renderRestaurantEtaPriority(row,{role}),'');
 assert.doesNotMatch(renderRestaurantEtaPriority({...row,kitchen_status:'preparing'},{role:'owner'}),/<form/);
});

test('preparation ordering honors audited priority and deterministic FIFO ties',()=>{
 const old={id:id(1),kitchen_status:'queued',added_at:'2026-12-07T12:00:00Z',eta:{priority:0}},recent={id:id(2),kitchen_status:'queued',added_at:'2026-12-07T12:01:00Z',eta:{priority:5}},tie={...old,id:id(3)};
 assert.deepEqual([tie,recent,old].sort(restaurantPreparationOrder).map(row=>row.id),[recent.id,old.id,tie.id]);
});
