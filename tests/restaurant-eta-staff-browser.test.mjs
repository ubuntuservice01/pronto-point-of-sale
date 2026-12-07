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
async function waitFor(client,expression){for(let i=0;i<70;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('ETA staff state missing: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-2200)'));}

test('staff ETA forms validate real inputs; live estimates preserve edits and kitchen reads stay branch scoped',{skip:!chrome,timeout:45000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-eta-staff-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{
   await new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/src/restaurant-eta-admin.css';link.onload=resolve;link.onerror=reject;document.head.append(link);});
   const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12),now=new Date().toISOString();
   window.E={id,now,app:document.querySelector('#app'),m:await import('/src/restaurant-eta-admin.js'),k:await import('/src/kitchen-timing.js'),tabs:await import('/src/restaurant-tabs-ui.js')};
   const config=sector=>({sector,revision:0,configured:false,capacity:0,enabled:true,open_days:[0,1,2,3,4,5,6],opens_at:'00:00',closes_at:'00:00',batch_units:1,extra_batch_percent:100,history_min_samples:10,history_days:30,min_minutes:1,max_minutes:360,fallback_minutes:15,overdue_minutes:5,available:false,reason:'unconfigured'});
   E.eta={version:1,generated_at:now,sectors:[config('kitchen'),config('bar')],items:[{item_id:id(1),tab_id:id(2),order_id:id(3),line_index:0,sector:'kitchen',priority:0,priority_revision:1,available:true,reason:null,lower_minutes:28,upper_minutes:37,ready_at:new Date(Date.now()+1920000).toISOString(),updated_at:now,source:'base',sample_count:0,duration_minutes:20}],products:[]};
   E.app.innerHTML=E.m.renderRestaurantEtaAdmin(E.eta,{role:'owner'});E.app.querySelector('details').open=true;
  })()`);
  assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);
  assert.equal(await evaluate(client,'document.querySelector("[name=capacity]").value'),'2');
  assert.equal(await evaluate(client,'(()=>{try{E.m.etaSettingsInput(document.querySelector("form"),E.eta);return false;}catch(error){return error.message.includes("motivo");}})()'),true,'configuration requires an audit reason');
  const input=await evaluate(client,`(()=>{const form=document.querySelector('form');form.elements.reason.value='Configuração real da cozinha';form.elements.capacity.value='3';form.elements.batch_units.value='2';form.elements.opens_at.value='18:00';form.elements.closes_at.value='02:00';return E.m.etaSettingsInput(form,E.eta);})()`);
  assert.equal(input.config.capacity,3);assert.equal(input.config.opens_at,'18:00');assert.equal(input.config.closes_at,'02:00');assert.equal(input.config.batch_units,2);assert.equal(input.revision,0);
  assert.equal(await evaluate(client,'(()=>{const form=document.querySelector("form");for(const input of form.querySelectorAll("[name=open_day]"))input.checked=false;try{E.m.etaSettingsInput(form,E.eta);return false;}catch{return true;}})()'),true);
  await evaluate(client,'E.eta.sectors[0].revision=1');assert.equal(await evaluate(client,'(()=>{try{E.m.etaSettingsInput(document.querySelector("form"),E.eta);return false;}catch(error){return error.message.includes("mudou");}})()'),true,'stale configuration cannot silently overwrite another manager');

  await evaluate(client,`(()=>{
   E.row={id:E.id(1),guest_order_id:E.id(3),source:'qr',service_sector:'kitchen',product_name:'Pizza',quantity:1,unit:'un',added_at:E.now,kitchen_status:'queued',counter_status:'pending',extras:[]};
   E.base={tables:[],tabs:[{id:E.id(2),label:'Mesa 1',state:'open',items:[E.row]}]};
   E.service=E.m.mergeRestaurantEtaSnapshot(E.base,E.eta);
   E.app.innerHTML=E.tabs.renderRestaurantTabs({snapshot:E.service,products:[],role:'owner',view:'kitchen'});
   const form=E.app.querySelector('[data-shop-form=restaurant_eta_priority]');form.closest('details').open=true;form.elements.reason.value='Pedido a antecipar por decisão do responsável';form.elements.reason.focus();E.reason=form.elements.reason;
   E.eta.items[0].lower_minutes=40;E.eta.items[0].upper_minutes=49;E.service=E.m.mergeRestaurantEtaSnapshot(E.base,E.eta);E.k.refreshKitchenStatuses(E.app,E.service.tabs);
  })()`);
  assert.equal(await evaluate(client,'E.reason.isConnected&&document.activeElement===E.reason&&E.reason.value.includes("antecipar")'),true);
  assert.match(await evaluate(client,'document.querySelector("[data-restaurant-item-eta]").textContent'),/40–49 min/);
  const priority=await evaluate(client,'(()=>{const form=E.app.querySelector("[data-shop-form=restaurant_eta_priority]");form.elements.priority.value="5";return E.m.etaPriorityInput(form,E.eta);})()');assert.equal(priority.priority,5);assert.equal(priority.revision,1);
  await evaluate(client,'E.eta.items[0].priority_revision=2');assert.equal(await evaluate(client,'(()=>{try{E.m.etaPriorityInput(E.app.querySelector("[data-shop-form=restaurant_eta_priority]"),E.eta);return false;}catch(error){return error.message.includes("mudou");}})()'),true);
  await evaluate(client,'E.row.kitchen_status="preparing";E.row.kitchen_started_at=E.now;E.service=E.m.mergeRestaurantEtaSnapshot(E.base,E.eta);E.k.refreshKitchenStatuses(E.app,E.service.tabs)');
  assert.equal(await evaluate(client,'!!E.app.querySelector("[data-shop-form=restaurant_eta_priority]")'),false,'started task cannot be reprioritized with a retained form');
  await evaluate(client,'E.m.refreshRestaurantEtaAge(E.app,Date.now()+121000)');assert.match(await evaluate(client,'E.app.textContent'),/sem actualização recente/);
  assert.equal(await evaluate(client,'E.app.querySelector("[data-shop-form=restaurant_kitchen_update] [name=status]").value'),'ready','time estimate does not invoke a preparation transition');
  await evaluate(client,'E.row.kitchen_status="ready";E.row.kitchen_ready_at=E.now;E.eta.items=[];E.k.refreshKitchenStatuses(E.app,E.m.mergeRestaurantEtaSnapshot(E.base,E.eta).tabs)');assert.equal(await evaluate(client,'E.app.querySelector("[data-restaurant-item-eta]").hidden'),true);

  await evaluate(client,`(async()=>{
   E.branches=[{id:E.id(4),name:'Filial A'},{id:E.id(5),name:'Filial B'}];E.calls=[];E.reads=[];E.hold=false;E.fail=false;E.next={time:E.now,id:E.id(1),priority:5};
   const order=branch=>({...E.row,kitchen_status:'queued',kitchen_started_at:null,kitchen_ready_at:null,branch_id:branch,branch_name:branch===E.id(4)?'Filial A':'Filial B',tab_id:E.id(2),order_label:'Mesa 1'});
   const client={isScreenLocked:()=>false,async kitchenEtaQueue(business,branch,cursor,today){E.reads.push({business,branch,cursor,today});return {branches:E.branches,orders:[order(branch||E.id(4))],has_more:!cursor,next_cursor:E.next};},
    async restaurantEta(business,branch){E.calls.push({business,branch});if(E.fail)throw Error('offline');const at=new Date().toISOString(),value={version:1,generated_at:at,sectors:[],products:[],items:[{item_id:E.id(1),tab_id:E.id(2),order_id:E.id(3),line_index:0,sector:'kitchen',priority:0,priority_revision:1,available:true,reason:null,lower_minutes:branch===E.id(4)?11:31,upper_minutes:branch===E.id(4)?15:35,ready_at:new Date(Date.now()+1800000).toISOString(),updated_at:at,source:'base',sample_count:0,duration_minutes:20}]};if(E.hold){E.hold=false;return new Promise(resolve=>E.release=()=>resolve(value));}return value;},async signOut(){},async kitchenUpdate(){throw Error('must be explicit');}};
   const original=setInterval;window.setInterval=(fn,ms)=>{if(ms===5000){E.poll=fn;return original(()=>{},60000);}return original(fn,ms);};
   const {mountKitchenDashboard}=await import('/src/kitchen-dashboard.js');E.stop=mountKitchenDashboard({root:E.app,client,account:{grants:[{id:E.id(6),name:'Restaurante',role:'kitchen'}]},onLogout(){}});window.setInterval=original;
  })()`);
  await waitFor(client,'E.app.textContent.includes("11–15 min")');assert.equal(await evaluate(client,'E.calls[0].branch===E.id(4)'),true);
  assert.equal(await evaluate(client,'!!E.app.querySelector("[data-shop-form=restaurant_eta_priority]")'),false);
  await evaluate(client,'E.app.querySelector("[data-kitchen-next]").click()');await waitFor(client,'E.reads.length===2');assert.deepEqual(await evaluate(client,'E.reads[1].cursor'),await evaluate(client,'E.next'));
  await evaluate(client,'E.app.querySelector("[data-kitchen-previous]").click()');await waitFor(client,'E.reads.length===3&&!!E.app.querySelector("[data-kitchen-next]")');
  await evaluate(client,'E.hold=true;E.poll()');await waitFor(client,'typeof E.release==="function"');
  await evaluate(client,'(()=>{const select=E.app.querySelector("#kitchen-branch");select.value=E.id(5);select.dispatchEvent(new Event("change",{bubbles:true}));})()');await waitFor(client,'E.app.textContent.includes("31–35 min")');
  await evaluate(client,'E.release()');await sleep(100);assert.doesNotMatch(await evaluate(client,'E.app.textContent'),/11–15 min/);
  await evaluate(client,'E.fail=true;E.poll()');await waitFor(client,'E.app.textContent.includes("temporariamente indisponível")');assert.doesNotMatch(await evaluate(client,'E.app.textContent'),/31–35 min/);
  assert.match(await evaluate(client,'E.app.textContent'),/Começar preparação/);assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);await evaluate(client,'E.stop()');
 }finally{client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
