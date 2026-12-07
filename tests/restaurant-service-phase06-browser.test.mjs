import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {createPreviewServer} from '../scripts/dev.mjs';

const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(command=>spawnSync('which',[command],{stdio:'ignore'}).status===0);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function connect(url){const socket=new WebSocket(url);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});let next=0;const pending=new Map();socket.addEventListener('message',event=>{const value=JSON.parse(event.data),call=pending.get(value.id);if(call){pending.delete(value.id);value.error?call.reject(Error(JSON.stringify(value.error))):call.resolve(value.result);}});return {send(method,params={}){return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});},close(){socket.close();}};}
async function evaluate(client,expression){const value=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw Error(JSON.stringify(value.exceptionDetails));return value.result.value;}
async function waitFor(client,expression){for(let i=0;i<70;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Service state missing: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-2600)'));}

test('QR service separates bar and kitchen, gates delivery and preserves scoped editing during live refresh',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-service-phase06-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{
   const html=await(await fetch('/index.html')).text(),parsed=new DOMParser().parseFromString(html,'text/html');
   await Promise.all([...parsed.querySelectorAll('link[rel=stylesheet]')].map(link=>new Promise((resolve,reject)=>{const node=document.createElement('link');node.rel='stylesheet';node.href=link.getAttribute('href');node.onload=resolve;node.onerror=reject;document.head.append(node);})));
   const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
   const ids={user:id(1),business:id(2),branch:id(3),other:id(4),bar:id(5),kitchen:id(6),legacy:id(7),tab:id(8),table:id(9)};
   const base={guest_order_id:id(1),source:'qr',quantity:1,unit:'un',kitchen_status:'queued',counter_status:'pending',added_at:new Date().toISOString(),kitchen_note:'Sem sal <img src=x onerror="window.serviceXss=true">',extras:[{name:'Queijo <script>',quantity:2,price_cents:987654}],unit_total_cents:12500,line_total_cents:12500,customer_name:'PRIVATE CUSTOMER',phone:'PRIVATE PHONE'};
   window.S={ids,locked:false,allowed:true,actions:[],deliveries:[],physicalDeliveries:0,holdDelivery:false,loseDelivery:false,holdRead:false,reads:0,
    items:[{...base,id:ids.bar,service_sector:'bar',product_name:'Sumo QR'},{...base,id:ids.kitchen,service_sector:'kitchen',product_name:'Prato QR'},
     {id:ids.legacy,source:'staff',product_name:'Água convencional',quantity:1,unit:'un',counter_status:'pending',added_at:new Date().toISOString()}]};
   const branches=[{id:ids.branch,name:'Principal'},{id:ids.other,name:'Outra filial'}];
   S.snapshot=branch=>({tables:branch===ids.branch?[{id:ids.table,name:'Mesa 1',occupied:true}]:[],products:[],tabs:branch===ids.branch?[{id:ids.tab,table_id:ids.table,label:'Mesa 1',customer_label:'Mesa 1',state:'open',opened_at:new Date().toISOString(),total_cents:25000,items:structuredClone(S.items)}]:[]});
   window.mock={isScreenLocked:()=>S.locked,async myAccessStatus(){return {allowed:S.allowed,reason:S.allowed?'open':'blocked'};},async merchantBranches(){return branches;},async merchantSnapshot(){return {role:'cashier',products:[],branches,sessions:[],sales:[]};},
    async restaurantSnapshot(business,branch){S.reads++;const value=S.snapshot(branch);if(S.holdRead&&branch===ids.branch){S.holdRead=false;return new Promise(resolve=>S.releaseRead=()=>resolve(value));}return value;},
    async restaurantGuestQueue(){return {premium_active:true,pending_count:0,sessions:[]};},async restaurantTableQr(){return {premium_active:true,business_name:'Restaurante',branch_name:'Principal',tables:[]};},
    async restaurantAction(command,payload){S.actions.push({command,...payload});const item=S.items.find(value=>value.id===payload.item_id);if(command==='kitchen_update'){item.kitchen_status=payload.status;if(payload.status==='preparing')item.kitchen_started_at=new Date().toISOString();else item.kitchen_ready_at=new Date().toISOString();}if(command==='counter_cancel'){item.counter_status='cancel_review';item.cancel_reason=payload.reason;item.cancel_requested_at=new Date().toISOString();}return {id:payload.item_id||payload.tab_id};},
    async restaurantGuestItemDeliver(business,branch,tab,itemId){S.deliveries.push({business,branch,tab,itemId});const item=S.items.find(value=>value.id===itemId),duplicate=item.counter_status==='delivered';if(!duplicate){S.physicalDeliveries++;item.counter_status='delivered';item.delivered_at=new Date().toISOString();}if(S.holdDelivery){S.holdDelivery=false;await new Promise(resolve=>S.releaseDelivery=resolve);}if(S.loseDelivery){S.loseDelivery=false;throw Error('lost response');}return {id:itemId,status:'delivered',delivered_at:item.delivered_at,duplicate};},
    async comandaBranches(){return branches;},async signOut(){}};
   const {mountSupabaseMerchantPilot}=await import('/src/supabase-shop-dashboard.js');
   window.stopMerchant=await mountSupabaseMerchantPilot({root:document.querySelector('#app'),client:mock,account:{userId:ids.user,email:'caixa@example.test',ubuntuAdmin:false,grants:[{id:ids.business,name:'Restaurante',role:'cashier',businessType:'restaurant'}]},onLogout(){}});
  })()`);
  await waitFor(client,'!!document.querySelector("[data-shop-view=restaurant]")');await evaluate(client,'document.querySelector("[data-shop-view=restaurant]").click()');await waitFor(client,'!!document.querySelector("[data-shop-view=counter]")');await evaluate(client,'document.querySelector("[data-shop-view=counter]").click()');
  await waitFor(client,'!!document.querySelector("[data-bar-preparation] [data-shop-form=restaurant_kitchen_update]")');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-bar-preparation] [data-shop-form=restaurant_guest_item_deliver]")'),false);
  assert.doesNotMatch(await evaluate(client,'document.querySelector("[data-bar-preparation]").textContent'),/Prato QR|PRIVATE CUSTOMER|PRIVATE PHONE|987654/);
  assert.equal(await evaluate(client,'!!window.serviceXss'),false);assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);
  await evaluate(client,'document.querySelector("[data-bar-preparation] [data-shop-form=restaurant_kitchen_update]").requestSubmit()');await waitFor(client,'document.querySelector("[data-bar-preparation] [name=status]")?.value==="ready"');
  await evaluate(client,'document.querySelector("[data-bar-preparation] [data-shop-form=restaurant_kitchen_update]").requestSubmit()');await waitFor(client,'!!document.querySelector("[data-shop-form=restaurant_guest_item_deliver]")');
  assert.deepEqual(await evaluate(client,'S.actions.filter(action=>action.command==="kitchen_update").map(action=>action.status)'),['preparing','ready']);
  assert.equal(await evaluate(client,'!!document.querySelector("[data-bar-preparation] [data-shop-form=restaurant_kitchen_update]")'),false);
  await evaluate(client,'(()=>{S.holdDelivery=true;const form=document.querySelector("[data-shop-form=restaurant_guest_item_deliver]");form.requestSubmit();form.requestSubmit();})()');await waitFor(client,'typeof S.releaseDelivery==="function"');assert.equal(await evaluate(client,'S.deliveries.length'),1);
  await evaluate(client,'S.releaseDelivery()');await waitFor(client,'!!document.querySelector("[data-service-delivery-state=delivered]")');
  assert.equal(await evaluate(client,'S.physicalDeliveries'),1);assert.equal(await evaluate(client,'!!document.querySelector("[data-shop-form=restaurant_counter_review]")'),false);

  await evaluate(client,`(async()=>{
   stopMerchant();S.items.find(item=>item.id===S.ids.bar).counter_status='pending';S.items.find(item=>item.id===S.ids.bar).delivered_at=null;
   Object.assign(S.items.find(item=>item.id===S.ids.legacy),{counter_status:'delivered',delivered_at:new Date().toISOString()});
   const original=window.setInterval;window.setInterval=(fn,ms)=>{if(ms===5000){S.poll=fn;return original(()=>{},60000);}return original(fn,ms);};
   const {mountComandaDashboard}=await import('/src/comanda-dashboard.js');window.stopComanda=mountComandaDashboard({root:document.querySelector('#app'),client:mock,account:{grants:[{id:S.ids.business,name:'Restaurante',role:'comanda'}]},onLogout(){}});window.setInterval=original;
  })()`);
  await waitFor(client,'!!document.querySelector("#comanda-tab")');await evaluate(client,'(()=>{const select=document.querySelector("#comanda-tab");select.value=S.ids.tab;select.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await waitFor(client,'!!document.querySelector("[data-shop-form=restaurant_guest_item_deliver]")');
  assert.doesNotMatch(await evaluate(client,'document.querySelector("#app").textContent'),/125,00 MT|987654|PRIVATE CUSTOMER|PRIVATE PHONE/);
  await evaluate(client,`(()=>{const form=[...document.querySelectorAll('[data-shop-form=restaurant_counter_cancel]')].find(form=>form.elements.item_id.value===S.ids.legacy);form.closest('details').open=true;form.elements.reason.value='Motivo ainda a escrever';form.elements.reason.focus();S.reasonField=form.elements.reason;S.items.find(item=>item.id===S.ids.bar).counter_status='delivered';S.items.find(item=>item.id===S.ids.bar).delivered_at=new Date().toISOString();S.poll();})()`);
  await waitFor(client,'!!document.querySelector("[data-service-delivery-state=delivered]")');
  assert.equal(await evaluate(client,'S.reasonField.isConnected&&S.reasonField.value==="Motivo ainda a escrever"&&document.activeElement===S.reasonField'),true);
  assert.equal(await evaluate(client,'!!document.querySelector("[data-shop-form=restaurant_guest_item_deliver]")'),false,'focused polling removes an obsolete QR delivery');
  await evaluate(client,'S.items.find(item=>item.id===S.ids.kitchen).kitchen_status="ready";S.poll();');await waitFor(client,'!!document.querySelector("[data-shop-form=restaurant_guest_item_deliver]")');
  assert.equal(await evaluate(client,'document.querySelector("[data-shop-form=restaurant_guest_item_deliver] [name=item_id]").value===S.ids.kitchen'),true);
  const before=await evaluate(client,'S.deliveries.length');
  await evaluate(client,'S.locked=true;document.querySelector("[data-shop-form=restaurant_guest_item_deliver]").requestSubmit();');assert.equal(await evaluate(client,'S.deliveries.length'),before,'PIN-locked comanda cannot deliver');
  await evaluate(client,'S.locked=false;Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true});document.querySelector("[data-shop-form=restaurant_guest_item_deliver]").requestSubmit();');assert.equal(await evaluate(client,'S.deliveries.length'),before,'offline comanda never queues delivery');
  await evaluate(client,'(()=>{Object.defineProperty(navigator,"onLine",{get:()=>true,configurable:true});S.holdDelivery=true;S.loseDelivery=true;S.releaseDelivery=null;const form=document.querySelector("[data-shop-form=restaurant_guest_item_deliver]");form.requestSubmit();form.requestSubmit();})()');await waitFor(client,'typeof S.releaseDelivery==="function"');assert.equal(await evaluate(client,'S.deliveries.length'),before+1);
  await evaluate(client,'S.releaseDelivery()');await waitFor(client,'document.querySelector("[role=status]")?.textContent.includes("Não foi possível confirmar")');
  const physical=await evaluate(client,'S.physicalDeliveries');await evaluate(client,'document.querySelector("[data-shop-form=restaurant_guest_item_deliver]").requestSubmit()');await waitFor(client,'!document.querySelector("[data-shop-form=restaurant_guest_item_deliver]")');assert.equal(await evaluate(client,'S.physicalDeliveries'),physical,'retry of a lost delivery response changes the service once');
  assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);
  await evaluate(client,'S.holdRead=true;S.releaseRead=null;S.poll();');await waitFor(client,'typeof S.releaseRead==="function"');
  await evaluate(client,'(()=>{const select=document.querySelector("#comanda-branch");select.value=S.ids.other;select.dispatchEvent(new Event("change",{bubbles:true}));})()');await waitFor(client,'!document.querySelector("#comanda-tab")');
  await evaluate(client,'S.releaseRead()');await sleep(80);assert.doesNotMatch(await evaluate(client,'document.querySelector("#app").textContent'),/Sumo QR|Prato QR|Motivo ainda a escrever/);

  await evaluate(client,`(async()=>{
   stopComanda();S.items.find(item=>item.id===S.ids.kitchen).kitchen_status='queued';S.items.find(item=>item.id===S.ids.kitchen).counter_status='pending';S.kitchenCalls=[];
   mock.kitchenQueue=async()=>({branches:[{id:S.ids.branch,name:'Principal'}],orders:S.items.filter(item=>item.source==='qr').map(item=>({...structuredClone(item),tab_id:S.ids.tab,branch_name:'Principal',order_label:'Mesa 1'})),has_more:false});
   mock.kitchenUpdate=async(business,tab,itemId,status)=>{S.kitchenCalls.push({business,tab,itemId,status});const item=S.items.find(row=>row.id===itemId);item.kitchen_status=status;item[status==='preparing'?'kitchen_started_at':'kitchen_ready_at']=new Date().toISOString();return {id:itemId,status};};
   const {mountKitchenDashboard}=await import('/src/kitchen-dashboard.js');window.stopKitchen=mountKitchenDashboard({root:document.querySelector('#app'),client:mock,account:{grants:[{id:S.ids.business,name:'Restaurante',role:'kitchen'}]},onLogout(){}});
  })()`);
  await waitFor(client,'!!document.querySelector("[data-kitchen-item]")');assert.doesNotMatch(await evaluate(client,'document.querySelector("#app").textContent'),/Sumo QR|PRIVATE CUSTOMER|PRIVATE PHONE|987654|125,00 MT/);assert.match(await evaluate(client,'document.querySelector("#app").textContent'),/Origem QR|Queijo <script>/);
  await evaluate(client,'S.locked=true;document.querySelector("[data-kitchen-item]").click()');assert.equal(await evaluate(client,'S.kitchenCalls.length'),0);
  await evaluate(client,'S.locked=false;document.querySelector("[data-kitchen-item]").click()');await waitFor(client,'document.querySelector("[data-kitchen-item]")?.textContent==="Marcar como pronto"');
  await evaluate(client,'document.querySelector("[data-kitchen-item]").click()');await waitFor(client,'!document.querySelector("[data-kitchen-item]")');assert.deepEqual(await evaluate(client,'S.kitchenCalls.map(call=>call.status)'),['preparing','ready']);
  assert.equal(await evaluate(client,'!!window.serviceXss'),false);assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);await evaluate(client,'stopKitchen()');
 }finally{client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
