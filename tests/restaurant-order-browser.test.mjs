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
async function connect(url){const socket=new WebSocket(url);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});let next=0;const pending=new Map();socket.addEventListener('message',event=>{const value=JSON.parse(event.data),call=pending.get(value.id);if(call){pending.delete(value.id);value.error?call.reject(Error(JSON.stringify(value.error))):call.resolve(value.result);}});return {send(method,params={}){return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});},close(){socket.close();}};}
async function evaluate(client,expression){const value=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(value.exceptionDetails)throw Error(JSON.stringify(value.exceptionDetails));return value.result.value;}
async function waitFor(client,expression){for(let i=0;i<70;i++){try{if(await evaluate(client,expression))return;}catch{}await sleep(100);}throw Error('Order state not reached: '+expression+'; '+await evaluate(client,'document.body.innerText.slice(-2400)'));}

test('mobile ordering validates cart and identity, retains uncertain keys across reload and clears revoked sessions',{skip:!chrome,timeout:55000},async()=>{
 const preview=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-mobile-order-'));
 const slug='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222',product='33333333-3333-4333-8333-333333333333';
 let session=null,identity=null,revision=1,price=10000,loseAfterCommit=false,loseBeforeCommit=false,holdSubmit=false,releaseSubmit,holdHistory=false,releaseHistory,holdCatalog=false,releaseCatalog;
 const saved=[],submits=[],lookups=[];
 const item=()=>({product_id:product,name:'Prato <img src=x onerror="window.orderXss=true">',category:'Refeições',description:'Arroz e feijão',unit:'un',allow_fractional:false,price_cents:price,available:true,minutes:15,extras:[{index:0,name:'Queijo',price_cents:2500}],ingredients:'Arroz',allergens:'Leite'});
 const catalog=()=>({revision,title:'Ementa do restaurante',color:'#183b32',video:'',items:[item()],identity,ordering_enabled:true});
 const guest=()=>({id:sessionId,reference:'REF12345',status:session.status,expires_at:'2099-12-07T18:00:00Z',credential_rotated:session.rotated,digital_enabled:session.status==='authorized'&&session.rotated,can_claim:session.status==='authorized'&&!session.rotated});
 const decide=(order,accepted,reason=null)=>Object.assign(order,{status:accepted.length===order.items.length?'accepted':accepted.length?'partially_accepted':'rejected',revision:2,decided_at:new Date().toISOString(),reason,actionable:false,
  accepted_total_cents:order.items.filter(item=>accepted.includes(item.line_index)).reduce((sum,item)=>sum+item.line_total_cents,0),
  items:order.items.map(item=>({...item,decision_status:accepted.includes(item.line_index)?'accepted':'rejected',service_status:accepted.includes(item.line_index)?'queued':null}))});
 const server=createServer(async(request,response)=>{
  if(!request.url.startsWith('/__order_test/')){preview.emit('request',request,response);return;}
  let body='';for await(const chunk of request)body+=chunk;const data=JSON.parse(body),name=request.url.split('/').at(-1);
  const send=(value,status=200)=>{response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(value));};
  if(name==='pronto_public_restaurant_table'){send({table_name:'Mesa 2',business_name:'Restaurante Demo',available:true,menu:catalog()});return;}
  if(name==='pronto_restaurant_guest'){
   if(data.p_action==='request'&&(!session||session.status==='revoked'&&session.secret!==data.p_secret))session={secret:data.p_secret,status:'pending',rotated:false};
   if(!session||session.secret!==data.p_secret){send(null);return;}
   if(data.p_action==='claim'){session.secret=data.p_new_secret;session.rotated=true;}
   if(data.p_action==='leave')session.status='revoked';send(guest());return;
  }
  const terminalLookup=name==='pronto_restaurant_guest_orders'&&data.p_key!=null;
  if(!session||session.secret!==data.p_secret||session.status!=='authorized'&&!terminalLookup||!session.rotated){send({message:'restaurant_guest_denied'},403);return;}
  if(name==='pronto_restaurant_guest_catalog'){const value=catalog();if(holdCatalog){holdCatalog=false;await new Promise(resolve=>releaseCatalog=resolve);}send(value);return;}
  if(name==='pronto_restaurant_guest_identify'){identity={name:data.p_name,phone:data.p_phone,notice_version:data.p_notice_version,verified:false};send(identity);return;}
  if(name==='pronto_restaurant_guest_orders'){lookups.push(data.p_key);let orders=data.p_key?saved.filter(order=>order.key===data.p_key):[...saved].reverse();if(session.status!=='authorized')orders=orders.map(order=>({id:order.id,key:order.key,status:order.status==='pending'?'cancelled':order.status,actionable:false}));const result=structuredClone({orders});if(!data.p_key&&holdHistory){holdHistory=false;await new Promise(resolve=>releaseHistory=resolve);}send(result);return;}
  if(name==='pronto_restaurant_guest_submit'){
   submits.push(data);
   const duplicate=saved.find(order=>order.key===data.p_key);if(duplicate){send({...duplicate,duplicate:true});return;}
   if(data.p_menu_revision!==revision){send({message:'restaurant_order_menu_changed'},409);return;}
   const lines=data.p_items.map((line,index)=>{const extras=line.extras.map(extra=>({index:extra.index,name:'Queijo',quantity:extra.quantity,price_cents:2500}));const unitTotal=price+extras.reduce((sum,extra)=>sum+extra.quantity*extra.price_cents,0);return {product_id:line.product_id,name:item().name,unit:'un',quantity:Number(line.quantity),price_cents:price,extras,unit_total_cents:unitTotal,line_total_cents:Math.round(unitTotal*Number(line.quantity)),note:line.note,sector:'kitchen',minutes:15,line_index:index,decision_status:'pending',service_status:null,preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null};});
   const total=lines.reduce((sum,line)=>sum+line.line_total_cents,0);if(total!==data.p_expected_total_cents){send({message:'restaurant_order_price_changed'},409);return;}
   if(loseBeforeCommit){loseBeforeCommit=false;send({message:'lost response'},503);return;}
   const order={id:'44444444-4444-4444-8444-'+String(saved.length+1).padStart(12,'0'),key:data.p_key,status:'pending',revision:1,decided_at:null,reason:null,accepted_total_cents:null,actionable:true,invalid_reason:null,created_at:new Date().toISOString(),menu_revision:revision,items:lines,total_cents:total,duplicate:false};saved.push(order);
   if(loseAfterCommit){loseAfterCommit=false;send({message:'lost response'},503);return;}
   if(holdSubmit){holdSubmit=false;await new Promise(resolve=>releaseSubmit=resolve);send({message:'lost response'},503);return;}send(order);return;
  }
  send({message:'unknown test endpoint'},404);
 });
 let proc,client,started=false;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));started=true;
  const url='http://127.0.0.1:'+server.address().port+'/mesa/index.html?mesa='+slug;
  const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+port,'about:blank'],{stdio:'ignore'});
  let page;for(let i=0;i<80;i++){try{page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(item=>item.type==='page');if(page?.webSocketDebuggerUrl)break;}catch{}await sleep(100);}assert.ok(page?.webSocketDebuggerUrl);
  client=await connect(page.webSocketDebuggerUrl);await client.send('Page.enable');
  await client.send('Page.addScriptToEvaluateOnNewDocument',{source:`const realFetch=window.fetch.bind(window);window.fetch=(url,options)=>realFetch(String(url).replace('https://xgtpvszwzvkwysrswkek.supabase.co/rest/v1/rpc/','/__order_test/'),options);`});
  await client.send('Page.navigate',{url});await waitFor(client,'!!document.querySelector("[data-guest-action=request]")');
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-order-item]").length'),0,'public consultation cannot compose orders');
  await evaluate(client,'document.querySelector("[data-guest-action=request]").click()');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="pending"');
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-order-item]").length'),0);
  session.status='authorized';await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'!!document.querySelector("[data-order-item]")');
  for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'no horizontal overflow at '+width);}
  assert.equal(await evaluate(client,'!!window.orderXss'),false);
  await evaluate(client,`(()=>{const search=document.querySelector('.restaurant-menu-search');search.value='não existe';search.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert.equal(await evaluate(client,'document.querySelector(".menu-card").hidden'),true);
  await evaluate(client,`(()=>{const search=document.querySelector('.restaurant-menu-search');search.value='feijao';search.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  assert.equal(await evaluate(client,'document.querySelector(".menu-card").hidden'),false);
  const add=async({quantity='1',extra='0',note=''}={})=>evaluate(client,`(()=>{const form=document.querySelector('[data-order-item]');form.elements.quantity.value=${JSON.stringify(quantity)};form.querySelector('[data-extra-index]').value=${JSON.stringify(extra)};form.elements.note.value=${JSON.stringify(note)};form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);
  const identify=async()=>evaluate(client,`(()=>{const form=document.querySelector('[data-order-identity]');form.elements.name.value='Ana Demo';form.elements.whatsapp.value='+258 84 123 4567';form.elements.privacyAccepted.checked=true;form.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const submit=async()=>evaluate(client,`document.querySelector('[data-order-identity]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))`);
  await add({quantity:'2',extra:'2',note:'Sem sal <script>privado</script>'});
  assert.match(await evaluate(client,'document.querySelector(".restaurant-order-total").textContent'),/300/);
  assert.match(await evaluate(client,'document.querySelector("[data-order-shortcut]").textContent'),/Ver carrinho · 2 artigo\(s\).*300/);
  assert.ok(await evaluate(client,'document.querySelector("[data-order-shortcut]").getBoundingClientRect().height')>=44);
  await evaluate(client,'document.querySelector("[data-order-shortcut]").click()');assert.equal(await evaluate(client,'location.hash'),'#guest-order');
  await evaluate(client,`(()=>{const field=document.querySelector('[data-order-edit=quantity]');field.value='3';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.match(await evaluate(client,'document.querySelector(".restaurant-order-total").textContent'),/450/);
  assert.match(await evaluate(client,'document.querySelector("[data-order-shortcut]").textContent'),/3 artigo\(s\).*450/);
  for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});const shortcut=await evaluate(client,'(()=>{const el=document.querySelector("[data-order-shortcut]"),r=el.getBoundingClientRect();return {inside:r.left>=0&&r.right<=innerWidth,position:getComputedStyle(el).position,height:r.height,space:parseFloat(getComputedStyle(document.body).paddingBottom),overflow:document.documentElement.scrollWidth>innerWidth+1};})()');assert.equal(shortcut.inside,true);assert.equal(shortcut.position,'fixed');assert.ok(shortcut.height>=44);assert.ok(shortcut.space>=96);assert.equal(shortcut.overflow,false);}
  await submit();assert.equal(submits.length,0,'identity and privacy are required before sending');await identify();
  await evaluate(client,`Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true});window.dispatchEvent(new Event('offline'));`);await submit();assert.equal(submits.length,0,'no offline submission');
  await evaluate(client,`Object.defineProperty(navigator,'onLine',{get:()=>true,configurable:true});window.dispatchEvent(new Event('online'));`);assert.equal(submits.length,0,'reconnect does not submit automatically');
  loseAfterCommit=true;await submit();await submit();await waitFor(client,'!!document.querySelector("[data-order-action=recover]")');assert.equal(saved.length,1);assert.equal(submits.length,1,'double taps do not create multiple calls');
  const privateStorage=await evaluate(client,'JSON.stringify({session:Object.fromEntries(Object.keys(sessionStorage).map(key=>[key,sessionStorage.getItem(key)])),local:Object.fromEntries(Object.keys(localStorage).map(key=>[key,localStorage.getItem(key)]))})');
  for(const text of ['Ana Demo','841234567','Sem sal','privado'])assert.ok(!privateStorage.includes(text),'PII or notes must not be persisted: '+text);
  await evaluate(client,'document.querySelector("[data-order-action=recover]").click()');await waitFor(client,'document.querySelectorAll(".restaurant-order-record").length===1&&!document.querySelector("[data-order-action=recover]")');
  assert.match(await evaluate(client,'document.querySelector(".restaurant-order-record h3").textContent'),/aguardar confirmação/);
  assert.equal(await evaluate(client,'document.querySelector("[data-order-accepted]").textContent'),'Sem confirmação','a pending request has no confirmed amount');
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-cart-line]").length'),0);
  holdHistory=true;releaseHistory=null;await evaluate(client,'document.querySelector("[data-order-action=history]").click()');for(let i=0;i<40&&!releaseHistory;i++)await sleep(25);assert.equal(typeof releaseHistory,'function');
  decide(saved[0],[0]);await evaluate(client,'document.querySelector("[data-order-action=history]").click()');await waitFor(client,'!!document.querySelector("[data-order-state=accepted]")');
  releaseHistory();await sleep(100);assert.equal(await evaluate(client,'document.querySelector(".restaurant-order-record").dataset.orderState'),'accepted','a late pending history cannot replace a more recent confirmed receipt');
  assert.match(await evaluate(client,'document.querySelector("[data-order-accepted]").textContent'),/450/);assert.match(await evaluate(client,'document.querySelector("[data-order-requested]").textContent'),/450/);
  for(const [state,field,label] of [['preparing','preparing_at','Em preparação'],['ready','ready_at','Pronto'],['delivered','delivered_at','Entregue']]){
   saved[0].items[0].service_status=state;saved[0].items[0][field]=new Date().toISOString();await evaluate(client,'document.querySelector("[data-order-action=history]").click()');await waitFor(client,`!!document.querySelector('[data-order-service=${state}]')`);assert.equal(await evaluate(client,`document.querySelector('[data-order-service=${state}]').textContent`),label);
  }
  releaseHistory=null;
  holdHistory=true;await evaluate(client,'document.querySelector("[data-order-action=history]").click()');for(let i=0;i<40&&!releaseHistory;i++)await sleep(25);assert.equal(typeof releaseHistory,'function');
  await add();revision=2;price=15000;await submit();await waitFor(client,'!!document.querySelector("[data-order-action=recover]")');assert.equal(saved.length,1);
  const staleKey=submits.at(-1).p_key;await evaluate(client,'document.querySelector("[data-order-action=recover]").click()');await waitFor(client,'!!document.querySelector("[data-order-action=recompose]")');
  await evaluate(client,'document.querySelector("[data-order-action=recompose]").click()');await waitFor(client,'!!document.querySelector("[data-order-item] button:not(:disabled)")');
  await add();await add({note:'Segunda linha a conferir'});await submit();await waitFor(client,'document.querySelectorAll(".restaurant-order-record").length===2');assert.equal(saved[1].total_cents,30000);assert.equal(saved[1].key,staleKey);
  releaseHistory();await sleep(100);assert.equal(await evaluate(client,'document.querySelectorAll(".restaurant-order-record").length'),2,'an older history response cannot erase the latest submitted order');
  decide(saved[1],[0],'Segunda linha indisponível <img src=x onerror="window.decisionXss=true">');await evaluate(client,'document.querySelector("[data-order-action=history]").click()');await waitFor(client,'!!document.querySelector("[data-order-state=partially_accepted]")');
  const partial=await evaluate(client,`(()=>{const card=document.querySelector('[data-order-state=partially_accepted]');return {requested:card.querySelector('[data-order-requested]').textContent,confirmed:card.querySelector('[data-order-accepted]').textContent,decisions:[...card.querySelectorAll('[data-decision-state]')].map(node=>node.dataset.decisionState),reason:card.querySelector('[data-order-reason]').textContent,images:card.querySelectorAll('img,script').length};})()`);
  assert.match(partial.requested,/300/);assert.match(partial.confirmed,/150/);assert.deepEqual(partial.decisions,['accepted','rejected']);assert.match(partial.reason,/Segunda linha indisponível <img/);assert.equal(partial.images,0);assert.equal(await evaluate(client,'!!window.decisionXss'),false);
  for(const width of [320,390,768]){await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate(client,'document.documentElement.scrollWidth>innerWidth+1'),false,'decision receipts fit '+width);}
  saved[1].items[0].service_status='cancelled';saved[1].items[0].cancelled_at=new Date().toISOString();await evaluate(client,'document.querySelector("[data-order-action=history]").click()');await waitFor(client,'!!document.querySelector("[data-order-service=cancelled]")');
  assert.match(await evaluate(client,'document.querySelector("[data-order-state=partially_accepted] [data-order-accepted]").textContent'),/150/,'later cancellation does not rewrite the original confirmed amount');
  assert.match(await evaluate(client,'document.querySelector("[data-order-state=partially_accepted]").textContent'),/decisão inicial.*cancelados/);
  await add({note:'Só em memória'});loseBeforeCommit=true;await submit();await waitFor(client,'!!document.querySelector("[data-order-action=recover]")');const absentKey=submits.at(-1).p_key;
  await client.send('Page.reload');await waitFor(client,'!!document.querySelector("[data-order-action=retry]")');assert.equal(saved.length,2);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-cart-line]").length'),0,'draft notes are not restored from storage');
  holdCatalog=true;await evaluate(client,'document.querySelector("[data-order-action=retry]").click()');for(let i=0;i<40&&!releaseCatalog;i++)await sleep(25);assert.equal(typeof releaseCatalog,'function');
  await evaluate(client,'window.dispatchEvent(new Event("online"))');releaseCatalog();await waitFor(client,'!!document.querySelector("[data-order-item] button:not(:disabled)")');
  await add();await identify();await submit();await waitFor(client,'!!document.querySelector(".restaurant-order-record")&&!document.querySelector("[data-order-action=recover]")');assert.equal(saved.length,3);assert.equal(saved[2].key,absentKey);
  decide(saved[2],[],'Artigo esgotado. Confirme outra escolha com o balcão.');await evaluate(client,'document.querySelector("[data-order-action=history]").click()');await waitFor(client,'!!document.querySelector("[data-order-state=rejected]")');
  assert.match(await evaluate(client,'document.querySelector("[data-order-state=rejected] [data-order-accepted]").textContent'),/^0[,.]00 MT$/);assert.match(await evaluate(client,'document.querySelector("[data-order-state=rejected] [data-order-requested]").textContent'),/150/);
  assert.equal(await evaluate(client,'document.querySelector("[data-order-state=rejected] [data-order-service]")'),null,'rejected lines never appear in preparation');
  await add({note:'Última observação privada'});holdSubmit=true;await submit();for(let i=0;i<40&&!releaseSubmit;i++)await sleep(25);assert.equal(typeof releaseSubmit,'function');assert.equal(saved.length,4,'the last send is committed while its response is held');
  decide(saved[3],[0]);
  session.status='revoked';await evaluate(client,'document.querySelector("[data-guest-action=refresh]").click()');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="revoked"');
  releaseSubmit();await sleep(100);assert.equal(await evaluate(client,'!!document.querySelector("[data-order-action=terminal-recover]")'),true,'an uncertain send remains recoverable after revocation');
  assert.equal(await evaluate(client,'!!document.querySelector("#guest-order form,#guest-order .restaurant-order-record,#guest-order [data-cart-line],#guest-order [data-order-action=history],#guest-order [data-order-action=submit]")'),false,'terminal recovery exposes no cart, identity, general history or new send');
  const terminalText=await evaluate(client,'document.querySelector("#guest-order").textContent');for(const text of ['Ana Demo','841234567','Última observação','Prato <img'])assert.ok(!terminalText.includes(text),'terminal view must not retain private data: '+text);
  const terminalLookupStart=lookups.length;await evaluate(client,'document.querySelector("[data-order-action=terminal-recover]").click()');await waitFor(client,'document.querySelector("[data-order-terminal]")?.textContent.includes("O pedido foi registado.")');
  assert.doesNotMatch(await evaluate(client,'document.querySelector("[data-order-terminal]").textContent'),/sem efeito|já não tem efeito|Valor confirmado|Última observação/,'a non-actionable accepted order is confirmed generically after session end');
  assert.deepEqual(lookups.slice(terminalLookupStart),[saved[3].key],'terminal recovery queries only the saved exact key');
  assert.equal(await evaluate(client,'!!document.querySelector("#guest-order form,#guest-order .restaurant-order-record,#guest-order [data-order-action=history]")'),false);
  assert.equal(await evaluate(client,'document.querySelectorAll("[data-order-item]").length'),0);
  assert.equal(await evaluate(client,'!!document.querySelector("[data-order-shortcut]")||document.body.classList.contains("has-restaurant-order-shortcut")'),false,'revocation removes the cart shortcut and its reserved page space');
  await evaluate(client,'document.querySelector("[data-guest-action=request]").click()');await waitFor(client,'document.querySelector(".guest-state")?.dataset.state==="pending"');assert.equal(await evaluate(client,'document.querySelector("#guest-order").childElementCount'),0,'requesting new access clears the prior terminal result');
  const storageAndRevocation=await evaluate(client,`(async()=>{
   const {mountRestaurantOrder}=await import('/src/restaurant-order.js');
   const root=document.createElement('section'),menuRoot=document.createElement('div');document.body.append(menuRoot,root);
   const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem(){}};
   const catalogue={revision:1,title:'Privado',color:'#183b32',ordering_enabled:true,identity:null,items:[{product_id:${JSON.stringify(product)},name:'PRIVATE CATALOGUE',category:'Pratos',unit:'un',allow_fractional:false,price_cents:10000,available:true,minutes:10,extras:[]}]};
   let holdTerminal=false,releaseTerminal;const lookupKeys=[];
   const mock={async orderCatalog(){return catalogue;},async orders(slug,key){lookupKeys.push(key);if(holdTerminal){holdTerminal=false;return new Promise(resolve=>releaseTerminal=resolve);}return {orders:[]};},async orderIdentify(){return {};},async orderSubmit(slug,key){return {id:'55555555-5555-4555-8555-555555555555',key,status:'pending',revision:1,decided_at:null,reason:null,accepted_total_cents:null,actionable:true,created_at:new Date().toISOString(),total_cents:10000,items:[{name:'PRIVATE CATALOGUE',quantity:1,unit:'un',line_total_cents:10000,note:'',extras:[],line_index:0,decision_status:'pending',service_status:null,preparing_at:null,ready_at:null,delivered_at:null,cancelled_at:null}]};}};
   const controller=mountRestaurantOrder({root,menuRoot,slug:${JSON.stringify(slug)},client:mock,storage});
   controller.updateSession({table:{menu:null},session:{id:${JSON.stringify(sessionId)},status:'authorized',credential_rotated:true,digital_enabled:true},loading:false,busy:false,healthy:true});
   for(let i=0;i<40&&!menuRoot.querySelector('[data-order-item]');i++)await new Promise(resolve=>setTimeout(resolve,10));
   menuRoot.querySelector('[data-order-item]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   const form=root.querySelector('[data-order-identity]');form.elements.name.value='Ana';form.elements.whatsapp.value='+258841234567';form.elements.privacyAccepted.checked=true;form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   for(let i=0;i<40&&!root.querySelector('.restaurant-order-record');i++)await new Promise(resolve=>setTimeout(resolve,10));
   const keepsRecovery=!!root.querySelector('[data-order-action=recover]'),blocksNewOrder=root.querySelector('[data-order-action=submit]')?.disabled,keepsKey=values.size===1;
   controller.updateSession({table:{menu:null},session:{id:${JSON.stringify(sessionId)},status:'revoked',credential_rotated:true,digital_enabled:false},loading:false,busy:false,healthy:true});
   const removesControls=!menuRoot.querySelector('[data-order-item]'),removesPrivateMenu=!menuRoot.textContent.includes('PRIVATE CATALOGUE'),removesIdentity=!root.querySelector('[data-order-identity]');
   const exactKey=JSON.parse([...values.values()][0]).key;root.querySelector('[data-order-action=terminal-recover]').click();
   for(let i=0;i<40&&!root.textContent.includes('Não foi encontrado');i++)await new Promise(resolve=>setTimeout(resolve,10));
   const absentTerminalKeepsKey=values.size===1&&root.textContent.includes('Não foi encontrado')&&!!root.querySelector('[data-order-action=terminal-recover]');
   holdTerminal=true;root.querySelector('[data-order-action=terminal-recover]').click();
   for(let i=0;i<40&&!releaseTerminal;i++)await new Promise(resolve=>setTimeout(resolve,10));
   const exactTerminalOnly=lookupKeys.slice(-2).every(key=>key===exactKey);
   controller.updateSession({table:{menu:null},session:null,loading:false,busy:true,healthy:true});
   releaseTerminal({orders:[{id:'55555555-5555-4555-8555-555555555555',key:exactKey,status:'cancelled',actionable:false,items:[{name:'PRIVATE CATALOGUE',note:'Ana +258841234567'}]}]});
   await new Promise(resolve=>setTimeout(resolve,20));const discardsLateTerminal=root.childElementCount===0&&!menuRoot.textContent.includes('PRIVATE CATALOGUE');
   controller.stop();root.remove();menuRoot.remove();return {keepsRecovery,blocksNewOrder,keepsKey,removesControls,removesPrivateMenu,removesIdentity,absentTerminalKeepsKey,exactTerminalOnly,discardsLateTerminal};
  })()`);
  assert.deepEqual(storageAndRevocation,{keepsRecovery:true,blocksNewOrder:true,keepsKey:true,removesControls:true,removesPrivateMenu:true,removesIdentity:true,absentTerminalKeepsKey:true,exactTerminalOnly:true,discardsLateTerminal:true});
 }finally{releaseSubmit?.();releaseHistory?.();releaseCatalog?.();client?.close();proc?.kill('SIGKILL');if(started)await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
