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
async function waitFor(client,expression){for(let i=0;i<70;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Payment state missing: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-3500)'));}
async function browser(run){
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-checkout-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{const html=await(await fetch('/index.html')).text(),parsed=new DOMParser().parseFromString(html,'text/html');await Promise.all([...parsed.querySelectorAll('link[rel=stylesheet]')].map(link=>new Promise((resolve,reject)=>{const node=document.createElement('link');node.rel='stylesheet';node.href=link.getAttribute('href');node.onload=resolve;node.onerror=reject;document.head.append(node);})))} )()`);
  await run(client);
 }finally{client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
}

test('Restaurant payment verifies a fresh quote, survives response loss/reload and never repeats a charge automatically',{skip:!chrome,timeout:70000},()=>browser(async client=>{
 await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate(client,`(async()=>{
  const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111',now='2026-12-07T16:00:00.000Z';
  window.S={id,now,app:document.querySelector('#app'),quotes:[],pays:[],lookups:[],receipts:new Map(),commits:0,confirmed:0,printed:0,confirmations:[],quoteTotal:11000};
  S.context={userId:id(1),businessId:id(2),branchId:id(3),role:'cashier',enabled:true,blocked:false,busy:false,online:true,sessionId:id(4),openingRequired:true,tabs:[]};
  S.open=n=>{S.context.tabs=[{id:id(n),table_id:id(6),label:'Mesa <1>',state:'open',opened_at:now,total_cents:10000,items:[{id:id(8),product_name:'Prato antigo',quantity:1,unit:'un',counter_status:'delivered',added_at:now}]}];};S.open(5);
  const {renderRestaurantTabs}=await import('/src/restaurant-tabs-ui.js');
  const {createRestaurantCheckout,restaurantCheckoutStorageKey}=await import('/src/restaurant-checkout.js');S.storageKey=()=>restaurantCheckoutStorageKey(S.context);
  S.draw=()=>{S.checkout?.capture();S.app.innerHTML=renderRestaurantTabs({snapshot:{tables:[{id:id(6),name:'Mesa <1>',occupied:S.context.tabs[0]?.state==='open'}],tabs:S.context.tabs},products:[],role:'cashier',session:{id:id(4)},openingRequired:true,view:'restaurant',tableMap:true,selection:'tab:'+S.context.tabs[0]?.id})+'<p data-message></p>';S.checkout?.render();};
  window.mock={
   async restaurantCheckoutQuote(business,branch,tab){S.quotes.push({business,branch,tab});if(S.holdQuote){S.holdQuote=false;await new Promise(resolve=>S.releaseQuote=resolve);}return {tab_id:tab,state:'open',total_cents:S.quoteTotal,fingerprint:'f'.repeat(64),items:[{product_id:id(7),snapshot_name:'Prato confirmado <script>',quantity:'1.000',unit_price_cents:S.quoteTotal,line_total_cents:S.quoteTotal}],blockers:S.blockers||[],can_pay:!S.blockers?.length,quoted_at:now};},
   async restaurantCheckoutPay(business,branch,tab,payload){S.pays.push({business,branch,tab,payload:structuredClone(payload)});if(S.holdPay){S.holdPay=false;await new Promise(resolve=>S.releasePay=resolve);}if(S.failBefore){S.failBefore=false;throw Error('lost response');}const existing=S.receipts.get(payload.operation_id);if(existing)return {...existing,duplicate:true};const result={operation_id:payload.operation_id,tab_id:tab,sale_id:id(30+S.commits),total_cents:payload.expected_total_cents,change_cents:payload.method==='cash'?payload.cash_received_cents-payload.expected_total_cents:0,paid_at:now,method:payload.method,duplicate:false};S.commits++;Object.assign(S.context.tabs.find(value=>value.id===tab),{state:'paid',closed_at:now,sale_id:result.sale_id});S.receipts.set(payload.operation_id,result);if(S.failAfter){S.failAfter=false;throw Error('lost response');}return result;},
   async restaurantCheckoutLookup(business,branch,tab,key){S.lookups.push({business,branch,tab,key});const result=S.receipts.get(key);return {tab_id:tab,state:result?'paid':S.context.tabs.find(value=>value.id===tab)?.state||'open',operation_id:key,status:S.lookupStatus||(result?'paid':'not_found'),found:!!result,result:result?{...result,duplicate:true}:null};}
  };
  S.mount=()=>{S.abort=new AbortController();S.checkout=createRestaurantCheckout({root:S.app,client:mock,getContext:()=>S.context,signal:S.abort.signal,timeoutMs:S.timeoutMs||15000,
   onBusy:busy=>S.context.busy=busy,showMessage:message=>{S.message=message;const node=S.app.querySelector('[data-message]');if(node)node.textContent=message;},
   confirm:async message=>{S.confirmations.push(message);if(S.holdConfirm){S.holdConfirm=false;return new Promise(resolve=>S.releaseConfirm=resolve);}return true;},
   onConfirmed:async(result,payload,isCurrent,{signal})=>{if(S.holdRefresh){S.holdRefresh=false;S.refreshSignal=signal;await new Promise(resolve=>S.releaseRefresh=resolve);}if(isCurrent()){S.confirmed++;S.draw();}},onReceipt:async(result,context,isCurrent,{signal})=>{S.printed++;if(S.holdReceipt){S.holdReceipt=false;S.receiptSignal=signal;await new Promise(resolve=>S.releaseReceipt=resolve);}if(!isCurrent())return;if(S.receiptFails)throw Error('printer unavailable');S.visibleReceipt=result.sale_id;}});S.draw();};
  S.reload=()=>{S.abort.abort();S.checkout=null;S.context.busy=false;S.mount();};
  S.form=()=>S.app.querySelector('[data-shop-form=restaurant_tab_pay]');
  S.cash=value=>{const form=S.form();form.closest('details').open=true;if(!form.closest('dialog').open)form.closest('dialog').showModal();form.elements.method.value='cash';form.elements.cash_received.value=value;form.elements.method.dispatchEvent(new Event('input',{bubbles:true}));return form;};
  S.mount();
 })()`);
 await evaluate(client,`(()=>{const form=S.form();form.elements.method.value='mpesa';form.elements.cash_received.required=false;form.elements.reference.value='PRIVATE DIGITAL';form.requestSubmit();})()`);
 assert.equal(await evaluate(client,'S.quotes.length'),0);assert.equal(await evaluate(client,'S.pays.length'),0);assert.match(await evaluate(client,'S.message'),/recebimento digital/);
 await evaluate(client,'S.cash("20").requestSubmit()');assert.equal(await evaluate(client,'S.quotes.length'),0);
 await evaluate(client,'S.failAfter=true;S.holdConfirm=true;S.cash("200").requestSubmit();S.form().requestSubmit();');
 await waitFor(client,'typeof S.releaseConfirm==="function"');assert.equal(await evaluate(client,'S.quotes.length'),1);
 assert.match(await evaluate(client,'S.confirmations[0]'),/Prato confirmado <script>/);assert.match(await evaluate(client,'S.confirmations[0]'),/110,00/);
 await evaluate(client,'S.releaseConfirm(true)');await waitFor(client,'!S.context.busy&&!!document.querySelector("[data-restaurant-payment-action=lookup]")');
 assert.equal(await evaluate(client,'S.commits'),1);assert.equal(await evaluate(client,'S.pays[0].payload.expected_total_cents'),11000);
 const saved=await evaluate(client,'JSON.parse(sessionStorage.getItem(S.storageKey()))');assert.deepEqual(Object.keys(saved[0]).sort(),['createdAt','key','tabId']);
 assert.equal(await evaluate(client,'S.form().querySelector("button[type=submit]").disabled'),true);
 await evaluate(client,'S.reload()');assert.equal(await evaluate(client,'S.form()===null'),true,'closed tab can still recover its payment');
 assert.equal(await evaluate(client,'S.pays.length'),1);await evaluate(client,'document.querySelector("[data-restaurant-payment-action=lookup]").click()');
 await waitFor(client,'!!document.querySelector("[data-restaurant-payment-action=receipt]")&&!S.context.busy');
 assert.equal(await evaluate(client,'S.pays.length'),1);assert.equal(await evaluate(client,'S.printed'),0,'readback does not print automatically');
 await evaluate(client,'S.receiptFails=true;document.querySelector("[data-restaurant-payment-action=receipt]").click()');await waitFor(client,'!S.context.busy&&S.printed===1');
 assert.equal(await evaluate(client,'JSON.parse(sessionStorage.getItem(S.storageKey())).length'),1,'receipt failure retains recovery reference');
 await evaluate(client,'S.receiptFails=false;document.querySelector("[data-restaurant-payment-action=receipt]").click()');await waitFor(client,'!S.context.busy&&S.printed===2');
 assert.equal(await evaluate(client,'S.pays.length'),1);await evaluate(client,'document.querySelector("[data-restaurant-payment-action=done]").click()');
 assert.equal(await evaluate(client,'sessionStorage.getItem(S.storageKey())'),null);

 await evaluate(client,'S.open(50);S.draw();S.failBefore=true;S.cash("200").requestSubmit()');await waitFor(client,'!S.context.busy&&!!document.querySelector("[data-restaurant-payment-action=lookup]")');
 await evaluate(client,'document.querySelector("[data-restaurant-payment-action=lookup]").click()');await waitFor(client,'!S.context.busy&&!!document.querySelector("[data-restaurant-payment-action=retry]")');
 await evaluate(client,'S.form().elements.cash_received.value="999";document.querySelector("[data-restaurant-payment-action=retry]").click()');await waitFor(client,'!S.context.busy&&S.commits===2');
 assert.deepEqual(await evaluate(client,'S.pays[1].payload'),await evaluate(client,'S.pays[2].payload'),'explicit retry uses immutable original fields and key');
 await evaluate(client,'document.querySelector("[data-restaurant-payment-action=done]").click();S.open(51);S.draw();S.failBefore=true;S.cash("200").requestSubmit()');
 await waitFor(client,'!S.context.busy&&!!document.querySelector("[data-restaurant-payment-action=lookup]")');
 const reloadKey=await evaluate(client,'S.pays.at(-1).payload.operation_id');
 await evaluate(client,'S.reload();document.querySelector("[data-restaurant-payment-action=lookup]").click()');await waitFor(client,'!S.context.busy&&!S.form().querySelector("button[type=submit]").disabled');
 assert.equal(await evaluate(client,'!!document.querySelector("[data-restaurant-payment-action=retry]")'),false,'reload does not invent a lost payload');
 await evaluate(client,'S.cash("200").requestSubmit()');await waitFor(client,'!S.context.busy&&S.commits===3');assert.equal(await evaluate(client,'S.pays.at(-1).payload.operation_id'),reloadKey);
 await evaluate(client,'document.querySelector("[data-restaurant-payment-action=done]").click();S.open(52);S.draw();');
 for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'fits '+width+' px');}
 await evaluate(client,'(()=>{const form=S.cash("250");form.elements.reference.value="Rascunho privado";form.elements.cash_received.focus();form.elements.cash_received.setSelectionRange(1,1);S.draw();})()');
 assert.equal(await evaluate(client,'S.form().elements.cash_received.value==="250"&&document.activeElement===S.form().elements.cash_received&&S.form().elements.cash_received.selectionStart===1'),true);
 await evaluate(client,'S.holdQuote=true;S.form().requestSubmit()');await waitFor(client,'typeof S.releaseQuote==="function"');
 const before=await evaluate(client,'S.pays.length');
 await evaluate(client,'S.context.branchId=S.id(99);S.checkout.render();S.releaseQuote()');await sleep(80);assert.equal(await evaluate(client,'S.pays.length'),before,'late quote cannot charge another branch');
 await evaluate(client,'S.context.branchId=S.id(3);S.draw();S.holdConfirm=true;S.releaseConfirm=null;S.cash("200").requestSubmit()');await waitFor(client,'typeof S.releaseConfirm==="function"');
 await evaluate(client,'S.context.blocked=true;S.checkout.render();S.releaseConfirm(true)');await sleep(80);assert.equal(await evaluate(client,'S.pays.length'),before,'PIN lock cancels a pending confirmation');
 await evaluate(client,'S.context.blocked=false;S.context.online=false;S.draw();S.cash("200").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));');assert.equal(await evaluate(client,'S.pays.length'),before);
 await evaluate(client,'S.context.online=true;window.dispatchEvent(new Event("online"));');await sleep(80);assert.equal(await evaluate(client,'S.pays.length'),before,'reconnection never submits a payment');
 await evaluate(client,'S.blockers=[{code:"restaurant_guest_orders_pending",count:1}];S.cash("200").requestSubmit()');await waitFor(client,'!S.context.busy');assert.equal(await evaluate(client,'S.pays.length'),before);assert.match(await evaluate(client,'S.message'),/digitais por confirmar/);
 await evaluate(client,'S.blockers=[];S.failBefore=true;S.cash("200").requestSubmit()');await waitFor(client,'!S.context.busy&&!!document.querySelector("[data-restaurant-payment-action=lookup]")');
 await evaluate(client,'S.lookupStatus="paid_elsewhere";document.querySelector("[data-restaurant-payment-action=lookup]").click()');await waitFor(client,'!S.context.busy&&document.body.textContent.includes("paga por outra operação")');
 assert.equal(await evaluate(client,'!!document.querySelector("[data-restaurant-payment-action=retry]")'),false);assert.equal(await evaluate(client,'!!document.querySelector("[data-restaurant-payment-action=receipt]")'),false);
 await evaluate(client,'document.querySelector("[data-restaurant-payment-action=done]").click();S.lookupStatus=null;S.open(53);S.timeoutMs=60;S.reload();S.holdRefresh=true;S.holdReceipt=true;S.visibleReceipt=null;S.cash("200").requestSubmit()');
 await waitFor(client,'!!S.refreshSignal&&!!S.receiptSignal&&!S.context.busy');
 assert.equal(await evaluate(client,'S.refreshSignal.aborted&&S.receiptSignal.aborted'),true,'hung post-payment reads are aborted');
 assert.equal(await evaluate(client,'document.querySelector("[data-restaurant-payment-action=receipt]").disabled'),false,'confirmed receipt remains recoverable after a timeout');
 const count=await evaluate(client,'S.pays.length');
 await evaluate(client,'S.releaseRefresh();S.releaseReceipt()');await sleep(80);
 assert.equal(await evaluate(client,'S.visibleReceipt'),null,'late timed-out callback cannot display stale receipt');
 await evaluate(client,'document.querySelector("[data-restaurant-payment-action=receipt]").click()');await waitFor(client,'!S.context.busy&&!!S.visibleReceipt');
 assert.equal(await evaluate(client,'S.pays.length'),count,'receipt recovery never repeats payment');
 await evaluate(client,'S.abort.abort()');
}));

test('Merchant payment integration confirms the quote, isolates general retail and closes stale receipts during desktop printing',{skip:!chrome,timeout:70000},()=>browser(async client=>{
 await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate(client,`(async()=>{
  const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111',now='2026-12-07T16:00:00.000Z';
  const ids={user:id(1),business:id(2),branch:id(3),session:id(4),tab:id(5),table:id(6),product:id(7),sale:id(9)};
  window.S={ids,now,locked:false,pays:[],quotes:0,lookups:0,legacy:[],receipts:[],records:new Map(),state:'open',type:'restaurant'};
  const branches=[{id:ids.branch,name:'Principal'}];
  S.snapshot=()=>({tables:[{id:ids.table,name:'Mesa 1',occupied:S.state==='open'}],tabs:[{id:ids.tab,table_id:ids.table,label:'Mesa 1',state:S.state,opened_at:now,closed_at:S.state==='paid'?now:null,sale_id:S.state==='paid'?ids.sale:null,total_cents:10000,items:[{id:id(8),product_name:'Prato',quantity:1,unit:'un',counter_status:'delivered',added_at:now}]}]});
  window.mock={isScreenLocked:()=>S.locked,async myAccessStatus(){return {allowed:true,reason:'open'};},async merchantBranches(){return branches;},
   async merchantSnapshot(){return {role:'cashier',products:[],branches,sessions:[{id:ids.session,operatorId:ids.user}],sales:[]};},async restaurantSnapshot(){return S.snapshot();},
   async restaurantGuestQueue(){return {premium_active:true,pending_count:0,sessions:[]};},async restaurantTableQr(){return {premium_active:true,business_name:'Restaurante',branch_name:'Principal',tables:[]};},async signOut(){},
   async restaurantCheckoutQuote(business,branch,tab){S.quotes++;return {tab_id:tab,state:S.state,total_cents:10000,fingerprint:'a'.repeat(64),items:[{product_id:ids.product,snapshot_name:'Prato confirmado',quantity:'1.000',unit_price_cents:10000,line_total_cents:10000}],blockers:[],can_pay:true,quoted_at:now};},
   async restaurantCheckoutPay(business,branch,tab,payload){S.pays.push(structuredClone(payload));if(S.holdPay){S.holdPay=false;await new Promise(resolve=>S.releasePay=resolve);}S.state='paid';const result={operation_id:payload.operation_id,tab_id:tab,sale_id:ids.sale,total_cents:10000,change_cents:payload.method==='cash'?payload.cash_received_cents-10000:0,paid_at:now,method:payload.method,duplicate:false};S.records.set(payload.operation_id,result);return result;},
   async restaurantCheckoutLookup(business,branch,tab,key){S.lookups++;const result=S.records.get(key);return {tab_id:tab,state:S.state,operation_id:key,status:result?'paid':'not_found',found:!!result,result:result?{...result,duplicate:true}:null};},
   async restaurantAction(command,payload){S.legacy.push({command,payload});if(command!=='tab_pay')throw Error('unexpected');S.state='paid';return {sale_id:ids.sale,total_cents:10000,change_cents:payload.method==='cash'?payload.cash_received_cents-10000:0};},
   async saleReceipt(business,branch,sale){S.receipts.push({business,branch,sale});if(S.holdReceipt){S.holdReceipt=false;await new Promise(resolve=>S.releaseReceipt=resolve);}return {sale:{id:sale,created_at:now,subtotal_cents:10000,discount_cents:0,total_cents:10000,method:'mpesa',seller_id:ids.user,status:'completed'},items:[{snapshot_name:'Prato confirmado',qty:1,unit_price_cents:10000,line_total_cents:10000}],payments:[{method:'mpesa',amount_cents:10000}]};}
  };
  const {mountSupabaseMerchantPilot}=await import('/src/supabase-shop-dashboard.js');
  S.mount=async()=>{S.stop=await mountSupabaseMerchantPilot({root:document.querySelector('#app'),client:mock,account:{userId:ids.user,email:'caixa@example.test',ubuntuAdmin:false,grants:[{id:ids.business,name:'Loja teste',role:'cashier',businessType:S.type}]},onLogout(){}});};
  await S.mount();
 })()`);
 await evaluate(client,'document.querySelector("[data-shop-view=restaurant]").click()');await waitFor(client,'!!document.querySelector("[data-restaurant-select]")');
 await evaluate(client,'document.querySelector("[data-restaurant-select]").click()');await waitFor(client,'!!document.querySelector("[data-shop-form=restaurant_tab_pay]")');
 await evaluate(client,'(()=>{const form=document.querySelector("[data-shop-form=restaurant_tab_pay]");form.closest("details").open=true;form.elements.method.value="mpesa";form.elements.method.dispatchEvent(new Event("input",{bubbles:true}));form.elements.reference.value="TEST-TRANSFER";form.elements.confirmed.checked=true;form.requestSubmit();form.requestSubmit();})()');
 await waitFor(client,'!!document.querySelector(".pronto-dialog-confirm[open]")');assert.equal(await evaluate(client,'S.pays.length'),0);assert.equal(await evaluate(client,'S.quotes'),1);
 assert.match(await evaluate(client,'document.querySelector(".pronto-dialog-confirm").textContent'),/Prato confirmado/);
 await evaluate(client,'document.querySelector(".pronto-dialog-confirm .pronto-dialog-button-primary").click()');await waitFor(client,'!!document.querySelector(".pronto-sale-success-dialog[open]")');
 assert.equal(await evaluate(client,'S.pays.length'),1);assert.equal(await evaluate(client,'S.legacy.length'),0);assert.equal(await evaluate(client,'S.receipts.length'),1);
 assert.equal(await evaluate(client,'document.querySelector(".restaurant-table-tile").dataset.state'), 'free');
 assert.match(await evaluate(client,'document.querySelector(".pronto-sale-success-dialog").textContent'),/Pagamento confirmado/);
 await evaluate(client,'S.locked=true');await waitFor(client,'!document.querySelector(".pronto-sale-success-dialog")');
 await evaluate(client,'S.locked=false;document.querySelector("[data-restaurant-refresh]").click()');await waitFor(client,'!!document.querySelector("[data-restaurant-payment-action=lookup]")');
 await evaluate(client,'document.querySelector("[data-restaurant-payment-action=lookup]").click()');await waitFor(client,'!!document.querySelector("[data-restaurant-payment-action=receipt]")&&!document.querySelector("[data-restaurant-payment-action=receipt]").disabled');
 await evaluate(client,'S.holdReceipt=true;document.querySelector("[data-restaurant-payment-action=receipt]").click()');await waitFor(client,'typeof S.releaseReceipt==="function"');
 await evaluate(client,'S.locked=true;S.releaseReceipt()');await sleep(80);assert.equal(await evaluate(client,'!!document.querySelector(".pronto-sale-success-dialog")'),false,'late receipt cannot show across PIN lock');

 await evaluate(client,'(async()=>{S.stop();S.locked=false;S.type="general";S.state="open";await S.mount();})()');
 assert.equal(await evaluate(client,'!!document.querySelector(".shop-selling")'),true);
 assert.equal(await evaluate(client,'!!document.querySelector("[data-shop-view=restaurant],[data-shop-form=restaurant_tab_pay]")'),false);
 await evaluate(client,`(()=>{const b=document.createElement('button');b.dataset.shopView='restaurant';document.querySelector('#app').append(b);b.click();})()`);
 assert.equal(await evaluate(client,'!!document.querySelector(".restaurant-table-tile,.service-workspace")'),false);
 assert.equal(await evaluate(client,'S.legacy.length'),0);
 assert.equal(await evaluate(client,'S.pays.length'),1,'general business does not invoke the restaurant RPC');
 await evaluate(client,'S.stop()');

 await evaluate(client,`(async()=>{const {showSaleCompleteModal}=await import('/src/ui/pronto-sale-success.js');S.receiptCurrent=true;S.printPromise=showSaleCompleteModal({id:S.ids.sale,total:10000,payments:[],reference:'PRIVATE RECEIPT'},
  {context:'table',desktop:true,isCurrent:()=>S.receiptCurrent,onPrint:()=>new Promise((resolve,reject)=>S.failPrint=reject)});document.querySelector('.pronto-sale-success-dialog [data-sale-done=print]').click();})()`);
 await waitFor(client,'typeof S.failPrint==="function"');await evaluate(client,'S.receiptCurrent=false');await waitFor(client,'!document.querySelector(".pronto-sale-success-dialog")');
 await evaluate(client,'S.failPrint(Error("printer unavailable"))');await sleep(80);assert.equal(await evaluate(client,'!!document.querySelector(".pronto-sale-success-dialog")'),false,'late desktop failure does not reopen a scoped receipt');
}));

test('Vender preserves the basket at opening, respects branch policy and gates prescriptions before checkout',
 {skip:!chrome,timeout:45000},()=>browser(async client=>{
 const run=expression=>evaluate(client,expression);
 await client.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await run(`(async()=>{
  const {mountSupabaseMerchantPilot}=await import('/src/supabase-shop-dashboard.js');
  const id=i=>'12345678-1234-4234-8234-'+String(i).padStart(12,'0');
  const userId=id(1),branch={id:id(2),name:'Principal'},root=document.querySelector('#app');
  const grants=['general','pharmacy','restaurant'].map((businessType,i)=>({id:id(3+i),businessType,role:'owner',name:businessType}));
  const state=window.flow={opens:[],keys:[],ready:false,ok:false,optional:false,busy:true,orders:0};
  const api={
   async merchantBranches(b){return [{...branch,service:b===id(5)?'counter':'tables'}];},
   async myTrialStatus(){return null;},async ownerStaffSnapshot(){},async ownerSuspendedCash(){},
   async transferSnapshot(){},async manageBranch(){},
   async merchantSnapshot(b,br,type){
    if(state.unavailable)throw Error('offline');
    const products=[5000,1000,9500].map((priceCents,i)=>({id:id(10+i),priceCents,name:['Cola','Pão','Leite'][i],code:'A'+i,stock:20,unit:'un'}));
    if(type==='pharmacy'){
     Object.assign(products[0],{name:'Demonstração',medicine:{active:'Composto Á',strength:'5 mg',form:'Comprimido',pack:'10 un'},
      lot:{number:'F24',expiry:'2028-11-30'},availableStock:3,requiresPrescription:true});
     products[1].availableStock=0;
    }
    return {branches:[branch],sessions:[],sales:[],products};
   },
   async cashControl(action,payload){
    if(action==='open'){
     state.opens.push(payload);
     if(state.busy)throw Error('occupied');
     state.ready=true;
     return {};
    }
    return {policy:{opening_required:!state.optional,blind_close:false},sessions:state.ready?
     [{id:id(6),operator_id:userId,branch_id:branch.id,status:'open',opening_cash_cents:0}]:[]};
   },
   async pharmacyAction(action,payload){state.keys.push(payload);return {requested:true,sale_key:payload.sale_key,expires_at:new Date(Date.now()+900000).toISOString()};},
   async pharmacySnapshot(){return {requests:[{...state.keys.at(-1),approved:state.ok}]};},
   async restaurantSnapshot(){state.orders++;return {tabs:[],tables:[{id:id(21),name:'Mesa 1'}]};},
   async saveRestaurantService(b,f,service){state.preference=[b,f,service];return service;}
  };
  window.q=s=>root.querySelector(s);window.click=s=>q(s).click();
  window.switchTo=index=>{const select=q('#shop-business-select');select.value=grants[index].id;select.dispatchEvent(new Event('change',{bubbles:true}));};
  state.stop=await mountSupabaseMerchantPilot({root,client:api,account:{userId,grants,email:'checkout@example.test'},onLogout(){}});
 })()`);
 await waitFor(client,'!!q(".shop-selling")');
 assert.equal(await run('q(".sale-pay").disabled&&!q("[data-shop-view=kitchen]")&&!q("[data-shop-view=restaurant]")'),true);
 await run('click(".sale-home");click("[data-shop-view=sell]")');
 assert.equal(await run('!!q(".shop-selling")&&!q("[data-sale-opening]").closest("dialog").open'),true);
 await run('for(const i of [0,0,1,1,1,2])document.querySelectorAll("[data-shop-add]")[i].click();click(".sale-pay")');
 assert.equal(await run('q(".sale-opening").matches(":modal")'),true);
 await run('click("[data-sale-opening] [data-sale-cancel]");click(".sale-pay");q("[data-sale-opening]").requestSubmit()');
 await waitFor(client,'!!q("[data-opening-feedback]:not([hidden])")');
 assert.equal(await run('q("#shop-sale-form").dataset.shopTotalCents'),'22500');
 await run('flow.busy=false;q("[data-sale-opening]").requestSubmit();q("[data-sale-opening]").requestSubmit()');
 await waitFor(client,'!!q(".sale-payment:modal")');
 assert.equal(await run('flow.opens.length'),2,'only one retry after a terminal was unavailable');
 assert.equal(await run('flow.opens[1].device_id'),'CAIXA-01');
 await run('const cash=q("#shop-sale-form [name=cash_received]");cash.value="250";cash.dispatchEvent(new Event("input",{bubbles:true}))');
 assert.match(await run('q("[data-shop-change-amount]").textContent'),/25,00/);
 await run('click("[data-sale-back]")');
 assert.match(await run('q(".sale-pay").textContent'),/225/);
 assert.equal(await run('flow.orders'),0);
 await run('flow.ready=false;flow.optional=true;switchTo(1)');
 await waitFor(client,'!!q(".pharmacy-workspace.shop-selling")');
 assert.equal(await run('q(".sale-pay").disabled&&!!q("[data-shop-add]:disabled")'),true);
 await run('const search=q("#shop-search");search.value="composto a";search.dispatchEvent(new Event("input",{bubbles:true}))');
 assert.equal(await run('document.querySelectorAll("[data-shop-add]").length'),1);
 assert.match(await run('q(".sale-lot").textContent'),/F24/);
 await run('click("[data-shop-add]");click(".sale-pay")');
 await waitFor(client,'q(".sale-pay").textContent.includes("Verificar")');
 assert.equal(await run('!!q("dialog[open]")'),false);
 await run('click("[data-shop-add]");click(".sale-pay")');
 await waitFor(client,'flow.keys.length===2');
 assert.equal(await run('flow.keys[0].sale_key!==flow.keys[1].sale_key&&flow.keys[1].quantity===2'),true);
 await run('flow.ok=true;click(".sale-pay")');
 await waitFor(client,'!!q(".sale-payment:modal")');
 assert.equal(await run('flow.keys[1].sale_key===flow.keys[2].sale_key&&!q("[data-shop-credit]")&&flow.opens.length===2'),true);
 await run('click("[data-sale-back]");switchTo(2)');
 await waitFor(client,'!!q(".service-workspace [data-serve=counter][aria-pressed=true]")');
 assert.equal(await run('!!q("[data-shop-form=restaurant_tab_open] [name=customer_label]")&&!q("[name=table_id]")'),true);
 await run('click("[data-serve=tables]");click("[data-serve-default]")');
 await waitFor(client,'!!flow.preference&&!q("[data-serve-default]")');
 assert.equal(await run('flow.preference[2]'), 'tables');
 await run('flow.unavailable=true;switchTo(0)');
 await waitFor(client,'!!q("[data-reload-shop]")');
 assert.equal(await run('!!q(".service-workspace,.restaurant-table-tile,.sale-pay")'),false);
 await run('flow.unavailable=false;click("[data-reload-shop]")');
 await waitFor(client,'!!q(".shop-selling")');
 assert.equal(await run('!!q(".pharmacy-workspace,[data-shop-view=restaurant]")'),false);
 await run('flow.stop()');
}));
