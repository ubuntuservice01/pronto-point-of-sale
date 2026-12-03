import test from 'node:test';
import assert from 'node:assert/strict';
import {orderPriority,renderOrderAge,renderOrderBoard,updateOrderAge} from '../src/kitchen-timing.js';
import {renderCounterQueue,renderRestaurantTabs} from '../src/restaurant-tabs-ui.js';
import {renderKitchenQueue} from '../src/kitchen-dashboard.js';
const start='2026-12-03T08:00:00Z', ms=Date.parse(start);
test('priority thresholds and running/finished clocks',()=>{
 assert.equal(orderPriority(ms,ms+599999),'normal');
 assert.equal(orderPriority(ms,ms+600000),'attention');
 assert.equal(orderPriority(ms,ms+1200000),'late');
 assert.match(renderOrderAge(start,null,{now:ms+1200000}),/20:00/);
 assert.match(renderOrderAge(start,null,{now:ms+1200000}),/Atrasado/);
 const finished=renderOrderAge(start,'2026-12-03T08:02:00Z',{active:false});
 assert.match(finished,/02:00/);assert.doesNotMatch(finished,/data-order-age-start/);
 assert.equal(renderOrderAge(null,null), '');
 const clock={},label={},node={dataset:{orderAgeStart:String(ms)},querySelector:s=>s.includes('clock')?clock:label};
 updateOrderAge(node,ms+1200000);assert.equal(clock.textContent,'20:00');assert.equal(label.textContent,'Atrasado');
});
test('board groups and escapes lane labels',()=>{
 const html=renderOrderBoard([{state:'queued'}],[['queued','Na fila'],['ready','<Prontos>']],x=>x.state,()=>'<article>ticket</article>');
 assert.match(html,/data-order-lane="queued"/);assert.match(html,/&lt;Prontos&gt;/);assert.match(html,/Sem pedidos/);
});
const item={id:'item',quantity:2,unit:'un',product_name:'Frango',added_at:start};
const tab={id:'tab',label:'Mesa 1',state:'open',items:[{...item,counter_status:'pending'},{...item,id:'k',kitchen_status:'queued'}]};
test('counter and merchant kitchen retain operational forms',()=>{
 const snapshot={tabs:[tab]};
 const counter=renderCounterQueue({snapshot,role:'cashier'});
 assert.match(counter,/restaurant_counter_deliver/);assert.match(counter,/pronto-order-card/);
 const kitchen=renderRestaurantTabs({snapshot,role:'owner',view:'kitchen'});
 assert.match(kitchen,/restaurant_kitchen_update/);assert.match(kitchen,/restaurant_kitchen_cancel/);
});
test('staff queue keeps item action and pagination',()=>{
 const html=renderKitchenQueue({snapshot:{branches:[{id:'b',name:'Balcão'}],orders:[{...item,branch_name:'Balcão',order_label:'Mesa',kitchen_status:'queued'}],has_more:true},grants:[{id:'g',name:'Empresa'}],businessId:'g',branchId:'b',page:0,busy:false});
 assert.match(html,/data-kitchen-item="item"/);assert.match(html,/data-kitchen-next/);assert.match(html,/data-order-age-start/);
});
