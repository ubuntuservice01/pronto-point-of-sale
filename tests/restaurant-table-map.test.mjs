import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantTableMap,renderRestaurantTabs} from '../src/restaurant-tabs-ui.js';
const base={state:'open',opened_at:'2026-12-03T08:00:00Z',total_cents:12000,items:[{id:'item',product_name:'Prato',quantity:1,unit:'un',counter_status:'delivered',added_at:'2026-12-03T08:00:00Z'}]};
const tables=[{id:'a',name:'Mesa 1',occupied:false},{id:'b',name:'Mesa 2',occupied:true},{id:'c',name:'Mesa 3',occupied:true}];
const tabs=[{...base,id:'b1',label:'Mesa 2'},{...base,id:'c1',label:'Mesa 3',bill_requested_at:'2026-12-03T09:00:00Z'}];
const snapshot={tables,tabs};
const render=(selection,role='owner',data=snapshot,extra={})=>renderRestaurantTabs({snapshot:data,products:[],role,openingRequired:false,view:'restaurant',tableMap:true,selection,...extra});
test('Table states and selected service reflect the live snapshot',()=>{
 assert.deepEqual(restaurantTableMap(snapshot).map(x=>x.status),['free','occupied','bill']);
 const free=render('table:a');assert.match(free,/value="a" selected/);assert.doesNotMatch(free,/restaurant_tab_pay/);
 const occupied=render('table:b');assert.match(occupied,/restaurant_tab_pay/);assert.match(occupied,/name="tab_id" value="b1"/);assert.doesNotMatch(occupied,/name="tab_id" value="c1"/);
 assert.match(render('table:c'),/Retomar atendimento/);
 assert.doesNotMatch(render('table:b','cashier'),/restaurant_table_create/);
});
test('Ambiguous names never auto-select a tab or show a payment action',()=>{
 const collision={tables,tabs:[...tabs,{...base,id:'other',label:'Mesa 2'}]};
 assert.equal(restaurantTableMap(collision)[1].tab,null);
 const html=render('table:b','owner',collision);assert.match(html,/inequívoca/);assert.doesNotMatch(html,/restaurant_tab_pay/);
 assert.match(render('tab:b1','owner',collision),/name="tab_id" value="b1"/);
});
test('Existing kitchen and payment safeguards are retained',()=>{
 const queued={tables,tabs:[{...tabs[0],items:[{...base.items[0],kitchen_status:'queued'}]},tabs[1]]};
 assert.doesNotMatch(render('table:b','owner',queued),/restaurant_tab_pay/);
 assert.match(render('table:b','owner',snapshot,{openingRequired:true}),/Abra o caixa/);
 const comanda=renderRestaurantTabs({snapshot,products:[],role:'comanda',view:'restaurant',activeTabId:'b1'});
 assert.doesNotMatch(comanda,/restaurant_tab_pay|restaurant_table_map/);
});
