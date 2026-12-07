import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {createPreviewServer} from '../scripts/dev.mjs';

const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(command=>spawnSync('which',[command],{stdio:'ignore'}).status===0);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function connect(url){
 const socket=new WebSocket(url);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 let next=0;const pending=new Map();socket.addEventListener('message',event=>{const value=JSON.parse(event.data),call=pending.get(value.id);if(call){pending.delete(value.id);value.error?call.reject(Error(JSON.stringify(value.error))):call.resolve(value.result);}});
 return {send(method,params={}){return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});},close(){socket.close();}};
}
async function evaluate(client,expression){const result=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;}
async function waitFor(client,expression){for(let i=0;i<60;i++){if(await evaluate(client,expression))return;await sleep(100);}throw Error('Counter order state missing: '+expression);}

test('Digital counter queue discards old branch reads, clears inaccessible data and fits a phone',{skip:!chrome,timeout:35000},async()=>{
 const preview=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-order-counter-'));
 const server=createServer((req,res)=>{
  if(req.url==='/__order_counter_test'){
   res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
   res.end('<!doctype html><html lang="pt-MZ"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/restaurant-guest-admin.css"></head><body><main id="fixture"><span id="count"></span><div data-restaurant-guest-admin></div></main></body></html>');
  }else preview.emit('request',req,res);
 });
 let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,'about:blank'],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(p=>p.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}
  assert.ok(page?.webSocketDebuggerUrl);client=await connect(page.webSocketDebuggerUrl);
  await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await client.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/__order_counter_test'});await waitFor(client,'!!document.querySelector("#fixture")');
  await evaluate(client,`(async()=>{
   const {createRestaurantGuestAdmin}=await import('/src/restaurant-guest-admin.js');
   window.context={userId:'user',businessId:'business',branchId:'A',role:'cashier',enabled:true,blocked:false,busy:false,online:true};
   window.counterOrders={orders:[{id:'order-a',table_id:'table-a',table_name:'Mesa A',reference:'REF-A',customer_name:'Ana <img src=x onerror=window.bad=true>',phone_masked:'+258*****1234',status:'pending',actionable:true,invalid_reason:null,created_at:new Date().toISOString(),items:[{name:'Pizza',unit:'un',quantity:1,price_cents:100,unit_total_cents:100,line_total_cents:100,extras:[],note:'Nota'}],total_cents:100}],pending_count:1,visible_count:1,truncated:false};
   window.holdRead=false;window.failRead=false;window.held=null;window.reads=0;window.aborter=new AbortController();
   window.accessRows=[];
   window.admin=createRestaurantGuestAdmin({root:document.querySelector('#fixture'),signal:aborter.signal,getContext:()=>context,
    onChange:()=>{document.querySelector('#count').textContent=String(admin.getOrders()?.pending_count||0);},
    client:{restaurantGuestQueue:async()=>({sessions:structuredClone(accessRows),pending_count:accessRows.length,premium_active:true}),restaurantTableQr:async()=>({tables:[],business_name:'Restaurante',branch_name:'Filial',premium_active:true}),
     restaurantGuestOrderQueue:async()=>{reads++;if(failRead)throw Error('supabase_forbidden');const value=structuredClone(counterOrders);if(holdRead){holdRead=false;return new Promise(resolve=>{held=()=>resolve(value);});}return value;}}
   });
   await admin.refresh({interactive:true});context.online=false;
  })()`);
  assert.match(await evaluate(client,'document.querySelector("#fixture").innerText'),/Ana <img/);
  assert.equal(await evaluate(client,'!!window.bad'),false);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-restaurant-order] img").length'),0);
  assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);
  assert.equal(await evaluate(client,'document.querySelector("#count").textContent'),'1');
  await evaluate(client,'context.online=true;holdRead=true;void admin.refresh({interactive:true});');await waitFor(client,'typeof held==="function"');
  await evaluate(client,`(async()=>{
   context.branchId='B';admin.render();counterOrders={...counterOrders,orders:[{...counterOrders.orders[0],id:'order-b',table_name:'Mesa B',reference:'REF-B',customer_name:'Bruno'}]};
   await admin.refresh({interactive:true});context.online=false;held();
  })()`);
  await waitFor(client,'document.querySelector("[data-restaurant-order=order-b]")!==null');
  assert.doesNotMatch(await evaluate(client,'document.querySelector("#fixture").innerText'),/Ana|REF-A|Mesa A/);
  await evaluate(client,`(async()=>{
   accessRows=[{id:'access-b',table_id:'table-b',table_name:'Mesa B',reference:'ACCESS-B',status:'pending',created_at:new Date().toISOString(),expires_at:new Date(Date.now()+300000).toISOString(),device:'Android',tab_id:null,revision:0,table_occupied:true}];
   context.online=true;await admin.refresh({interactive:true});context.online=false;
   const field=document.querySelector('[data-guest-form] [name=reason]');field.value='Motivo ainda a escrever';field.focus();
  })()`);
  assert.equal(await evaluate(client,'document.activeElement===document.querySelector("[data-guest-form] [name=reason]")'),true);
  await evaluate(client,'(async()=>{context.online=true;failRead=true;await admin.refresh({force:true});context.online=false;})()');
  assert.equal(await evaluate(client,'document.querySelector("[data-guest-form] [name=reason]").value'),'Motivo ainda a escrever');
  assert.equal(await evaluate(client,'admin.getOrders()'),null);
  assert.equal(await evaluate(client,'document.querySelector("#count").textContent'),'0');
  assert.doesNotMatch(await evaluate(client,'document.querySelector("#fixture").innerText'),/Bruno|REF-B/);
  assert.match(await evaluate(client,'document.querySelector("#fixture").innerText'),/Não foi possível confirmar os pedidos/);
  await evaluate(client,`(async()=>{
   document.activeElement.blur();failRead=false;context.online=true;
   await admin.refresh({force:true});context.online=false;
  })()`);
  assert.equal(await evaluate(client,'document.querySelector("#count").textContent'),'1');
  assert.match(await evaluate(client,'document.querySelector("#fixture").innerText'),/Bruno|REF-B/);
  assert.doesNotMatch(await evaluate(client,'document.querySelector("#fixture").innerText'),/Não foi possível confirmar os pedidos/);
  await evaluate(client,'context.blocked=true;admin.render();');
  assert.equal(await evaluate(client,'admin.getOrders()'),null);
  assert.equal(await evaluate(client,'document.querySelector("[data-restaurant-guest-admin]").textContent'),'');
  await evaluate(client,'aborter.abort()');
 }finally{client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});

test('Counter decisions preserve focused drafts, recover uncertain outcomes and isolate late mutations',{skip:!chrome,timeout:45000},async()=>{
 const preview=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-order-decisions-'));
 const server=createServer((req,res)=>{
  if(req.url==='/__order_decision_test'){
   res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
   res.end('<!doctype html><html lang="pt-MZ"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/restaurant-guest-admin.css"></head><body><main id="fixture"><div data-restaurant-guest-admin></div></main></body></html>');
  }else preview.emit('request',req,res);
 });
 let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,'about:blank'],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(p=>p.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}
  assert.ok(page?.webSocketDebuggerUrl);client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');
  await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await client.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/__order_decision_test'});await waitFor(client,'!!document.querySelector("#fixture")');
  await evaluate(client,`(async()=>{
   const {createRestaurantGuestAdmin}=await import('/src/restaurant-guest-admin.js');
   window.uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
   window.context={userId:uid(1),businessId:uid(2),branchId:uid(3),role:'cashier',enabled:true,blocked:false,busy:false,online:true};
   window.messages=[];window.mutations=[];window.lookups=[];window.commits=[];window.notices=[];window.mode='normal';window.oldDecision=null;
   window.heldRead=null;window.holdRead=false;window.heldMutation=null;
   window.makeOrder=n=>({id:uid(n),session_id:uid(5),table_id:uid(6),table_name:'Mesa 1',reference:'SESS1234',customer_name:'Ana Cliente',
    phone_masked:'•••• 4567',verified:false,status:'pending',revision:1,actionable:true,can_reject:true,invalid_reason:null,
    created_at:new Date().toISOString(),decision_key:null,decided_at:null,reason:null,accepted_total_cents:null,total_cents:15000,
    items:[{name:'Prato <img src=x onerror=window.orderXss=true>',quantity:1,unit:'un',price_cents:10000,unit_total_cents:10000,line_total_cents:10000,note:'Sem sal',extras:[]},
     {name:'Sumo',quantity:1,unit:'un',price_cents:5000,unit_total_cents:5000,line_total_cents:5000,note:'',extras:[]}]
     .map((item,index)=>({...item,line_index:index,decision_status:'pending',service_status:null,preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null}))});
   window.rows=[makeOrder(10)];
   window.commitDecision=decision=>{
    const row=rows.find(row=>row.id===decision.orderId);if(row.decision_key===decision.key)return structuredClone(row);
    if(row.status!=='pending'||row.revision!==decision.revision)throw Object.assign(Error('supabase_conflict'),{detail:'restaurant_order_conflict'});
    row.status=!decision.accepted.length?'rejected':decision.accepted.length===row.items.length?'accepted':'partially_accepted';
    row.revision++;row.actionable=false;row.can_reject=false;row.decision_key=decision.key;row.decided_at=new Date().toISOString();row.reason=decision.reason||null;
    row.items=row.items.map(item=>({...item,decision_status:decision.accepted.includes(item.line_index)?'accepted':'rejected',service_status:decision.accepted.includes(item.line_index)?'queued':null}));
    row.accepted_total_cents=row.items.filter(item=>item.decision_status==='accepted').reduce((sum,item)=>sum+item.line_total_cents,0);
    commits.push({id:row.id,key:decision.key});return structuredClone(row);
   };
   window.mock={
    restaurantGuestQueue:async()=>({sessions:[],pending_count:0,premium_active:true}),
    restaurantTableQr:async()=>({tables:[],business_name:'Restaurante',branch_name:'Filial',premium_active:true}),
    restaurantGuestOrderQueue:async(business,branch)=>{
     const orders=branch===uid(3)?structuredClone(rows):[],value={orders,pending_count:orders.filter(row=>row.status==='pending').length,visible_count:orders.length,truncated:false};
     if(holdRead){holdRead=false;await new Promise(resolve=>heldRead=resolve);}return value;
    },
    restaurantGuestOrderDecide:async(business,branch,decision)=>{
     mutations.push({business,branch,decision:structuredClone(decision)});const activeMode=mode;mode='normal';
     if(activeMode==='lost-before')throw Error('network response unavailable');
     if(activeMode==='reconfirm')throw Object.assign(Error('supabase_conflict'),{detail:'restaurant_order_reconfirmation_required'});
     if(activeMode==='other-won')commitDecision(oldDecision);
     const result=commitDecision(decision);
     if(activeMode==='lost-after')throw Error('network response unavailable');
     if(activeMode==='hold')await new Promise(resolve=>heldMutation=resolve);
     return result;
    },
    restaurantGuestOrderLookup:async(business,branch,query)=>{
     lookups.push({business,branch,query:structuredClone(query)});const order=structuredClone(rows.find(row=>row.id===query.orderId));return {order,matched:order.decision_key===query.key};
    }
   };
   window.mount=()=>{window.aborter=new AbortController();window.admin=createRestaurantGuestAdmin({root:document.querySelector('#fixture'),client:mock,signal:aborter.signal,
    getContext:()=>context,showMessage:(message,error)=>messages.push({message,error}),onMutation:async value=>notices.push(value)});};
   mount();await admin.refresh({interactive:true});context.online=false;
   window.decide=(n,action='accept')=>{const form=Array.from(document.querySelectorAll('[data-order-form]')).find(form=>form.dataset.orderId===uid(n));
    const submitter=form.querySelector('[value='+action+']');form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true,submitter}));};
   window.prepare=(n,{accepted=[0,1],reason='',confirmed=true}={})=>{context.online=true;admin.render();const form=Array.from(document.querySelectorAll('[data-order-form]')).find(form=>form.dataset.orderId===uid(n));
    form.querySelectorAll('[name=accepted]').forEach(input=>input.checked=accepted.includes(Number(input.value)));form.elements.reason.value=reason;form.elements.confirmed.checked=confirmed;
    form.elements.reason.dispatchEvent(new Event('input',{bubbles:true}));form.elements.confirmed.dispatchEvent(new Event('change',{bubbles:true}));};
  })()`);
  assert.equal(await evaluate(client,'!!window.orderXss'),false);
  assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false);
  await evaluate(client,`(()=>{prepare(10,{accepted:[0],reason:'Motivo ainda a escrever',confirmed:true});const field=document.querySelector('[data-order-form] [name=reason]');field.focus();field.setSelectionRange(7,12);})()`);
  await evaluate(client,'(async()=>{rows.push(makeOrder(11));context.online=true;await admin.refresh({force:true});context.online=false;})()');
  assert.deepEqual(await evaluate(client,`(()=>{const form=document.querySelector('[data-order-form]');return {name:document.activeElement.name,reason:form.elements.reason.value,confirmed:form.elements.confirmed.checked,selected:[...form.querySelectorAll('[name=accepted]:checked')].map(input=>input.value),start:document.activeElement.selectionStart};})()`),
   {name:'reason',reason:'Motivo ainda a escrever',confirmed:true,selected:['0'],start:7});
  assert.match(await evaluate(client,'document.querySelector("[data-order-selected-total]").textContent'),/100/);
  await evaluate(client,'(()=>{context.online=true;const input=document.querySelectorAll("[data-order-form] [name=accepted]")[1];input.checked=true;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
  assert.equal(await evaluate(client,'document.querySelector("[data-order-form] [name=confirmed]").checked'),false,'changed lines require renewed physical confirmation');
  await evaluate(client,`(()=>{prepare(10,{accepted:[0],reason:'Sumo esgotado',confirmed:false});context.online=true;decide(10);context.online=false;})()`);
  assert.equal(await evaluate(client,'mutations.length'),0);assert.match(await evaluate(client,'messages.at(-1).message'),/presencialmente/);
  await evaluate(client,`(()=>{prepare(10,{accepted:[0],reason:'Sumo esgotado',confirmed:true});context.online=true;holdRead=true;void admin.refresh({force:true});})()`);await waitFor(client,'typeof heldRead==="function"');
  await evaluate(client,`mode='lost-after';decide(10);decide(10);`);
  await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  assert.equal(await evaluate(client,'mutations.length'),1);assert.equal(await evaluate(client,'commits.length'),1);
  assert.equal(await evaluate(client,'rows[0].accepted_total_cents'),10000);
  const stored=await evaluate(client,'JSON.stringify(Object.fromEntries(Object.keys(sessionStorage).map(key=>[key,sessionStorage.getItem(key)])))');
  for(const value of ['Ana Cliente','Sumo esgotado','accepted','confirmed','4567'])assert.ok(!stored.includes(value),'no PII or decision body in storage: '+value);
  await evaluate(client,'heldRead();');await sleep(40);
  assert.equal(await evaluate(client,'document.querySelector("[data-restaurant-order]").dataset.orderState'),'partially_accepted','old pending snapshot cannot undo a decision');
  await evaluate(client,'document.querySelector("[data-order-admin-action=recover]").click()');await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")');
  assert.equal(await evaluate(client,'Object.keys(sessionStorage).filter(key=>key.includes("order-decision")).length'),0);
  assert.equal(await evaluate(client,'notices.length'),1);
  await evaluate(client,`prepare(11);mode='lost-before';decide(11);`);await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  await evaluate(client,'document.querySelector("[data-order-admin-action=recover]").click()');await waitFor(client,'!!document.querySelector("[data-order-admin-action=retry]:not(:disabled)")');
  await evaluate(client,'document.querySelector("[data-order-admin-action=retry]").click()');await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")');
  assert.deepEqual(await evaluate(client,'mutations.slice(-2).map(value=>value.decision)'),await evaluate(client,'[mutations.at(-1).decision,mutations.at(-1).decision]'),'retry is exactly the original key and payload');
  assert.equal(await evaluate(client,'commits.length'),2);
  await evaluate(client,'(async()=>{rows.push(makeOrder(14));await admin.refresh({interactive:true});prepare(14);mode="reconfirm";decide(14);})()');
  await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  assert.match(await evaluate(client,'messages.at(-1).message'),/cliente.*actualizar a ementa.*confirmar um novo pedido/);
  assert.equal(await evaluate(client,'rows.find(row=>row.id===uid(14)).status'),'pending');
  await evaluate(client,'document.querySelector("[data-order-admin-action=recover]").click()');await waitFor(client,'!!document.querySelector("[data-order-admin-action=new-decision]:not(:disabled)")');
  await evaluate(client,'document.querySelector("[data-order-admin-action=new-decision]").click()');await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")');
  await evaluate(client,`prepare(14,{reason:'Ementa mudou; cliente vai confirmar novo pedido',confirmed:false});decide(14,'reject');`);
  await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")&&rows.find(row=>row.id===uid(14)).status==="rejected"');
  assert.equal(await evaluate(client,'rows.find(row=>row.id===uid(14)).accepted_total_cents'),0);
  assert.equal(await evaluate(client,'rows.find(row=>row.id===uid(14)).items.every(item=>item.service_status===null)'),true);
  await evaluate(client,'(async()=>{rows.push(makeOrder(12));await admin.refresh({interactive:true});prepare(12);mode="lost-before";decide(12);})()');
  await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  await evaluate(client,'oldDecision=structuredClone(mutations.at(-1).decision);aborter.abort();mount();void admin.refresh({interactive:true});');
  await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  await evaluate(client,'document.querySelector("[data-order-admin-action=recover]").click()');await waitFor(client,'!!document.querySelector("[data-order-admin-action=new-decision]:not(:disabled)")');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-order-admin-action=retry]")'),false,'reload must not reconstruct a body for the old key');
  await evaluate(client,'document.querySelector("[data-order-admin-action=new-decision]").click()');await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")');
  assert.equal(await evaluate(client,'document.querySelector("[data-order-form] [name=confirmed]").checked'),false);
  await evaluate(client,`prepare(12,{accepted:[],reason:'Cliente alterou o pedido',confirmed:false});mode='other-won';decide(12,'reject');`);
  await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  assert.equal(await evaluate(client,'mutations.at(-1).decision.key===oldDecision.key'),false);
  await evaluate(client,'document.querySelector("[data-order-admin-action=recover]").click()');await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")');
  assert.equal(await evaluate(client,'commits.length'),4,'only one decision wins the same order revision');
  assert.match(await evaluate(client,'messages.at(-1).message'),/Outro colaborador/);
  await evaluate(client,'(async()=>{rows.push(makeOrder(13));await admin.refresh({interactive:true});prepare(13);mode="hold";decide(13);})()');await waitFor(client,'typeof heldMutation==="function"');
  const previousNotices=await evaluate(client,'notices.length');
  await evaluate(client,'(async()=>{context.branchId=uid(4);admin.render();await admin.refresh({interactive:true});heldMutation();})()');await sleep(50);
  assert.equal(await evaluate(client,'notices.length'),previousNotices,'late mutation does not refresh another branch');
  assert.doesNotMatch(await evaluate(client,'document.querySelector("#fixture").innerText'),/Ana Cliente|SESS1234|Sumo esgotado/);
  await evaluate(client,'(async()=>{context.branchId=uid(3);admin.render();await admin.refresh({interactive:true});})()');
  await waitFor(client,'!!document.querySelector("[data-order-admin-action=recover]:not(:disabled)")');
  await evaluate(client,'document.querySelector("[data-order-admin-action=recover]").click()');await waitFor(client,'!document.querySelector("[data-order-admin-action=recover]")');
  assert.equal(await evaluate(client,'commits.length'),5);
  await evaluate(client,`(()=>{window.beepCount=0;window.AudioContext=class{
   state='running';currentTime=0;destination={};async resume(){}async close(){this.state='closed';}
   createOscillator(){return {frequency:{value:0},connect(){},disconnect(){},start(){beepCount++;},stop(){this.onended?.();}};}
   createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
  };document.querySelector('[data-guest-action=sound]').click();})()`);await waitFor(client,'beepCount===1');
  await evaluate(client,'(async()=>{rows.find(row=>row.id===uid(11)).items.forEach(item=>item.service_status="ready");await admin.refresh({force:true});})()');
  assert.equal(await evaluate(client,'beepCount'),2,'several ready lines in one poll produce one sound');
  await evaluate(client,'(async()=>{await admin.refresh({force:true});context.branchId=uid(4);admin.render();await admin.refresh({interactive:true});context.branchId=uid(3);admin.render();await admin.refresh({interactive:true});})()');
  assert.equal(await evaluate(client,'beepCount'),2,'repeated reads and the first ready snapshot of a branch stay silent');
  await evaluate(client,'(async()=>{document.querySelector("[data-guest-action=sound]").click();rows.find(row=>row.id===uid(10)).items[0].service_status="ready";await admin.refresh({force:true});})()');
  assert.equal(await evaluate(client,'beepCount'),2,'sound remains opt-in');
  await evaluate(client,'aborter.abort()');
 }finally{if(client)try{await evaluate(client,'heldRead?.();heldMutation?.();aborter?.abort();');}catch{}client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
