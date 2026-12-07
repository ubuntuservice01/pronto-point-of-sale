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
async function waitFor(client,expression){for(let i=0;i<90;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Guest service state missing: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-3200)'));}
async function browser(run){
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-guest-service-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{await Promise.all(['restaurant-menu-public','restaurant-guest','restaurant-order'].map(name=>new Promise((resolve,reject)=>{const node=document.createElement('link');node.rel='stylesheet';node.href='/src/'+name+'.css';node.onload=resolve;node.onerror=reject;document.head.append(node);})));document.body.className='guest-page';document.body.innerHTML='<main><div id="menu"></div><section id="guest-order"></section><section id="guest-service"></section></main>';})()`);
  await run(client);
 }finally{try{if(client)await evaluate(client,'window.controller?.stop();window.order?.stop();for(const release of window.S?.held||[])release()');}catch{}client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
}

test('guest service recovers lost responses, confirms the shared bill and isolates ended sessions without replay',{skip:!chrome,timeout:70000},()=>browser(async client=>{
 await evaluate(client,`(async()=>{
  const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
  window.S={ids:{slug:id(1),session:id(2),other:id(3)},records:[],receipts:new Map(),calls:[],writes:0,held:[],holdWrite:false,loseWrite:false,failBeforeWrite:false,holdSnapshot:false,failSnapshot:false,terminal:false,premium:true,billAt:null,changes:[]};S.session=S.ids.session;
  const base=()=>({version:1,generated_at:new Date().toISOString(),session_id:S.session,requests:S.records.filter(row=>row.session===S.session).map(row=>({...row,phone:'PRIVATE PHONE',customer_name:'ANOTHER CUSTOMER'})),bill:{requested:!!S.billAt,requested_at:S.billAt,can_request:!S.billAt},allowed_kinds:S.billAt?[]:S.premium?['waiter','cutlery','napkins','assistance','bill']:['bill'],has_more:false,other_customer_total:999999});
  window.mock={async service(slug,action,data){S.calls.push({slug,action,data:structuredClone(data)});
   if(action==='snapshot'){if(S.failSnapshot)throw Error('PRIVATE DATABASE DETAIL');const value=base();if(S.holdSnapshot){S.holdSnapshot=false;return new Promise(resolve=>S.held.push(()=>resolve(value)));}return value;}
   if(action==='lookup'){const result=S.receipts.get(data.key);if(!result)return {matched:false,request:null};const value=structuredClone(result.request);return {matched:true,request:S.terminal?{id:value.id,key:value.key,kind:value.kind,status:value.status,created_at:value.created_at,updated_at:value.updated_at,phone:'PRIVATE PHONE'}:value};}
   if(action==='request'){
    if(S.failBeforeWrite){S.failBeforeWrite=false;throw Error('lost before commit');}
    let result=S.receipts.get(data.key);
    if(!result){const existing=S.records.find(row=>row.session===S.session&&row.kind===data.kind&&['pending','acknowledged'].includes(row.status));const now=new Date().toISOString();
     const record=existing||{id:crypto.randomUUID(),key:data.key,kind:data.kind,status:'pending',revision:1,created_at:now,updated_at:now,acknowledged_at:null,resolved_at:null,cancelled_at:null,session:S.session};
     if(!existing){S.writes++;S.records.push(record);}if(data.kind==='bill'){if(data.confirmed!==true)throw Error('bill confirmation missing');S.billAt=now;}
     result={request:{...record,key:data.key},duplicate:!!existing,bill:{requested:!!S.billAt,requested_at:S.billAt}};S.receipts.set(data.key,structuredClone(result));
    }
    if(S.holdWrite){S.holdWrite=false;await new Promise(resolve=>S.held.push(resolve));}if(S.loseWrite){S.loseWrite=false;throw Error('response lost after commit');}return structuredClone(result);
   }
  }};
  const {mountRestaurantGuestService}=await import('/src/restaurant-guest-service.js');
  window.access={table:{},session:{id:S.session,status:'authorized',credential_rotated:true,digital_enabled:true},healthy:true,loading:false,busy:false};
  window.mount=()=>{window.controller=mountRestaurantGuestService({root:document.querySelector('#guest-service'),slug:S.ids.slug,client:mock,pollInterval:250,onChange:value=>S.changes.push(value.kind)});controller.updateSession(access);};mount();
 })()`);
 await waitFor(client,'document.querySelector("[data-service-sync]")?.dataset.serviceState==="current"');
 assert.doesNotMatch(await evaluate(client,'document.body.innerText'),/PRIVATE PHONE|ANOTHER CUSTOMER|999999/);
 for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);}
 await evaluate(client,'S.holdWrite=true;S.loseWrite=true;document.querySelector("[data-service-kind=waiter]").click();document.querySelector("[data-service-kind=waiter]").click()');
 await waitFor(client,'S.held.length===1');assert.equal(await evaluate(client,'S.writes'),1);assert.equal(await evaluate(client,'S.calls.filter(x=>x.action==="request").length'),1);
 await evaluate(client,'S.held.shift()()');await waitFor(client,'!!document.querySelector("[data-service-pending=waiter] [data-service-action=lookup]")&&!document.querySelector("[data-service-pending=waiter] [data-service-action=lookup]").disabled');
 assert.equal(await evaluate(client,'S.calls.filter(x=>x.action==="lookup").length'),0,'a lost response does not invent an automatic retry');
 await evaluate(client,'S.records[0].status="resolved";S.records[0].revision=3;S.records[0].resolved_at=S.records[0].updated_at=new Date().toISOString();controller.stop();mount()');
 await waitFor(client,'!document.querySelector("[data-service-pending=waiter]")&&!!document.querySelector("[data-service-request-state=resolved]")');
 assert.equal(await evaluate(client,'S.writes'),1,'reload recovers the old receipt without creating a second call');
 assert.equal(await evaluate(client,'[...S.receipts.values()][0].request.status'),'pending','receipt intentionally contains original state');
 assert.equal(await evaluate(client,'document.querySelector("[data-service-request]").dataset.serviceRequestState'),'resolved','lookup receipt must not replace current resolved state');
 assert.equal(await evaluate(client,'Object.keys(sessionStorage).filter(key=>key.startsWith("pronto.restaurant.service.v1")).length'),0);

 await evaluate(client,'S.failBeforeWrite=true;document.querySelector("[data-service-kind=cutlery]").click()');await waitFor(client,'!!document.querySelector("[data-service-pending=cutlery]")&&!document.querySelector("[data-service-pending=cutlery] button").disabled');
 const failedKey=await evaluate(client,'S.calls.filter(x=>x.action==="request").at(-1).data.key');
 await evaluate(client,'document.querySelector("[data-service-pending=cutlery] [data-service-action=lookup]").click()');await waitFor(client,'!!document.querySelector("[data-service-pending=cutlery] [data-service-action=retry]")&&!document.querySelector("[data-service-pending=cutlery] [data-service-action=retry]").disabled');
 const beforeOffline=await evaluate(client,'S.calls.filter(x=>x.action==="request").length');
 await evaluate(client,'Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true});window.dispatchEvent(new Event("offline"))');
 const readsOffline=await evaluate(client,'S.calls.length');await sleep(500);assert.equal(await evaluate(client,'S.calls.length'),readsOffline);assert.equal(await evaluate(client,'document.querySelector("[data-service-kind=assistance]").disabled'),true);
 await evaluate(client,'Object.defineProperty(navigator,"onLine",{get:()=>true,configurable:true});window.dispatchEvent(new Event("online"))');await waitFor(client,'!document.querySelector("[data-service-pending=cutlery] [data-service-action=retry]").disabled');
 assert.equal(await evaluate(client,'S.calls.filter(x=>x.action==="request").length'),beforeOffline,'reconnection never submits a pending service action');
 await evaluate(client,'document.querySelector("[data-service-pending=cutlery] [data-service-action=retry]").click()');await waitFor(client,'!document.querySelector("[data-service-pending=cutlery]")&&S.writes===2');
 assert.equal(await evaluate(client,'S.calls.filter(x=>x.action==="request").at(-1).data.key'),failedKey);

 await evaluate(client,'S.premium=false;access={...access,session:{...access.session,digital_enabled:false}};controller.updateSession(access);void controller.refresh()');await waitFor(client,'document.querySelector("[data-service-kind=assistance]").disabled&&!document.querySelector("[data-service-kind=bill]").disabled');
 await evaluate(client,'document.querySelector("[data-service-kind=bill]").click()');await waitFor(client,'document.querySelector("dialog").open');
 assert.match(await evaluate(client,'document.querySelector("dialog").textContent'),/conta partilhada|Novos pedidos digitais/);
 assert.equal(await evaluate(client,'S.writes'),2,'opening the bill dialogue does not send a request');
 await evaluate(client,'document.querySelector("[data-service-action=dismiss]").click()');assert.equal(await evaluate(client,'document.querySelector("dialog").open'),false);
 await evaluate(client,'document.querySelector("[data-service-kind=bill]").click();document.querySelector("[data-service-action=confirm]").click()');await waitFor(client,'S.writes===3&&document.querySelector("[data-service-bill]").textContent.includes("já foi solicitada")');
 assert.equal(await evaluate(client,'S.calls.filter(x=>x.action==="request").at(-1).data.confirmed'),true);
 assert.equal(await evaluate(client,'document.querySelector("[data-service-kind=bill]").disabled'),true);assert.ok((await evaluate(client,'S.changes')).includes('bill'));
 assert.doesNotMatch(await evaluate(client,'document.body.innerText'),/PRIVATE PHONE|ANOTHER CUSTOMER|PRIVATE DATABASE DETAIL|999999/);

 await evaluate(client,'S.billAt=null;S.premium=true;S.holdSnapshot=true;void controller.refresh()');await waitFor(client,'S.held.length===1');
 await evaluate(client,'S.session=S.ids.other;access={...access,session:{...access.session,id:S.session,digital_enabled:true}};controller.updateSession(access)');
 await waitFor(client,'!document.querySelector("[data-service-request]")&&document.querySelector("[data-service-sync]").dataset.serviceState==="current"');
 await evaluate(client,'S.held.shift()()');await sleep(400);assert.equal(await evaluate(client,'document.querySelectorAll("[data-service-request]").length'),0,'old session snapshot cannot restore previous calls or bill');
 await evaluate(client,'S.holdWrite=true;document.querySelector("[data-service-kind=napkins]").click()');await waitFor(client,'S.held.length===1');
 await evaluate(client,'S.terminal=true;controller.updateSession({...access,session:{...access.session,status:"closed",digital_enabled:false}});S.held.shift()()');
 await waitFor(client,'!document.querySelector("#guest-service").hidden&&!!document.querySelector("[data-service-pending=napkins]")&&!document.querySelector("[data-service-pending=napkins] button").disabled');
 assert.equal(await evaluate(client,'document.querySelector("[data-service-history]").hidden'),true);
 await evaluate(client,'document.querySelector("[data-service-pending=napkins] [data-service-action=lookup]").click()');await waitFor(client,'document.querySelector("[data-service-feedback]").textContent.includes("tentativa foi registada")');
 assert.equal(await evaluate(client,'document.querySelector("#guest-service").hidden'),false);assert.equal(await evaluate(client,'document.querySelectorAll("[data-service-pending]").length'),0);
 assert.doesNotMatch(await evaluate(client,'document.querySelector("#guest-service").innerText'),/As minhas chamadas|A aguardar atendimento|PRIVATE PHONE|ANOTHER CUSTOMER/);
 assert.equal(await evaluate(client,'Object.keys(sessionStorage).filter(key=>key.startsWith("pronto.restaurant.service.v1")).length'),0);
}));

test('order tracking observes ready to delivered without ETA and preserves fields on refresh and reconnection',{skip:!chrome,timeout:45000},()=>browser(async client=>{
 await evaluate(client,`(async()=>{
  const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
  window.S={ids:{slug:id(1),session:id(2),product:id(3),order:id(4),key:id(5)},status:'ready',reads:0,fail:false,submits:0,held:[]};
  const item={product_id:S.ids.product,name:'Prato <img src=x onerror="window.trackingXss=true">',category:'Pratos',description:'',unit:'un',allow_fractional:false,price_cents:10000,available:true,minutes:20,sector:'kitchen',extras:[]};
  const menu={revision:1,title:'Ementa',color:'#183b32',ordering_enabled:true,identity:null,items:[item]};
  const receipt=()=>({id:S.ids.order,key:S.ids.key,status:'accepted',revision:2,actionable:false,created_at:'2026-12-07T12:00:00Z',decided_at:'2026-12-07T12:01:00Z',reason:null,total_cents:10000,accepted_total_cents:10000,items:[{name:item.name,quantity:1,unit:'un',line_total_cents:10000,note:'',extras:[],line_index:0,decision_status:'accepted',service_status:S.status,preparing_at:'2026-12-07T12:02:00Z',ready_at:'2026-12-07T12:03:00Z',delivered_at:S.status==='delivered'?'2026-12-07T12:04:00Z':null,cancelled_at:S.status==='cancelled'?'2026-12-07T12:05:00Z':null,cancel_reason:S.status==='cancelled'?'Anulação confirmada <img src=x onerror="window.trackingXss=true">':null}]});
  const mock={async orderCatalog(){return structuredClone(menu);},async orders(){S.reads++;if(S.fail)throw Error('PRIVATE TRACKING DETAIL');const current=receipt(),pending={...current,id:id(6),key:id(7),status:'pending',revision:1,actionable:true,decided_at:null,accepted_total_cents:null,items:current.items.map(item=>({...item,decision_status:'pending',service_status:null,preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null,cancel_reason:null}))};return {orders:S.pending?[current,pending]:[current]};},async orderIdentify(){},async orderSubmit(){S.submits++;return receipt();}};S.mock=mock;
  const {mountRestaurantOrder}=await import('/src/restaurant-order.js');window.order=mountRestaurantOrder({root:document.querySelector('#guest-order'),menuRoot:document.querySelector('#menu'),slug:S.ids.slug,client:mock,pollInterval:250});
  window.access={table:{menu},session:{id:S.ids.session,status:'authorized',credential_rotated:true,digital_enabled:true},healthy:true,loading:false,busy:false};order.updateSession(access);
 })()`);
 await waitFor(client,'!!document.querySelector("[data-order-service=ready]")&&document.querySelector("[data-order-sync]").dataset.syncState==="current"');
 assert.equal(await evaluate(client,'document.querySelector("[aria-current=step]").textContent'),'Pronto');
 await evaluate(client,'document.querySelector("[data-order-item]").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))');
 await evaluate(client,'(()=>{const input=document.querySelector("[data-order-edit=note]");input.value="Nota em edição sem sair do campo";input.focus();input.setSelectionRange(4,8);S.field=input;S.status="delivered";})()');
 await waitFor(client,'!!document.querySelector("[data-order-service=delivered]")');
 assert.equal(await evaluate(client,'document.querySelector("[aria-current=step]").textContent'),'Entregue');
 assert.equal(await evaluate(client,'S.field.isConnected&&document.activeElement===S.field&&S.field.value==="Nota em edição sem sair do campo"&&S.field.selectionStart===4&&S.field.selectionEnd===8'),true);
 assert.equal(await evaluate(client,'!!window.trackingXss'),false);
 await evaluate(client,'Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true});window.dispatchEvent(new Event("offline"))');
 const reads=await evaluate(client,'S.reads');await sleep(600);assert.equal(await evaluate(client,'S.reads'),reads);assert.equal(await evaluate(client,'S.field.isConnected&&S.field.value==="Nota em edição sem sair do campo"'),true);
 assert.equal(await evaluate(client,'document.querySelector("[data-order-sync]").dataset.syncState'),'stale');
 await evaluate(client,'Object.defineProperty(navigator,"onLine",{get:()=>true,configurable:true});window.dispatchEvent(new Event("online"))');await waitFor(client,'document.querySelector("[data-order-sync]").dataset.syncState==="current"');
 assert.equal(await evaluate(client,'S.submits'),0);assert.equal(await evaluate(client,'S.field.isConnected&&S.field.value==="Nota em edição sem sair do campo"'),true);
 await evaluate(client,'S.mock.orderEta=async()=>new Promise(resolve=>S.held.push(()=>resolve({})));void order.refreshEstimates()');await waitFor(client,'S.held.length===1');
 await evaluate(client,'S.status="cancelled";S.pending=true');await waitFor(client,'!!document.querySelector("[data-order-service=cancelled]")&&!!document.querySelector("[data-order-state=pending]")');
 assert.equal(await evaluate(client,'document.querySelector("[data-order-consumption]").textContent'),'0,00 MT');
 assert.equal(await evaluate(client,'document.querySelector("[data-order-pending-total]").textContent'),'100,00 MT');
 assert.match(await evaluate(client,'document.querySelector("[data-order-cancel-reason]").textContent'),/Anulação confirmada <img/);
 assert.equal(await evaluate(client,'document.querySelector("[data-order-state=accepted] [data-order-accepted]").textContent'),'100,00 MT');
 assert.equal(await evaluate(client,'!!window.trackingXss'),false);
 assert.equal(await evaluate(client,'S.held.length'),1,'a held forecast does not delay the history update');
 await evaluate(client,'S.fail=true');await waitFor(client,'document.querySelector("[data-order-sync]").dataset.syncState==="stale"');assert.doesNotMatch(await evaluate(client,'document.body.innerText'),/PRIVATE TRACKING DETAIL/);
 await evaluate(client,'S.fail=false;Object.defineProperty(document,"hidden",{get:()=>true,configurable:true});document.dispatchEvent(new Event("visibilitychange"))');
 const hiddenReads=await evaluate(client,'S.reads');await sleep(600);assert.equal(await evaluate(client,'S.reads'),hiddenReads);
 await evaluate(client,'Object.defineProperty(document,"hidden",{get:()=>false,configurable:true});document.dispatchEvent(new Event("visibilitychange"))');await waitFor(client,'document.querySelector("[data-order-sync]").dataset.syncState==="current"');
 for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);}
 await evaluate(client,'order.updateSession({...access,session:{...access.session,status:"revoked",digital_enabled:false}})');
 assert.equal(await evaluate(client,'document.querySelectorAll("[data-order-progress],.restaurant-order-record,[data-cart-line]").length'),0);
}));

test('the actual QR page composes tracking and service, and bill confirmation refreshes the session before further orders',{skip:!chrome,timeout:35000},()=>browser(async client=>{
 const origin=await evaluate(client,'location.origin');
 await client.send('Page.addScriptToEvaluateOnNewDocument',{source:`
  const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
  window.S={ids:{slug:id(1),session:id(2),product:id(3),request:id(4)},calls:[],sessionReads:0,serviceWrites:0,orderWrites:0,billAt:null,requests:[]};
  sessionStorage.setItem('pronto.restaurant.guest.v1:'+S.ids.slug,JSON.stringify({version:1,secret:'ab'.repeat(32)}));
  const menu=()=>({revision:1,title:'Ementa de teste',color:'#183b32',video:'',ordering_enabled:true,identity:null,items:[{product_id:S.ids.product,name:'Prato de teste',category:'Refeições',description:'Arroz',unit:'un',allow_fractional:false,price_cents:10000,available:true,minutes:15,sector:'kitchen',extras:[]}]});
  const session=()=>({id:S.ids.session,reference:'REF12345',status:'authorized',expires_at:'2099-12-07T18:00:00Z',credential_rotated:true,digital_enabled:!S.billAt,can_claim:false});
  const result=value=>new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  const originalFetch=fetch.bind(window);window.fetch=async(input,options)=>{
   const url=String(input);if(!url.includes('.supabase.co/rest/v1/rpc/'))return originalFetch(input,options);
   const name=url.split('/').at(-1),data=JSON.parse(options.body);S.calls.push({name,data});
   if(name==='pronto_public_restaurant_table')return result({table_name:'Mesa 1',business_name:'Restaurante',available:true,menu:menu()});
   if(name==='pronto_restaurant_guest'){S.sessionReads++;return result(session());}
   if(name==='pronto_restaurant_guest_catalog')return result(menu());
   if(name==='pronto_restaurant_guest_orders')return result({orders:[]});
   if(name==='pronto_restaurant_guest_submit'){S.orderWrites++;return new Response('{}',{status:409});}
   if(name==='pronto_restaurant_guest_eta'){
    const eta={available:false,reason:'zero_capacity',lower_minutes:null,upper_minutes:null,ready_at:null,updated_at:new Date().toISOString(),source:null};
    return result({version:1,generated_at:new Date().toISOString(),cart:data.p_items.length?{...eta,items:data.p_items.map((_,line_index)=>({line_index,...eta}))}:null,orders:[]});
   }
   if(name==='pronto_restaurant_guest_service'){
    if(data.p_action==='snapshot')return result({version:1,generated_at:new Date().toISOString(),session_id:S.ids.session,requests:S.requests,bill:{requested:!!S.billAt,requested_at:S.billAt,can_request:!S.billAt},allowed_kinds:S.billAt?[]:['waiter','cutlery','napkins','assistance','bill'],has_more:false});
    if(data.p_action==='request'&&data.p_data.kind==='bill'&&data.p_data.confirmed===true){S.serviceWrites++;const now=new Date().toISOString();S.billAt=now;const request={id:S.ids.request,key:data.p_data.key,kind:'bill',status:'pending',revision:1,created_at:now,updated_at:now,acknowledged_at:null,resolved_at:null,cancelled_at:null};S.requests=[request];return result({request,duplicate:false,bill:{requested:true,requested_at:now}});}
    if(data.p_action==='lookup')return result({request:null,matched:false});
   }
   return new Response(JSON.stringify({message:'test endpoint unavailable'}),{status:404,headers:{'Content-Type':'application/json'}});
  };
 `});
 await client.send('Page.navigate',{url:origin+'/mesa/index.html?mesa=11111111-1111-4111-8111-111111111111'});
 await waitFor(client,'!!document.querySelector("[data-order-item]")&&document.querySelector("[data-service-sync]")?.dataset.serviceState==="current"');
 assert.equal(await evaluate(client,'S.serviceWrites'),0);assert.equal(await evaluate(client,'S.orderWrites'),0);
 assert.equal(await evaluate(client,'!!document.querySelector("[data-order-sync]")&&!document.querySelector("#guest-service").hidden'),true);
 await evaluate(client,'document.querySelector("[data-order-item]").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))');
 await waitFor(client,'!!document.querySelector("[data-cart-line]")&&!document.querySelector("[data-order-action=submit]").disabled');
 const reads=await evaluate(client,'S.sessionReads');
 await evaluate(client,'document.querySelector("[data-service-kind=bill]").click()');await waitFor(client,'document.querySelector("dialog").open');
 assert.equal(await evaluate(client,'S.serviceWrites'),0);
 await evaluate(client,'document.querySelector("[data-service-action=confirm]").click()');
 await waitFor(client,'S.serviceWrites===1&&document.querySelector("[data-order-action=submit]").disabled&&document.querySelector("[data-order-item] button").disabled');
 assert.ok(await evaluate(client,'S.sessionReads')>reads,'the real compositor refreshes authoritative session state after the service action');
 assert.equal(await evaluate(client,'S.orderWrites'),0);
 assert.equal(await evaluate(client,'document.querySelector("[data-order-unavailable]").hidden'),false);
 assert.match(await evaluate(client,'document.querySelector("[data-service-bill]").textContent'),/já foi solicitada/);
 assert.equal(await evaluate(client,'S.calls.filter(call=>call.name==="pronto_restaurant_guest_service"&&call.data.p_action==="request").length'),1);
}));
