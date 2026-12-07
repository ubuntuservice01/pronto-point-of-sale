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
async function evaluate(client,expression){const value=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw Error(JSON.stringify(value.exceptionDetails));return value.result.value;}
async function waitFor(client,expression){for(let i=0;i<80;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(75);}throw Error('Missing closure state: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-3000)'));}
async function waitNode(predicate){for(let i=0;i<100;i++){if(predicate())return;await sleep(25);}throw Error('Expected a held guest request');}

test('the QR page confirms only its paid visit, clears private state and requires fresh access for a new occupation',{skip:!chrome,timeout:60000},async()=>{
 const slug='11111111-1111-4111-8111-111111111111',product='33333333-3333-4333-8333-333333333333',initialSecret='ab'.repeat(32);
 const preview=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-payment-guest-'));
 const sessions=[{id:'22222222-2222-4222-8222-222222222221',secret:initialSecret,status:'authorized',rotated:true,closure:null}],requests=[];
 let holdHistory=false,releaseHistory=null,holdStatus=false,releaseStatus=null,loseStatus=false;
 const shape=entry=>({id:entry.id,reference:'VISIT00'+(sessions.indexOf(entry)+1),status:entry.status,expires_at:'2099-12-07T18:05:00Z',credential_rotated:entry.rotated,digital_enabled:entry.status==='authorized'&&entry.rotated,can_claim:entry.status==='authorized'&&!entry.rotated,...(entry.closure?{closure:entry.closure}:{})});
 const menu=()=>({revision:1,title:'Ementa',color:'#183b32',video:'',ordering_enabled:true,identity:null,items:[{product_id:product,name:'Prato da ementa',category:'Refeições',description:'Arroz',unit:'un',allow_fractional:false,price_cents:10000,available:true,minutes:15,sector:'kitchen',extras:[]}]});
 const order={id:'44444444-4444-4444-8444-444444444444',key:'55555555-5555-4555-8555-555555555555',status:'accepted',revision:2,actionable:false,created_at:'2026-12-07T12:00:00Z',decided_at:'2026-12-07T12:01:00Z',reason:null,total_cents:10000,accepted_total_cents:10000,items:[{name:'CONSUMO PRIVADO DA VISITA',quantity:1,unit:'un',line_total_cents:10000,note:'OBSERVAÇÃO PRIVADA',extras:[],line_index:0,decision_status:'accepted',service_status:'delivered',preparing_at:'2026-12-07T12:02:00Z',ready_at:'2026-12-07T12:03:00Z',delivered_at:'2026-12-07T12:04:00Z',cancelled_at:null}]};
 const server=createServer(async(request,response)=>{
  if(!request.url.startsWith('/__closure_test/')){preview.emit('request',request,response);return;}
  let raw='';for await(const chunk of request)raw+=chunk;const data=JSON.parse(raw),name=request.url.split('/').at(-1);requests.push({name,data,url:request.url});
  const send=(value,status=200)=>{response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(value));};
  if(name==='pronto_public_restaurant_table'){send({table_name:'Mesa 3',business_name:'Restaurante de teste',available:true,menu:menu()});return;}
  let entry=sessions.find(row=>row.secret===data.p_secret);
  if(name==='pronto_restaurant_guest'){
   if(data.p_action==='request'&&!entry){entry={id:'22222222-2222-4222-8222-'+String(sessions.length+1).padStart(12,'0'),secret:data.p_secret,status:'pending',rotated:false,closure:null};sessions.push(entry);}
   if(!entry){send(null);return;}
   if(data.p_action==='claim'){entry.secret=data.p_new_secret;entry.rotated=true;}
   const result=shape(entry);
   if(data.p_action==='status'&&loseStatus){loseStatus=false;send({message:'lost status response'},503);return;}
   if(data.p_action==='status'&&holdStatus){holdStatus=false;await new Promise(resolve=>releaseStatus=resolve);}
   send(result);return;
  }
  if(!entry||entry.status!=='authorized'||!entry.rotated){send({message:'restaurant_guest_denied'},403);return;}
  if(name==='pronto_restaurant_guest_catalog'){send(menu());return;}
  if(name==='pronto_restaurant_guest_orders'){
   const result={orders:entry===sessions[0]?[structuredClone(order)]:[]};
   if(holdHistory){holdHistory=false;await new Promise(resolve=>releaseHistory=resolve);}send(result);return;
  }
  if(name==='pronto_restaurant_guest_service'&&data.p_action==='snapshot'){
   send({version:1,generated_at:new Date().toISOString(),session_id:entry.id,requests:[],bill:{requested:false,requested_at:null,can_request:true},allowed_kinds:['waiter','cutlery','napkins','assistance','bill'],has_more:false});return;
  }
  if(name==='pronto_restaurant_guest_eta'){send({version:1,generated_at:new Date().toISOString(),cart:null,orders:[]});return;}
  send({message:'unexpected mutation'},400);
 });
 let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/mesa/index.html?mesa='+slug;
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,'about:blank'],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');await client.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await client.send('Page.addScriptToEvaluateOnNewDocument',{source:`const storeKey='pronto.restaurant.guest.v1:${slug}';if(!sessionStorage.getItem(storeKey))sessionStorage.setItem(storeKey,JSON.stringify({version:1,secret:'${initialSecret}'}));window.closureErrors=[];window.addEventListener('error',event=>closureErrors.push(event.message));window.addEventListener('unhandledrejection',event=>closureErrors.push(String(event.reason)));const realFetch=window.fetch.bind(window);window.fetch=(url,options)=>realFetch(String(url).replace('https://xgtpvszwzvkwysrswkek.supabase.co/rest/v1/rpc/','/__closure_test/'),options);`});
  await client.send('Page.navigate',{url});
  await waitFor(client,'document.querySelector("#guest-order").innerText.includes("CONSUMO PRIVADO")&&!document.querySelector("#guest-service").hidden');
  assert.equal(requests.filter(row=>row.data.p_action==='request').length,0,'loading an approved session only reads');
  await evaluate(client,`Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true});window.dispatchEvent(new Event('offline'));document.querySelector('[data-guest-action=refresh]').click()`);
  await waitFor(client,'!!document.querySelector("#guest-access .guest-feedback")');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-closure=paid]")'),false,'offline is never treated as proof of payment');
  await evaluate(client,`Object.defineProperty(navigator,'onLine',{get:()=>true,configurable:true});window.dispatchEvent(new Event('online'))`);
  await waitFor(client,'!document.querySelector("#guest-access .guest-feedback")');
  holdHistory=true;await evaluate(client,'document.querySelector("[data-order-action=history]").click()');await waitNode(()=>releaseHistory);
  sessions[0].status='closed';sessions[0].closure={kind:'paid',closed_at:'2026-12-07T12:30:00Z',sale_id:product,total_cents:999999,customer:'OTHER CUSTOMER'};loseStatus=true;
  await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'!!document.querySelector("#guest-access .guest-feedback")');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-closure=paid]")'),false,'a lost status response cannot announce a payment');
  await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'!!document.querySelector("[data-closure=paid]")');
  assert.match(await evaluate(client,'document.querySelector(".guest-status-text").textContent'),/balcão confirmou o pagamento.*recibo ao balcão/);
  assert.equal(await evaluate(client,'document.querySelector("[data-guest-closed-at] time").dateTime'),'2026-12-07T12:30:00Z');
  releaseHistory();releaseHistory=null;await sleep(150);
  assert.equal(await evaluate(client,'document.querySelector("#guest-order").childElementCount'),0,'late own order history cannot restore private data after closure');
  assert.equal(await evaluate(client,'document.querySelector("#guest-service").hidden'),true);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-order-item],[data-guest-action=leave],[data-guest-action=refresh]").length'),0);
  const body=await evaluate(client,'document.body.innerText');assert.doesNotMatch(body,/CONSUMO PRIVADO|OBSERVAÇÃO PRIVADA|OTHER CUSTOMER|999999/);
  for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'closed visit fits '+width);}
  await client.send('Page.reload');await waitFor(client,'!!document.querySelector("[data-closure=paid]")');
  assert.equal(sessions.length,1,'reload recovers the terminal server result without requesting a new visit');
  const storage=await evaluate(client,'JSON.stringify({session:Object.fromEntries(Object.keys(sessionStorage).map(key=>[key,sessionStorage.getItem(key)])),local:Object.fromEntries(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]))})');
  assert.doesNotMatch(storage,/closed_at|paid|CONSUMO PRIVADO|OBSERVAÇÃO PRIVADA|OTHER CUSTOMER|999999/);
  holdStatus=true;await evaluate(client,'window.dispatchEvent(new Event("online"))');await waitNode(()=>releaseStatus);
  await evaluate(client,'document.querySelector("[data-guest-action=request]").click()');assert.equal(sessions.length,1,'renewal waits for an outstanding old-session status read');
  releaseStatus();releaseStatus=null;await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="pending"');
  assert.equal(sessions.length,2);assert.notEqual(sessions[1].secret,sessions[0].secret);
  assert.equal(await evaluate(client,'!!document.querySelector("[data-closure]")'),false,'new pending visit cannot inherit the previous payment result');
  assert.equal(await evaluate(client,'location.href'),url,'the permanent QR is unchanged');
  sessions[1].status='authorized';await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'!!document.querySelector("[data-order-item]")');
  assert.equal(await evaluate(client,'document.querySelectorAll(".restaurant-order-record").length'),0,'new authorisation cannot restore the previous account');
  sessions[1].status='expired';await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="expired"');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-closure]")'),false,'expiry says nothing about payment');
  await evaluate(client,'document.querySelector("[data-guest-action=request]").click()');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="pending"');
  sessions[2].status='authorized';await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="authorized"');
  sessions[2].status='closed';sessions[2].closure={kind:'cancelled',closed_at:'2026-12-07T12:40:00Z'};
  await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'!!document.querySelector("[data-closure=cancelled]")');
  assert.equal(await evaluate(client,'document.querySelector(".guest-state").textContent'),'Atendimento cancelado');
  assert.doesNotMatch(await evaluate(client,'document.querySelector("#guest-access").textContent'),/Pagamento confirmado|confirmou o pagamento/);
  sessions[2].closure=null;await client.send('Page.reload');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="closed"');
  assert.equal(await evaluate(client,'document.querySelector(".guest-state").textContent'),'Sessão encerrada','legacy closure remains generic');
  assert.equal(await evaluate(client,'!!document.querySelector("[data-closure]")'),false);
  assert.deepEqual(await evaluate(client,'closureErrors'),[]);
  assert.equal(requests.filter(row=>row.data.p_action==='request').length,2,'only two explicit new-visit gestures create access requests');
  assert.equal(requests.filter(row=>/submit|pay|checkout|decide/.test(row.name)).length,0,'guest lifecycle recovery never creates payment or order writes');
  for(const request of requests)if(request.data.p_secret)assert.ok(!request.url.includes(request.data.p_secret));
 }finally{
  releaseHistory?.();releaseStatus?.();client?.close();proc?.kill('SIGKILL');if(started){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
 }
});
