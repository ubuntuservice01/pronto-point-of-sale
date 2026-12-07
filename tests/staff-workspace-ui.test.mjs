import test from 'node:test';
import assert from 'node:assert/strict';
import {staffOverview,renderStaffManagement,normalizeStaffSnapshot} from '../src/supabase-team-management-ui.js';
import {renderRestaurantTabs,renderCounterQueue,restaurantServicePayload} from '../src/restaurant-tabs-ui.js';
import {renderKitchenQueue} from '../src/kitchen-dashboard.js';
import {renderDigitalServiceControls} from '../src/kitchen-timing.js';
const s=normalizeStaffSnapshot({staff:[{user_id:'a',role:'cashier',name:'Ana <A>',active:true,allowed_now:true,branch_ids:['b']},{user_id:'c',role:'stock',name:'Carlos',active:false,allowed_now:true},{user_id:'d',role:'finance',active:true,allowed_now:false}]});
test('staff overview distinguishes active permission and suspended account',()=>{
 assert.deepEqual(staffOverview(s.staff),{total:3,active:2,suspended:1,allowed:1,blocked:1});
 const html=renderStaffManagement(s,[{id:'b',name:'Balcão <1>'}]);
 assert.match(html,/Ana &lt;A&gt;/);assert.match(html,/Balcão &lt;1&gt;/);assert.match(html,/Conta suspensa/);
 for(const action of ['staff_role_change','staff_branches_change','staff_access_schedule'])assert.match(html,new RegExp('data-shop-form="'+action+'"'));
 assert.match(html,/data-staff-reactivate="c"/);assert.doesNotMatch(html,/data-staff-personal-profile="c"/);
});

const serviceTime='2026-12-07T12:00:00Z';
const qrItem={id:'qr-kitchen',guest_order_id:'digital-order',source:'qr',service_sector:'kitchen',product_name:'Prato QR',quantity:1,unit:'un',kitchen_status:'queued',counter_status:'pending',added_at:serviceTime,kitchen_note:'Sem sal <img src=x>',extras:[{name:'Queijo <script>',quantity:2,price_cents:987654}],unit_total_cents:987654,line_total_cents:987654,customer_name:'PRIVATE CUSTOMER',phone:'PRIVATE PHONE'};
const serviceTab={id:'tab',label:'Mesa 1',customer_label:'PRIVATE CUSTOMER',state:'open',opened_at:serviceTime,total_cents:10000,items:[]};
const serviceSnapshot=items=>({tables:[],products:[],tabs:[{...serviceTab,items}]});
test('kitchen work excludes bar and displays safe operational QR details without price or customer identity',()=>{
 const bar={...qrItem,id:'bar',service_sector:'bar',product_name:'BAR ONLY'};
 const merchant=renderRestaurantTabs({snapshot:serviceSnapshot([qrItem,bar]),products:[],role:'owner',view:'kitchen'});
 assert.match(merchant,/Origem QR/);assert.match(merchant,/2 × Queijo &lt;script&gt;/);assert.match(merchant,/Sem sal &lt;img/);
 assert.doesNotMatch(merchant,/BAR ONLY|PRIVATE CUSTOMER|PRIVATE PHONE|987654| MT|<script>|<img/);
 const kitchen=renderKitchenQueue({snapshot:{branches:[{id:'branch',name:'Principal'}],orders:[{...qrItem,order_label:'Mesa 1',branch_name:'Principal'},bar]},grants:[{id:'business',name:'Restaurante'}],businessId:'business',branchId:'branch',page:0,busy:false});
 assert.match(kitchen,/data-kitchen-item="qr-kitchen"/);assert.match(kitchen,/Origem QR/);assert.doesNotMatch(kitchen,/BAR ONLY|PRIVATE CUSTOMER|PRIVATE PHONE|987654| MT|<script>|<img/);
});
test('bar preparation is separate and only ready digital items use the delivery command',()=>{
 const bar={...qrItem,id:'bar',service_sector:'bar',product_name:'Sumo QR'};
 const queued=renderCounterQueue({snapshot:serviceSnapshot([qrItem,bar]),role:'cashier'});
 assert.match(queued,/Preparação do bar/);assert.match(queued,/Sumo QR/);assert.match(queued,/restaurant_kitchen_update/);assert.doesNotMatch(queued,/Prato QR|restaurant_guest_item_deliver|restaurant_kitchen_cancel|987654/);
 const ready=renderCounterQueue({snapshot:serviceSnapshot([{...bar,kitchen_status:'ready'}]),role:'cashier'});
 assert.match(ready,/restaurant_guest_item_deliver/);assert.doesNotMatch(ready,/restaurant_counter_deliver|restaurant_counter_cancel|restaurant_kitchen_cancel/);
 const comanda=renderRestaurantTabs({snapshot:serviceSnapshot([{...bar,kitchen_status:'ready'}]),products:[],role:'comanda',view:'restaurant',activeTabId:'tab'});
 assert.match(comanda,/restaurant_guest_item_deliver/);assert.doesNotMatch(comanda,/restaurant_counter_deliver|restaurant_tab_pay| MT|987654/);
 const fields=new FormData();fields.set('tab_id','tab');fields.set('item_id','bar');
 assert.deepEqual(restaurantServicePayload('guest_item_deliver',fields,serviceSnapshot([{...bar,kitchen_status:'ready'}]),[]),{tab_id:'tab',item_id:'bar'});
 assert.throws(()=>restaurantServicePayload('guest_item_deliver',fields,serviceSnapshot([bar]),[]),/pronto/);
 assert.throws(()=>restaurantServicePayload('counter_deliver',fields,serviceSnapshot([{...bar,kitchen_status:'ready'}]),[]),/QR/);
});
test('digital cancellation cannot bypass preparation management or the post-delivery review',()=>{
 for(const role of ['cashier','comanda'])assert.doesNotMatch(renderDigitalServiceControls(serviceTab,qrItem,{role}),/restaurant_.*cancel/);
 for(const role of ['owner','manager'])assert.match(renderDigitalServiceControls(serviceTab,qrItem,{role}),/restaurant_kitchen_cancel/);
 assert.doesNotMatch(renderDigitalServiceControls(serviceTab,{...qrItem,kitchen_status:'ready'},{role:'owner'}),/restaurant_.*cancel/);
 const delivered={...qrItem,kitchen_status:'ready',counter_status:'delivered',delivered_at:serviceTime};
 const request=renderDigitalServiceControls(serviceTab,delivered,{role:'comanda'});assert.match(request,/restaurant_counter_cancel/);assert.match(request,/revisão/);assert.doesNotMatch(request,/restaurant_kitchen_cancel|restaurant_guest_item_deliver/);
 const reviewing={...delivered,counter_status:'cancel_review'};
 assert.match(renderDigitalServiceControls(serviceTab,reviewing,{role:'owner',review:true}),/restaurant_counter_review/);
 assert.doesNotMatch(renderDigitalServiceControls(serviceTab,reviewing,{role:'comanda',review:true}),/restaurant_counter_review/);
});
