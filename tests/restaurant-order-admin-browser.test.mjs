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
