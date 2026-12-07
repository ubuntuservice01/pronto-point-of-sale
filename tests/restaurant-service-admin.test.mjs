import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRestaurantServiceQueue} from '../src/restaurant-service-admin.js';
import {renderShopNotificationPanel,renderShopScreen} from '../src/supabase-shop-ui.js';
import {restaurantServiceNoticeCount} from '../src/restaurant-service-notices.js';

const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111',now='2026-12-07T16:00:00.000Z';
const row=(n,kind='waiter',status='pending')=>({id:id(n),tab_id:id(90),table_id:id(91),table_name:'Mesa <1>',kind,status,revision:1,created_at:now,updated_at:now,acknowledged_at:null,resolved_at:null,cancelled_at:null,reason:'',phone:'PRIVATE CONTACT',credential:'PRIVATE SECRET',total_cents:999999});
const queue={version:1,generated_at:now,pending_count:3,acknowledged_count:1,total_count:4,has_more:false,next_cursor:null,requests:[row(1),row(2,'bill','acknowledged'),row(3,'napkins'),row(4,'cutlery')]};

test('Service notifications retain acknowledged calls until handled, escape labels, and use canonical counts across pages',()=>{
 const html=renderShopNotificationPanel({stock:{total:0,items:[]},services:{...queue,total_count:51,has_more:true},canViewAlerts:false});
 assert.match(html,/51 alerta\(s\)/);assert.match(html,/Ver chamadas e pedidos de conta \(51\)/);assert.equal((html.match(/data-service-notice=/g)||[]).length,3);
 assert.match(html,/Mesa &lt;1&gt;/);assert.match(html,/Em atendimento/);assert.doesNotMatch(html,/PRIVATE CONTACT|PRIVATE SECRET|999999/);
 assert.equal(restaurantServiceNoticeCount(null),0);assert.equal(restaurantServiceNoticeCount({total_count:-1}),0);
});
test('Service controls distinguish presenting a bill from payment and hide resolved requests',()=>{
 const html=renderRestaurantServiceQueue({queue:{...queue,requests:[...queue.requests,row(5,'assistance','resolved')]},healthy:true});
 assert.match(html,/Conta apresentada/);assert.match(html,/A cobrança e o fecho continuam no balcão/);
 assert.doesNotMatch(html,new RegExp('data-service-row="'+id(5)+'"'));assert.doesNotMatch(html,/PRIVATE CONTACT|PRIVATE SECRET|999999/);
 assert.match(html,/minlength="3" maxlength="180" required/);
 const unavailable=renderRestaurantServiceQueue({queue,healthy:true,online:false});assert.match(unavailable,/Sem ligação/);assert.match(unavailable,/data-service-action="resolve"[^>]* disabled/);
});
test('Merchant service alerts are scoped to restaurant reception roles and enabled navigation',()=>{
 const account={userId:id(80)},grant={id:id(81),name:'Restaurante',role:'cashier',businessType:'restaurant'};
 const render=extra=>renderShopScreen({account,grants:[grant],grant,branches:[{id:id(82),name:'Principal'}],branchId:id(82),data:{products:[],sales:[],sessions:[]},cart:[],view:'history',method:'cash',discount:'0',query:'',feedback:'',serviceNotices:queue,notificationsOpen:true,...extra});
 assert.match(render(),/Notificações: 4 alerta\(s\)/);assert.match(render(),/data-service-notice/);
 for(const extra of [{grant:{...grant,role:'finance'}},{grant:{...grant,businessType:'general'}},{enabledModules:[]}]){
  const html=render(extra);assert.doesNotMatch(html,/data-service-notice/);assert.doesNotMatch(html,/Mesa &lt;1&gt;/);
 }
});
