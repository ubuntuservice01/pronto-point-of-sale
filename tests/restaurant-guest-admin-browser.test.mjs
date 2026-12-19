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
async function connect(url){
 const socket=new WebSocket(url);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 let next=0;const pending=new Map();socket.addEventListener('message',event=>{const value=JSON.parse(event.data),call=pending.get(value.id);if(call){pending.delete(value.id);value.error?call.reject(Error(JSON.stringify(value.error))):call.resolve(value.result);}});
 return {send(method,params={}){return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});},close(){socket.close();}};
}
async function evaluate(client,expression){const value=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw Error(JSON.stringify(value.exceptionDetails));return value.result.value;}
async function waitFor(client,expression){for(let i=0;i<65;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Guest admin state not reached: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(0,1600)'));}

test('cashier dashboard receives scoped access notices, requires presence and guards decisions, branch changes and sound',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-guest-admin-'));let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/tests/fixtures/supabase-merchant.html';
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,url],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}
  assert.ok(page?.webSocketDebuggerUrl);client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');
  await waitFor(client,'document.readyState==="complete"&&!!document.querySelector("#app")');
  await evaluate(client,`(async()=>{
   const html=await(await fetch('/index.html')).text(),parsed=new DOMParser().parseFromString(html,'text/html');
   await Promise.all([...parsed.querySelectorAll('link[rel=stylesheet]')].map(link=>new Promise((resolve,reject)=>{const node=document.createElement('link');node.rel='stylesheet';node.href=link.getAttribute('href');node.onload=resolve;node.onerror=reject;document.head.append(node);})));
   const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
   const ids={user:id(1),business:id(2),branch:id(3),otherBranch:id(4),table:id(5),a:id(6),b:id(7),tab:id(8),slug:id(9)};
   const row=(sessionId,reference)=>({id:sessionId,table_id:ids.table,table_name:'Mesa 1',reference,status:'pending',created_at:new Date().toISOString(),expires_at:new Date(Date.now()+300000).toISOString(),device:'Android · Chrome',tab_id:null,revision:0,table_occupied:false});
   const state=window.__guestAdminTest={ids,rows:[row(ids.a,'DEVICE-A'),row(ids.b,'DEVICE-B')],decisions:[],snapshots:0,reads:[],qrReads:[],locked:false,allowed:true,occupied:false,holdQueue:false,holdDecision:false};
   const queue=branch=>({premium_active:true,pending_count:branch===ids.branch?state.rows.filter(row=>row.status==='pending').length:0,sessions:branch===ids.branch?structuredClone(state.rows.filter(row=>['pending','authorized'].includes(row.status))):[]});
   const branchList=[{id:ids.branch,name:'Principal'},{id:ids.otherBranch,name:'Segunda filial'}];
   const mock={
    async myAccessStatus(){return {allowed:state.allowed,reason:state.allowed?'open':'blocked'};},
    async merchantBranches(){return branchList;},
    isScreenLocked(){return state.locked;},
    async merchantSnapshot(){return {role:'cashier',products:[],branches:branchList,sessions:[],sales:[]};},
    async restaurantSnapshot(business,branch){state.snapshots++;return {tables:branch===ids.branch?[{id:ids.table,name:'Mesa 1',occupied:state.occupied}]:[],tabs:branch===ids.branch&&state.occupied?[{id:ids.tab,table_id:ids.table,label:'Mesa 1',state:'open',opened_at:new Date().toISOString(),total_cents:0,items:[]}]:[]};},
    async restaurantTableQr(business,branch){state.qrReads.push(branch);return {business_name:'Restaurante Teste',branch_name:branch===ids.branch?'Principal':'Segunda filial',premium_active:true,tables:branch===ids.branch?[{table_id:ids.table,table_name:'Mesa 1',slug:ids.slug,active:true,revision:1}]:[]};},
    async restaurantGuestQueue(business,branch){state.reads.push(branch);const result=queue(branch);if(state.holdQueue&&branch===ids.branch){state.holdQueue=false;return new Promise(resolve=>state.releaseQueue=()=>resolve(result));}return result;},
    async restaurantGuestDecide(business,branch,decision){state.decisions.push({business,branch,...decision});if(state.holdDecision){state.holdDecision=false;await new Promise(resolve=>state.releaseDecision=resolve);}const row=state.rows.find(row=>row.id===decision.sessionId);if(decision.action==='approve'){row.status='authorized';row.table_occupied=true;row.tab_id=ids.tab;state.occupied=true;}else row.status=decision.action==='revoke'?'revoked':decision.action==='block'?'blocked':'rejected';row.revision++;return structuredClone(row);},
    async signOut(){}
   };
   const {mountSupabaseMerchantPilot}=await import('/src/supabase-shop-dashboard.js');
   window.__stopGuestMerchant=await mountSupabaseMerchantPilot({root:document.querySelector('#app'),client:mock,account:{userId:ids.user,email:'caixa@example.org',ubuntuAdmin:false,grants:[{id:ids.business,name:'Restaurante Teste',role:'cashier',businessType:'restaurant'}]},onLogout:()=>{}});
   return true;
  })()`);
  await waitFor(client,'document.querySelector("[data-shop-bell-count]")?.textContent==="2"');
  assert.equal(await evaluate(client,'!!document.querySelector(".service-workspace")&&!document.querySelector("#shop-sale-form")'),true,'notifications work in the restaurant workspace');
  await evaluate(client,'document.querySelector("[data-shop-notifications]").click()');
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-guest-notice]").length'),2);
  await evaluate(client,'document.querySelector("[data-guest-notice]").click()');
  await waitFor(client,'document.querySelectorAll("[data-guest-session]").length===2');
  assert.match(await evaluate(client,'document.body.textContent'),/Pedidos do balcão/);
  await evaluate(client,'document.querySelector("[data-shop-view=restaurant]").click()');
  await waitFor(client,'!!document.querySelector(".restaurant-table-tile")');
  assert.deepEqual(await evaluate(client,'(()=>{const tile=document.querySelector(".restaurant-table-tile");return {state:tile.dataset.state,badge:tile.querySelector("[data-restaurant-guest-counts]").textContent};})()'),{state:'free',badge:'2 acesso(s) pendente(s)'});
  await evaluate(client,'document.querySelector("[data-shop-view=counter]").click()');
  await waitFor(client,'document.querySelectorAll("[data-guest-session]").length===2');
  await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'counter panel fits a mobile viewport');
  await evaluate(client,'(()=>{const form=document.querySelector("[data-guest-form=decide]");form.dispatchEvent(new SubmitEvent("submit",{bubbles:true,cancelable:true,submitter:form.querySelector("[value=approve]")}));})()');
  assert.equal(await evaluate(client,'window.__guestAdminTest.decisions.length'),0,'model also denies unchecked presence when native validation is bypassed');
  assert.match(await evaluate(client,'document.querySelector("#shop-message")?.textContent||""'),/confirme a presença/);
  const snapshotsBefore=await evaluate(client,'window.__guestAdminTest.snapshots');
  await evaluate(client,`(()=>{window.__guestAdminTest.holdDecision=true;const form=document.querySelector('[data-guest-form=decide]');form.elements.confirmed.checked=true;form.requestSubmit(form.querySelector('[value=approve]'));const repeated=document.querySelector('[data-guest-form=decide]');repeated.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:repeated.querySelector('[value=approve]')}));})()`);
  assert.equal(await evaluate(client,'window.__guestAdminTest.decisions.length'),1,'double submit is serialized');
  await evaluate(client,'window.__guestAdminTest.releaseDecision()');
  await waitFor(client,'document.querySelectorAll("[data-session-state=authorized]").length===1&&document.querySelectorAll("[data-session-state=pending]").length===1');
  const approval=await evaluate(client,'window.__guestAdminTest.decisions[0]');assert.equal(approval.action,'approve');assert.equal(approval.confirmed,true);assert.equal(approval.sessionId,await evaluate(client,'window.__guestAdminTest.ids.a'));
  assert.ok(await evaluate(client,'window.__guestAdminTest.snapshots')>snapshotsBefore,'approval refreshes existing tables and tabs');
  await evaluate(client,`(()=>{const form=document.querySelector('[data-session-state=authorized] form');form.requestSubmit(form.querySelector('[value=revoke]'));})()`);
  assert.equal(await evaluate(client,'window.__guestAdminTest.decisions.length'),1,'revocation requires an audit reason');
  await evaluate(client,`(()=>{const form=document.querySelector('[data-session-state=authorized] form');form.elements.reason.value='Cliente saiu da mesa';form.requestSubmit(form.querySelector('[value=revoke]'));})()`);
  await waitFor(client,'window.__guestAdminTest.decisions.length===2&&document.querySelectorAll("[data-session-state=authorized]").length===0');
  assert.equal(await evaluate(client,'window.__guestAdminTest.decisions[1].reason'),'Cliente saiu da mesa');
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-session-state=pending]").length'),1);
  await evaluate(client,'window.__guestAdminTest.holdQueue=true;document.querySelector("[data-guest-action=refresh]").click()');
  await waitFor(client,'typeof window.__guestAdminTest.releaseQueue==="function"');
  await evaluate(client,'(()=>{const field=document.querySelector("#shop-branch-select");field.value=window.__guestAdminTest.ids.otherBranch;field.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await waitFor(client,'document.querySelector("#shop-branch-select").value===window.__guestAdminTest.ids.otherBranch&&document.querySelectorAll("[data-guest-session]").length===0&&document.querySelector("[data-shop-bell-count]").textContent==="0"');
  await evaluate(client,'window.__guestAdminTest.releaseQueue()');await sleep(100);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-guest-session]").length'),0,'late queue from former branch is discarded');
  await evaluate(client,'(()=>{const field=document.querySelector("#shop-branch-select");field.value=window.__guestAdminTest.ids.branch;field.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await waitFor(client,'document.querySelectorAll("[data-session-state=pending]").length===1');
  await evaluate(client,`(()=>{window.__guestAdminTest.locked=true;const form=document.querySelector('[data-guest-form=decide]');form.elements.confirmed.checked=true;form.requestSubmit(form.querySelector('[value=approve]'));})()`);
  assert.equal(await evaluate(client,'window.__guestAdminTest.decisions.length'),2,'PIN-locked screen cannot authorize');
  await evaluate(client,'window.__guestAdminTest.allowed=false;window.dispatchEvent(new Event("focus"))');
  await waitFor(client,'document.body.textContent.includes("Acesso ao Pronto POS encerrado")');
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-guest-form]").length'),0);
  await evaluate(client,'window.__stopGuestMerchant()');

  const sound=await evaluate(client,`(async()=>{
   const {createRestaurantGuestAdmin}=await import('/src/restaurant-guest-admin.js');
   const root=document.querySelector('#app');root.innerHTML='<div data-restaurant-guest-admin></div>';
   const state=window.__guestAdminTest,ids=state.ids,events=new EventTarget(),fakeDocument=new EventTarget(),aborter=new AbortController();
   let hidden=false,beeps=0,reads=0,blocked=false;Object.defineProperty(fakeDocument,'hidden',{get:()=>hidden});fakeDocument.createElement=document.createElement.bind(document);
   class AudioMock{constructor(){this.state='suspended';this.currentTime=0;this.destination={};}async resume(){this.state='running';}async close(){this.state='closed';}createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}createOscillator(){return {frequency:{value:0},connect(){},disconnect(){},start(){beeps++;},stop(){}};}}
   events.AudioContext=AudioMock;
   const row=n=>({id:String(n).repeat(8)+'-1111-4111-8111-111111111111',table_id:ids.table,table_name:'Mesa 1',reference:'SOUND-'+n,status:'pending',created_at:new Date().toISOString(),expires_at:new Date(Date.now()+300000).toISOString(),device:'Navegador',tab_id:null,revision:0,table_occupied:false});
   let rows=[row(1)];const mock={async restaurantGuestQueue(){reads++;return {premium_active:true,pending_count:rows.length,sessions:structuredClone(rows)};},async restaurantTableQr(){return {business_name:'Restaurante',branch_name:'Principal',premium_active:true,tables:[]};}};
   const controller=createRestaurantGuestAdmin({root,client:mock,signal:aborter.signal,getContext:()=>({enabled:true,blocked,userId:ids.user,businessId:ids.business,branchId:ids.branch,role:'cashier',online:true,busy:false}),windowImpl:events,documentImpl:fakeDocument});
   await controller.refresh({interactive:true});const beforeGesture=beeps;
   root.querySelector('[data-guest-action=sound]').click();await Promise.resolve();await Promise.resolve();const afterGesture=beeps;
   rows.push(row(2));await controller.refresh({interactive:true});const afterNew=beeps;
   await controller.refresh({interactive:true});const afterDuplicate=beeps;
   hidden=true;rows.push(row(3));await controller.refresh({interactive:true});const afterHidden=beeps;
   blocked=true;const readsBeforeLock=reads;rows.push(row(4));await controller.refresh({interactive:true});controller.render();
   const result={beforeGesture,afterGesture,afterNew,afterDuplicate,afterHidden,afterLocked:beeps,lockedRead:reads!==readsBeforeLock,lockedControls:root.querySelectorAll('button').length};
   aborter.abort();return result;
  })()`);
  assert.deepEqual(sound,{beforeGesture:0,afterGesture:1,afterNew:2,afterDuplicate:2,afterHidden:2,afterLocked:2,lockedRead:false,lockedControls:0});

  const mutationRace=await evaluate(client,`(async()=>{
   const {createRestaurantGuestAdmin}=await import('/src/restaurant-guest-admin.js');
   const root=document.querySelector('#app');root.innerHTML='<div data-restaurant-guest-admin></div>';
   const ids=window.__guestAdminTest.ids,aborter=new AbortController();
   let active=true,pending=true,holdReads=false,queueReads=0,qrReads=0,mutations=0,releaseQueue,releaseQr;
   const queueSnapshot=()=>({premium_active:true,pending_count:pending?1:0,sessions:pending?[{id:ids.a,table_id:ids.table,table_name:'Mesa 1',reference:'BEFORE-ROTATE',status:'pending',created_at:new Date().toISOString(),expires_at:new Date(Date.now()+300000).toISOString(),device:'Navegador',tab_id:null,revision:0,table_occupied:false}]:[]});
   const qrSnapshot=()=>({business_name:'Restaurante',branch_name:'Principal',premium_active:true,tables:[{table_id:ids.table,table_name:'Mesa 1',slug:ids.slug,active,revision:active?1:2}]});
   const mock={
    async restaurantGuestQueue(){queueReads++;const result=queueSnapshot();if(holdReads)return new Promise(resolve=>releaseQueue=()=>resolve(result));return result;},
    async restaurantTableQr(business,branch,action='list'){
     if(action==='disable'){mutations++;active=false;pending=false;return qrSnapshot();}
     qrReads++;const result=qrSnapshot();if(holdReads)return new Promise(resolve=>releaseQr=()=>resolve(result));return result;
    }
   };
   const controller=createRestaurantGuestAdmin({root,client:mock,signal:aborter.signal,confirm:async()=>true,getContext:()=>({enabled:true,blocked:false,userId:ids.user,businessId:ids.business,branchId:ids.branch,role:'owner',online:true,busy:false})});
   await controller.refresh({includeQrs:true,interactive:true});
   holdReads=true;const stale=controller.refresh({includeQrs:true,interactive:true});
   if(!releaseQueue||!releaseQr)throw Error('Expected both old reads to be in flight');
   holdReads=false;root.querySelector('[data-guest-action=disable]').click();
   for(let n=0;n<50&&!root.querySelector('[data-guest-action=enable]');n++)await new Promise(resolve=>setTimeout(resolve,10));
   const freshReadBeforeRelease=queueReads>=3&&qrReads>=3;
   releaseQueue();releaseQr();await stale;await Promise.resolve();
   const result={mutations,freshReadBeforeRelease,queuePending:controller.getQueue()?.pending_count,visibleSessions:root.querySelectorAll('[data-guest-session]').length,canEnable:!!root.querySelector('[data-guest-action=enable]'),printDisabled:root.querySelector('[data-guest-action=print]')?.disabled,hasOldReference:root.textContent.includes('BEFORE-ROTATE')};
   aborter.abort();return result;
  })()`);
  assert.deepEqual(mutationRace,{mutations:1,freshReadBeforeRelease:true,queuePending:0,visibleSessions:0,canEnable:true,printDisabled:true,hasOldReference:false},'a slow pre-mutation read cannot restore a disabled QR or its old pending session');
 }finally{client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
