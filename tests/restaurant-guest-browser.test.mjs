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
async function waitFor(client,expression){for(let i=0;i<60;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Browser did not reach expected guest state: '+expression+'; '+await evaluate(client,'JSON.stringify({url:location.href,text:document.body?.innerText,errors:window.guestTestErrors})'));}

test('mobile QR requires a gesture, restores once, isolates another browser session and follows approval/revocation',{skip:!chrome,timeout:55000},async()=>{
 const preview=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-guest-mobile-'));
 const sessions=[],requests=[];let rotations=0,loseNextRequest=false,productName='Prato <img src=x onerror="window.injected=true">';
 const shape=entry=>({id:entry.id,reference:entry.reference,status:entry.status,expires_at:'2099-12-07T18:05:00Z',credential_rotated:entry.rotated,digital_enabled:entry.status==='authorized'&&entry.rotated,can_claim:entry.status==='authorized'&&!entry.rotated});
 const server=createServer(async(request,response)=>{
  if(!request.url.startsWith('/__guest_test/')){preview.emit('request',request,response);return;}
  let body='';for await(const chunk of request)body+=chunk;const data=JSON.parse(body),name=request.url.split('/').at(-1);requests.push({name,action:data.p_action});
  let value=null;
  if(name==='pronto_public_restaurant_table')value={table_name:'Mesa 4',business_name:'Restaurante Teste',available:true,menu:{title:'A nossa ementa',color:'#183b32',video:'dQw4w9WgXcQ',items:[{name:productName,category:'Refeições',price_cents:25000,minutes:15,available:true}]}};
  else{
   let entry=sessions.find(item=>item.secret===data.p_secret);
   if(data.p_action==='request'&&!entry){entry={id:'33333333-3333-4333-8333-'+String(sessions.length+1).padStart(12,'0'),reference:'REF00'+(sessions.length+1),secret:data.p_secret,status:'pending',rotated:false};sessions.push(entry);}
   if(entry){
    if(data.p_action==='claim'){assert.equal(entry.status,'authorized');entry.secret=data.p_new_secret;entry.rotated=true;rotations++;}
    if(data.p_action==='leave')entry.status='revoked';
    value=shape(entry);
   }
  }
  if(data.p_action==='request'&&loseNextRequest){loseNextRequest=false;response.writeHead(503,{'Content-Type':'application/json'});response.end(JSON.stringify({message:'lost confirmation'}));return;}
  response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(value));
 });
 let proc,first,second,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const origin='http://127.0.0.1:'+server.address().port,url=origin+'/mesa/index.html?mesa=11111111-1111-4111-8111-111111111111';
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,'about:blank'],{stdio:'ignore'});
  let page;
  for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}
  assert.ok(page?.webSocketDebuggerUrl);first=await connect(page.webSocketDebuggerUrl);
  const setup=async client=>{
   await client.send('Page.enable');
   await client.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.guestTestErrors=[];window.addEventListener('error',e=>window.guestTestErrors.push(e.message));window.addEventListener('unhandledrejection',e=>window.guestTestErrors.push(String(e.reason)));const nativeFetch=window.fetch.bind(window);window.fetch=(url,options)=>nativeFetch(String(url).replace('https://xgtpvszwzvkwysrswkek.supabase.co/rest/v1/rpc/','/__guest_test/'),options);`});
   await client.send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:1,mobile:true});
   await client.send('Page.navigate',{url});await waitFor(client,'!!document.querySelector("[data-guest-action=request]")');
  };
  await setup(first);
  assert.equal(sessions.length,0,'GET and loading the interactive page do not request access without a gesture');
  assert.equal(await evaluate(first,'document.querySelectorAll("iframe").length'),0,'YouTube is click-to-load');
  assert.equal(await evaluate(first,'!!window.injected'),false);
  assert.equal(await evaluate(first,'document.querySelectorAll("#table-menu img").length'),0,'catalogue text cannot create HTML');
  for(const width of [320,390,768]){
   await first.send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:true});
   assert.equal(await evaluate(first,'document.documentElement.scrollWidth>innerWidth+1'),false,'no horizontal overflow at '+width);
  }
  await evaluate(first,'document.querySelector("[data-guest-action=request]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="pending"');assert.equal(sessions.length,1);
  const initialReference=await evaluate(first,'document.querySelector(".guest-reference strong").textContent');
  assert.equal(requests.filter(item=>item.action==='request').length,1);
  await first.send('Page.reload',{});await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="pending"');
  assert.equal(requests.filter(item=>item.action==='request').length,1,'reload resumes via status and never repeats access_requested');
  assert.equal(await evaluate(first,'document.querySelector(".guest-reference strong").textContent'),initialReference);
  sessions[0].status='authorized';await evaluate(first,'document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="authorized"');assert.equal(rotations,1);
  assert.match(await evaluate(first,'document.querySelector(".guest-status-text").textContent'),/confirmação do balcão/);
  const next=await first.send('Target.createTarget',{url:'about:blank'});
  const secondPage=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.id===next.targetId);
  second=await connect(secondPage.webSocketDebuggerUrl);await setup(second);
  await evaluate(second,'document.querySelector("[data-guest-action=request]").click()');
  await waitFor(second,'document.querySelector(".guest-state")?.dataset.state==="pending"');assert.equal(sessions.length,2);
  assert.notEqual(await evaluate(second,'document.querySelector(".guest-reference strong").textContent'),initialReference);
  assert.equal(sessions[0].status,'authorized');assert.equal(sessions[1].status,'pending','occupied table does not authorize a second session');
  sessions[1].status='blocked';await evaluate(second,'document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(second,'document.querySelector(".guest-state")?.dataset.state==="blocked"');
  assert.equal(await evaluate(second,'!!document.querySelector("[data-guest-action=request]")'),false,'blocked session offers staff assistance');
  sessions[0].status='revoked';await evaluate(first,'document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="revoked"');
  loseNextRequest=true;
  await evaluate(first,'document.querySelector("[data-guest-action=request]").click()');
  await waitFor(first,'document.querySelector("#guest-access .guest-feedback")?.textContent.includes("A mesma solicitação será conservada") && !!document.querySelector("#guest-access [data-guest-action=request]:enabled")');assert.equal(sessions.length,3);
  const beforeRetry=requests.filter(item=>item.action==='request').length;
  assert.equal(await evaluate(first,'(()=>{const button=document.querySelector("#guest-access [data-guest-action=request]:enabled");if(!button)return false;button.click();return true;})()'),true,'retry button is available after lost response');
  await waitFor(first,'document.querySelector("#guest-access .guest-state")?.dataset.state==="pending"');
  assert.equal(requests.filter(item=>item.action==='request').length,beforeRetry+1,'retry sends exactly one request');
  assert.equal(sessions.length,3,'retry after lost renewal response reuses the staged credential');
  sessions[2].status='authorized';await evaluate(first,'document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="authorized"');
  await evaluate(first,'document.querySelector("[data-guest-action=leave]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="revoked"');assert.equal(sessions[2].status,'revoked');
  await evaluate(first,'document.querySelector("[data-guest-action=request]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="pending"');assert.equal(sessions.length,4);
  sessions[3].status='authorized';await evaluate(first,'document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="authorized"');
  sessions[3].status='closed';await evaluate(first,'document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(first,'document.querySelector(".guest-state")?.dataset.state==="closed"');
  productName='Nova ementa no mesmo QR';await first.send('Page.reload',{});
  await waitFor(first,'document.querySelector(".menu-card h3")?.textContent==="Nova ementa no mesmo QR"');
  assert.equal(await evaluate(first,'location.href'),url);
  await evaluate(first,'document.querySelector(".video-slot button").click()');
  const video=await evaluate(first,'(()=>{const frame=document.querySelector("iframe");return {src:frame.src,allow:frame.allow};})()');
  assert.match(video.src,/youtube-nocookie\.com\/embed\/.*autoplay=0/);assert.ok(!video.allow.includes('autoplay'));
 }finally{first?.close();second?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
