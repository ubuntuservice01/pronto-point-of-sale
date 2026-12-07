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
async function waitFor(client,expression){for(let i=0;i<70;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('ETA state missing: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-2600)'));}

test('guest ETA polls own forecasts, preserves typing, discards old carts and stops at offline, hidden and revoked sessions',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-guest-eta-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{
   await Promise.all(['restaurant-menu-public','restaurant-guest','restaurant-order'].map(name=>new Promise((resolve,reject)=>{const node=document.createElement('link');node.rel='stylesheet';node.href='/src/'+name+'.css';node.onload=resolve;node.onerror=reject;document.head.append(node);})));document.body.className='guest-page';document.body.innerHTML='<main><div id="eta-menu"></div><section id="guest-order"></section></main>';
   const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
   const ids={slug:id(1),session:id(2),product:id(3),order:id(4),key:id(5),other:id(6)};
   window.S={ids,lower:28,upper:36,reason:null,fail:false,holdNext:false,held:[],calls:[],reads:0,status:'queued',submits:0};
   const item={product_id:ids.product,name:'Pizza <img src=x onerror="window.etaXss=true">',category:'Pratos',description:'',unit:'un',allow_fractional:false,price_cents:10000,available:true,minutes:20,sector:'kitchen',extras:[]};
   const catalogue={revision:1,title:'Ementa',color:'#183b32',ordering_enabled:true,identity:null,items:[item]};
   const receipt=()=>({id:ids.order,key:ids.key,status:'accepted',revision:2,actionable:false,created_at:'2026-12-07T12:00:00Z',decided_at:'2026-12-07T12:01:00Z',reason:null,total_cents:10000,accepted_total_cents:10000,items:[{name:item.name,quantity:1,unit:'un',line_total_cents:10000,note:'Sem sal <script>NOT EXECUTED</script>',extras:[],line_index:0,decision_status:'accepted',service_status:S.status,preparing_at:S.status==='preparing'?'2026-12-07T12:02:00Z':null,ready_at:S.status==='ready'?'2026-12-07T12:03:00Z':null,delivered_at:null,cancelled_at:null}]});
   const eta=(quantity=1)=>S.reason?{available:false,reason:S.reason,lower_minutes:null,upper_minutes:null,ready_at:null,updated_at:new Date().toISOString(),source:null}:{available:true,reason:null,lower_minutes:S.lower+(quantity-1)*10,upper_minutes:S.upper+(quantity-1)*10,ready_at:new Date(Date.now()+S.upper*60000).toISOString(),updated_at:new Date().toISOString(),source:'base'};
   window.mock={async orderCatalog(){return structuredClone(catalogue);},async orders(){S.reads++;return {orders:[receipt()]};},async orderIdentify(){},async orderSubmit(){S.submits++;return receipt();},
    async orderEta(slug,payload,options){S.calls.push(structuredClone(payload));if(S.fail)throw Error('PRIVATE BACKEND DETAIL');const value={version:1,generated_at:new Date().toISOString(),cart:payload.items.length?{...eta(Number(payload.items[0].quantity)),items:payload.items.map((item,line_index)=>({line_index,...eta(Number(item.quantity))}))}:null,orders:[{order_id:ids.order,...eta(),items:[{line_index:0,...eta()}]},{order_id:ids.other,...eta(),items:[{line_index:0,...eta()}],customer_name:'ANOTHER CUSTOMER'}],queue:[{phone:'PRIVATE PHONE'}]};if(S.holdNext){S.holdNext=false;return new Promise(resolve=>S.held.push(()=>resolve(value)));}return value;}
   };
   const {mountRestaurantOrder}=await import('/src/restaurant-order.js');window.controller=mountRestaurantOrder({root:document.querySelector('#guest-order'),menuRoot:document.querySelector('#eta-menu'),slug:ids.slug,client:mock,pollInterval:250});
   window.access={table:{menu:catalogue},session:{id:ids.session,status:'authorized',credential_rotated:true,digital_enabled:true},loading:false,busy:false,healthy:true};controller.updateSession(access);
  })()`);
  await waitFor(client,'document.querySelector("[data-order-eta=order]")?.dataset.etaState==="available"');
  assert.match(await evaluate(client,'document.querySelector("[data-order-eta=order]").textContent'),/28–36 min/);
  assert.doesNotMatch(await evaluate(client,'document.body.innerText'),/ANOTHER CUSTOMER|PRIVATE PHONE/);assert.equal(await evaluate(client,'!!window.etaXss'),false);
  await evaluate(client,'document.querySelector("[data-order-item]").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))');
  await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="available"');
  assert.match(await evaluate(client,'document.querySelector("[data-order-eta=cart]").textContent'),/28–36 min/);
  assert.equal(await evaluate(client,'Object.keys(S.calls.at(-1).items[0]).sort().join(",")'),'product_id,quantity');
  await evaluate(client,`(()=>{const field=document.querySelector('[data-order-identity] [name=name]');field.value='Nome em escrita';field.focus();field.setSelectionRange(5,8);S.focused=field;S.lower=35;S.upper=43;S.status='preparing';})()`);
  await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.textContent.includes("35–43")&&!!document.querySelector("[data-order-service=preparing]")');
  assert.equal(await evaluate(client,'S.focused.isConnected&&document.activeElement===S.focused&&S.focused.value==="Nome em escrita"&&S.focused.selectionStart===5&&S.focused.selectionEnd===8'),true,'polling must preserve the current field, typed text and caret');
  for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'estimates fit the '+width+'px menu');}
  await evaluate(client,'S.holdNext=true;void controller.refreshEstimates()');await waitFor(client,'S.held.length===1');
  await evaluate(client,`(()=>{S.lower=50;S.upper=60;const input=document.querySelector('[data-order-edit=quantity]');input.value='2';input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.textContent.includes("60–70")');
  await evaluate(client,'S.held.shift()()');await sleep(100);
  assert.match(await evaluate(client,'document.querySelector("[data-order-eta=cart]").textContent'),/60–70/,'an old request cannot restore a forecast for quantity one');
  await evaluate(client,'window.savedTimeout=window.setTimeout;window.setTimeout=(fn,delay,...args)=>savedTimeout(fn,delay===15000?80:delay,...args);S.holdNext=true;void controller.refreshEstimates()');
  await waitFor(client,'S.held.length===1&&document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="stale"');
  await evaluate(client,'window.setTimeout=savedTimeout;S.held.shift()()');await sleep(50);
  assert.equal(await evaluate(client,'document.querySelector("[data-order-eta=cart]").dataset.etaState'),'stale','an expired request cannot make a forecast fresh when its response arrives late');
  await evaluate(client,'void controller.refreshEstimates()');await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="available"');
  await evaluate(client,'controller.updateSession({...access,session:{...access.session,digital_enabled:false}})');
  await waitFor(client,'S.calls.at(-1).items.length===0&&document.querySelector("[data-order-eta=order]")?.dataset.etaState==="available"');
  assert.equal(await evaluate(client,'document.querySelector("[data-order-eta=cart]").dataset.etaState'),'stale','licence expiry retains own accepted forecasts but stops simulating new carts');
  assert.equal(await evaluate(client,'document.querySelector("[data-order-action=submit]").disabled'),true);
  await evaluate(client,'controller.updateSession(access)');await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="available"');
  await evaluate(client,'Object.defineProperty(navigator,"onLine",{get:()=>false,configurable:true});window.dispatchEvent(new Event("offline"))');
  const offlineCalls=await evaluate(client,'S.calls.length');await sleep(600);assert.equal(await evaluate(client,'S.calls.length'),offlineCalls);
  assert.equal(await evaluate(client,'document.querySelector("[data-order-eta=cart]").dataset.etaState'),'stale');assert.doesNotMatch(await evaluate(client,'document.querySelector("[data-order-eta=cart]").textContent'),/60–70/);
  await evaluate(client,'S.reason="zero_capacity";Object.defineProperty(navigator,"onLine",{get:()=>true,configurable:true});window.dispatchEvent(new Event("online"))');
  await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="unavailable"');assert.match(await evaluate(client,'document.querySelector("[data-order-eta=cart]").textContent'),/indisponível/);
  assert.equal(await evaluate(client,'S.submits'),0,'ETA reconnect must never submit the cart');
  await evaluate(client,'S.reason=null;S.lower=0;S.upper=1;void controller.refreshEstimates()');await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="available"');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-order-service=preparing]")&&!document.querySelector("[data-order-service=ready]")'),true,'an elapsed or zero estimate never marks an item ready');
  await evaluate(client,'S.fail=true');await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="stale"');assert.doesNotMatch(await evaluate(client,'document.body.innerText'),/PRIVATE BACKEND DETAIL/);
  await evaluate(client,'S.fail=false;Object.defineProperty(document,"hidden",{get:()=>true,configurable:true});document.dispatchEvent(new Event("visibilitychange"))');
  const hiddenCalls=await evaluate(client,'S.calls.length');await sleep(600);assert.equal(await evaluate(client,'S.calls.length'),hiddenCalls);
  await evaluate(client,'Object.defineProperty(document,"hidden",{get:()=>false,configurable:true});document.dispatchEvent(new Event("visibilitychange"))');await waitFor(client,'document.querySelector("[data-order-eta=cart]")?.dataset.etaState==="available"');
  await evaluate(client,'S.holdNext=true;void controller.refreshEstimates()');await waitFor(client,'S.held.length===1');
  await evaluate(client,'controller.updateSession({...access,session:{...access.session,status:"revoked",digital_enabled:false}});S.held.shift()()');await sleep(600);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-order-eta],[data-cart-line],[data-order-identity],.restaurant-order-record").length'),0,'revocation clears all private estimates and late responses cannot restore them');
  const stoppedCalls=await evaluate(client,'S.calls.length');await sleep(600);assert.equal(await evaluate(client,'S.calls.length'),stoppedCalls);
  assert.doesNotMatch(await evaluate(client,'JSON.stringify({...sessionStorage,...localStorage})'),/Nome em escrita|PRIVATE PHONE|NOT EXECUTED/);
  await evaluate(client,'controller.stop()');
 }finally{try{if(client)await evaluate(client,'controller?.stop();for(const release of S?.held||[])release()');}catch{}client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
