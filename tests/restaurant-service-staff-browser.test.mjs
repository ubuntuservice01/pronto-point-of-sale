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
async function waitFor(client,expression){for(let i=0;i<70;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Service staff state missing: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-3500)'));}

test('Staff calls paginate, preserve edits, recover original receipts, block offline/PIN and reach merchant and attendant panels',{skip:!chrome,timeout:70000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-service-staff-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{
   const html=await(await fetch('/index.html')).text(),parsed=new DOMParser().parseFromString(html,'text/html');await Promise.all([...parsed.querySelectorAll('link[rel=stylesheet]')].map(link=>new Promise((resolve,reject)=>{const node=document.createElement('link');node.rel='stylesheet';node.href=link.getAttribute('href');node.onload=resolve;node.onerror=reject;document.head.append(node);})));
   const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111',now='2026-12-07T16:00:00.000Z';
   const ids={user:id(80),business:id(81),branch:id(82),other:id(83),tab:id(84),table:id(85)};
   window.S={id,ids,now,app:document.querySelector('#app'),locked:false,online:true,reads:[],decisions:[],receipts:new Map(),applied:0,rows:[],controller:new AbortController(),financial:0,beeps:0,audios:0};
   S.context={userId:ids.user,businessId:ids.business,branchId:ids.branch,role:'cashier',enabled:true,blocked:false,busy:false,online:true};
   S.make=(n,kind='waiter',status='pending')=>({id:id(n),tab_id:ids.tab,table_id:ids.table,table_name:'Mesa <1>',kind,status,revision:1,created_at:new Date(Date.parse(now)+n*1000).toISOString(),updated_at:now,acknowledged_at:null,resolved_at:null,cancelled_at:null,reason:'',phone:'PRIVATE CONTACT',credential:'PRIVATE SECRET',total_cents:999999});
   S.rows=Array.from({length:51},(_,n)=>S.make(n+1,n===0?'bill':'waiter'));
   const snapshot=(branch,cursor)=>{const all=branch===ids.branch?S.rows.filter(row=>['pending','acknowledged'].includes(row.status)):[],list=all.filter(row=>!cursor||row.created_at>cursor.created_at||row.created_at===cursor.created_at&&row.id>cursor.id),rows=list.slice(0,50),last=rows.at(-1);return {version:1,generated_at:new Date().toISOString(),requests:structuredClone(rows),pending_count:all.filter(row=>row.status==='pending').length,acknowledged_count:all.filter(row=>row.status==='acknowledged').length,total_count:all.length,has_more:list.length>50,next_cursor:list.length>50?{created_at:last.created_at,id:last.id}:null};};
   const branches=[{id:ids.branch,name:'Principal'},{id:ids.other,name:'Outra filial'}];
   window.mock={isScreenLocked:()=>S.locked,async myAccessStatus(){return {allowed:true,reason:'open'};},async merchantBranches(){return branches;},async merchantSnapshot(){return {role:'cashier',products:[],branches,sessions:[],sales:[]};},async restaurantSnapshot(business,branch){return {tables:branch===ids.branch?[{id:ids.table,name:'Mesa 1',occupied:true}]:[],products:[],tabs:[]};},async restaurantGuestQueue(){return {premium_active:true,pending_count:0,sessions:[]};},async restaurantTableQr(){return {premium_active:true,business_name:'Restaurante',branch_name:'Principal',tables:[]};},async comandaBranches(){return branches;},async signOut(){},
    async restaurantServiceQueue(business,branch,{cursor=null}={}){S.reads.push({business,branch,cursor});const value=snapshot(branch,cursor);if(S.holdRead&&branch===ids.branch){S.holdRead=false;await new Promise(resolve=>S.releaseRead=resolve);}return value;},
    async restaurantServiceDecide(business,branch,{signal,...action}){S.decisions.push({business,branch,...action});if(S.holdDecision){S.holdDecision=false;await new Promise(resolve=>S.releaseDecision=resolve);}if(S.failBefore){S.failBefore=false;throw Error('response lost');}if(S.receipts.has(action.key))return {request:structuredClone(S.receipts.get(action.key)),duplicate:true};const row=S.rows.find(row=>row.id===action.requestId);if(row.revision!==action.revision)throw Object.assign(Error('conflict'),{detail:'restaurant_service_conflict'});row.revision++;row.status={acknowledge:'acknowledged',resolve:'resolved',cancel:'cancelled'}[action.action];row.updated_at=new Date().toISOString();S.applied++;S.receipts.set(action.key,structuredClone(row));if(S.failAfter){S.failAfter=false;throw Error('response lost');}return {request:structuredClone(row),duplicate:false};},
    async restaurantServiceLookup(business,branch,request,key){return {matched:S.receipts.has(key),request:structuredClone(S.receipts.get(key)||S.rows.find(row=>row.id===request))};},
    async restaurantAction(){S.financial++;throw Error('Service must not invoke payment');}
   };
   window.AudioContext=class {constructor(){S.audios++;this.state='running';this.currentTime=0;this.destination={};}async resume(){}async close(){this.state='closed';}createOscillator(){return {frequency:{value:0},connect(){},start(){S.beeps++;},stop(){},disconnect(){}};}createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}};
   S.app.innerHTML='<div data-restaurant-service-admin></div><p data-message role="status"></p>';
   const {createRestaurantServiceAdmin}=await import('/src/restaurant-service-admin.js');S.create=createRestaurantServiceAdmin;
   S.mount=()=>{S.admin=S.create({root:S.app,client:mock,getContext:()=>S.context,signal:S.controller.signal,onChange:queue=>S.count=queue?.total_count||0,showMessage:message=>{S.message=message;const node=document.querySelector('[data-message]');if(node)node.textContent=message;}});};
   S.mount();await S.admin.refresh({force:true});
  })()`);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-service-row]").length'),50);assert.equal(await evaluate(client,'S.count'),51);
  assert.equal(await evaluate(client,'S.audios'),0,'sound is never initialized without a gesture');
  assert.doesNotMatch(await evaluate(client,'S.app.textContent'),/PRIVATE CONTACT|PRIVATE SECRET|999999/);
  for(const width of [320,390]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'service panel fits '+width+' px');}
  await evaluate(client,'document.querySelector("[data-service-action=next]").click()');await waitFor(client,'document.querySelectorAll("[data-service-row]").length===1&&document.querySelector("[data-service-row]").dataset.serviceRow===S.id(51)');
  assert.equal(await evaluate(client,'S.reads.some(read=>read.cursor?.id===S.id(50))'),true,'FIFO continues with a keyset cursor');
  await evaluate(client,'document.querySelector("[data-service-action=previous]").click()');await waitFor(client,'document.querySelectorAll("[data-service-row]").length===50');
  await evaluate(client,`(async()=>{const form=[...document.querySelectorAll('[data-service-form]')].find(form=>form.dataset.serviceRequest===S.id(2));form.closest('details').open=true;form.elements.reason.value='Cliente mudou de ideia';form.elements.reason.focus();form.elements.reason.setSelectionRange(8,8);S.rows[0].status='acknowledged';S.rows[0].revision++;await S.admin.refresh({force:true});})()`);
  assert.equal(await evaluate(client,'(()=>{const form=[...document.querySelectorAll("[data-service-form]")].find(form=>form.dataset.serviceRequest===S.id(2));return form.closest("details").open&&form.elements.reason.value==="Cliente mudou de ideia"&&document.activeElement===form.elements.reason&&form.elements.reason.selectionStart===8;})()'),true);
  await evaluate(client,`(()=>{S.holdDecision=true;const button=[...document.querySelectorAll('[data-service-action=acknowledge]')].find(button=>button.dataset.serviceRequest===S.id(3));button.click();button.click();})()`);
  await waitFor(client,'typeof S.releaseDecision==="function"');assert.equal(await evaluate(client,'S.decisions.length'),1);
  await evaluate(client,'S.releaseDecision()');await waitFor(client,'[...document.querySelectorAll("[data-service-row]")].find(row=>row.dataset.serviceRow===S.id(3))?.dataset.serviceStatus==="acknowledged"&&!document.querySelector("[data-service-action=recover]")');
  assert.equal(await evaluate(client,'S.applied'),1);
  await evaluate(client,'S.failAfter=true;[...document.querySelectorAll("[data-service-action=acknowledge]")].find(button=>button.dataset.serviceRequest===S.id(4)).click()');await waitFor(client,'!!document.querySelector("[data-service-action=recover]")&&!document.querySelector("[data-service-action=recover]").disabled');
  await evaluate(client,'S.rows[3].status="resolved";S.rows[3].revision++;document.querySelector("[data-service-action=recover]").click()');
  await waitFor(client,'!document.querySelector("[data-service-action=recover]")&&![...document.querySelectorAll("[data-service-row]")].some(row=>row.dataset.serviceRow===S.id(4))');
  assert.equal(await evaluate(client,'S.applied'),2,'an original receipt does not resurrect a later resolved call');
  await evaluate(client,'S.failBefore=true;[...document.querySelectorAll("[data-service-action=acknowledge]")].find(button=>button.dataset.serviceRequest===S.id(5)).click()');await waitFor(client,'!!document.querySelector("[data-service-action=recover]")&&!document.querySelector("[data-service-action=recover]").disabled');
  await evaluate(client,'S.controller.abort();S.controller=new AbortController();S.mount();S.admin.render();');assert.equal(await evaluate(client,'!!document.querySelector("[data-service-action=recover]")'),true,'uncertain UUID is recovered after remount');
  await evaluate(client,'document.querySelector("[data-service-action=recover]").click()');await waitFor(client,'!!document.querySelector("[data-service-action=retry]")&&!document.querySelector("[data-service-action=retry]").disabled');
  await evaluate(client,'document.querySelector("[data-service-action=retry]").click()');await waitFor(client,'!document.querySelector("[data-service-action=recover]")');
  assert.equal(await evaluate(client,'S.decisions.at(-1).key===S.decisions.at(-2).key'),true,'explicit retry retains the operation key');
  await evaluate(client,'document.querySelector("[data-service-action=sound]").click()');await waitFor(client,'S.audios===1&&S.beeps===1');
  await evaluate(client,'S.rows.push(S.make(52));S.admin.refresh({force:true})');await waitFor(client,'S.beeps===2');await evaluate(client,'S.admin.refresh({force:true})');assert.equal(await evaluate(client,'S.beeps'),2,'unchanged reads do not sound again');
  const decisions=await evaluate(client,'S.decisions.length');
  await evaluate(client,'S.context.online=false;S.admin.render();document.querySelector("[data-service-action=acknowledge]").dispatchEvent(new MouseEvent("click",{bubbles:true}));');assert.equal(await evaluate(client,'S.decisions.length'),decisions);
  await evaluate(client,'S.context.online=true;S.context.blocked=true;S.admin.render()');assert.equal(await evaluate(client,'document.querySelectorAll("[data-service-row]").length'),0);assert.equal(await evaluate(client,'S.count'),0);
  await evaluate(client,'S.context.blocked=false;S.admin.refresh({force:true})');await waitFor(client,'document.querySelectorAll("[data-service-row]").length>0');
  await evaluate(client,'S.holdRead=true;void S.admin.refresh({force:true})');await waitFor(client,'typeof S.releaseRead==="function"');
  await evaluate(client,'S.context.branchId=S.ids.other;S.admin.render();S.admin.refresh({force:true})');await waitFor(client,'S.count===0&&!document.querySelector("[data-service-row]")');
  await evaluate(client,'S.releaseRead()');await sleep(100);assert.equal(await evaluate(client,'S.count'),0);assert.doesNotMatch(await evaluate(client,'S.app.textContent'),/Mesa <1>/);

  await evaluate(client,`(async()=>{S.controller.abort();S.rows=[S.make(60,'bill'),S.make(61,'napkins')];S.reads=[];const {mountSupabaseMerchantPilot}=await import('/src/supabase-shop-dashboard.js');S.stopMerchant=await mountSupabaseMerchantPilot({root:S.app,client:mock,account:{userId:S.ids.user,email:'caixa@example.test',ubuntuAdmin:false,grants:[{id:S.ids.business,name:'Restaurante',role:'cashier',businessType:'restaurant'}]},onLogout(){}});})()`);
  await waitFor(client,'document.querySelector("[data-shop-bell-count]")?.textContent==="2"');
  await evaluate(client,'document.querySelector("[data-shop-notifications]").click()');assert.equal(await evaluate(client,'document.querySelectorAll("[data-service-notice]").length'),2);
  await evaluate(client,'document.querySelector("[data-service-notice]").click()');await waitFor(client,'document.querySelectorAll("[data-service-row]").length===2');
  assert.match(await evaluate(client,'S.app.textContent'),/Pedidos do balcão/);assert.equal(await evaluate(client,'document.activeElement?.dataset.serviceRow===S.id(60)'),true,'notification selects the actual request');
  await evaluate(client,'[...document.querySelectorAll("[data-service-action=acknowledge]")].find(button=>button.dataset.serviceRequest===S.id(60)).click()');await waitFor(client,'!!document.querySelector("[data-service-action=resolve]")');
  assert.equal(await evaluate(client,'document.querySelector("[data-service-action=resolve]").textContent'),'Conta apresentada');
  await evaluate(client,'document.querySelector("[data-service-action=resolve]").click()');await waitFor(client,'document.querySelector("[data-shop-bell-count]")?.textContent==="1"');assert.equal(await evaluate(client,'S.financial'),0);
  await evaluate(client,`(async()=>{S.stopMerchant();const {mountComandaDashboard}=await import('/src/comanda-dashboard.js');S.stopComanda=mountComandaDashboard({root:S.app,client:mock,account:{userId:S.ids.user,grants:[{id:S.ids.business,name:'Restaurante',role:'comanda'}]},onLogout(){}});})()`);
  await waitFor(client,'document.querySelectorAll("[data-service-row]").length===1&&document.querySelector("[data-comanda-service-count]")?.textContent==="1"');
  assert.doesNotMatch(await evaluate(client,'S.app.textContent'),/PRIVATE CONTACT|PRIVATE SECRET|999999/);
  await evaluate(client,'document.querySelector("[data-service-action=acknowledge]").click()');await waitFor(client,'!!document.querySelector("[data-service-action=resolve]")');
  await evaluate(client,'document.querySelector("[data-service-action=resolve]").click()');await waitFor(client,'document.querySelector("[data-comanda-service-count]")?.textContent==="0"');
  assert.equal(await evaluate(client,'S.financial'),0);assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);await evaluate(client,'S.stopComanda()');
 }finally{client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});

