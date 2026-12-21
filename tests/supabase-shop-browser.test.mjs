import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {createPreviewServer} from '../scripts/dev.mjs';

const binary=['google-chrome','google-chrome-stable','chromium','chromium-browser']
 .find(name=>spawnSync('which',[name],{stdio:'ignore'}).status===0);
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
async function port(){
 const s=createServer();await new Promise((ok,bad)=>s.once('error',bad).listen(0,'127.0.0.1',ok));
 const p=s.address().port;await new Promise(ok=>s.close(ok));return p;
}
async function cdp(url){
 const ws=new WebSocket(url);await new Promise((ok,bad)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',bad,{once:true});});
 const pending=new Map();let n=0;
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data),p=pending.get(x.id);if(!p)return;pending.delete(x.id);x.error?p.reject(Error(JSON.stringify(x.error))):p.resolve(x.result);});
 return {send:(method,params={})=>new Promise((resolve,reject)=>{const id=++n;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));}),close:()=>ws.close()};
}
test('Chrome merchant pilot: stable search, split payment and live customer display', {skip:!binary,timeout:45000},async()=>{
 const srv=createPreviewServer(process.cwd());const profile=await mkdtemp(join(tmpdir(),'shop-pilot-'));
 let browser,debug,opened=false;
 try{
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));opened=true;
  const url='http://127.0.0.1:'+srv.address().port+'/tests/fixtures/supabase-merchant.html',debugPort=await port();
  browser=spawn(binary,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+debugPort,'--window-size=1440,1000',url],{stdio:'ignore'});
  let endpoint;
  for(let i=0;i<95;i++){
   if(browser.exitCode!==null)throw Error('Chrome exited');
   try{
    const pages=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();
    endpoint=pages.find(p=>p.type==='page'&&p.url.includes('/tests/fixtures/supabase-merchant.html'))?.webSocketDebuggerUrl;
    if(endpoint)break;
   }catch{}await wait(180);
  }
  assert.ok(endpoint,'No Chrome DevTools endpoint');
  debug=await cdp(endpoint);
  await debug.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await debug.send('Runtime.enable');
  async function js(expression){
   for(let attempt=0;attempt<12;attempt++){
    try{
     const response=await debug.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
     if(response.exceptionDetails)throw Error(JSON.stringify(response.exceptionDetails));
     return response.result.value;
    }catch(error){
     if(attempt===11||!/Execution context was destroyed|Cannot find context/i.test(String(error)))throw error;
     await wait(140);
    }
   }
  }
  // Chrome may announce its DevTools page while the initial navigation is
  // still replacing the execution context. Wait before injecting test code.
  let loaded=false;
  for(let i=0;i<80;i++){
   try{loaded=await js('document.readyState==="complete" && !!document.getElementById("app")');}
   catch(error){if(!/Execution context was destroyed/i.test(String(error)))throw error;}
   if(loaded)break;
   await wait(100);
  }
  assert.equal(loaded,true,'Chrome app did not finish initial navigation');
  const init=[
   '(async()=>{',
   'const u="11111111-1111-4111-8111-111111111111";',
   'const b="22222222-2222-4222-8222-222222222222";',
   'const p="33333333-3333-4333-8333-333333333333";',
   'const s="44444444-4444-4444-8444-444444444444";',
   'window.__merchantTest={calls:[],stock:5,staffAllowed:true,outcome:"success",record:null};',
   'window.__customerStates=[];',
   'window.prontoCustomerDisplay={async settings(){return {ok:true,target:null,displays:[]};},async save(){return {ok:true};},',
   'async publish(state){window.__customerStates.push(state);},async clear(){window.__customerStates.push({phase:"cleared"});}};',
   'for(const href of ["/src/ui/pronto-number-pad.css","/src/pin-city.css"]){const sheet=document.createElement("link");sheet.rel="stylesheet";sheet.href=href;',
   'await new Promise((resolve,reject)=>{sheet.onload=resolve;sheet.onerror=reject;document.head.append(sheet);});}',
   'const {mountNumberPad}=await import("/src/ui/pronto-number-pad.js");mountNumberPad();',
   'window.__tapNumber=key=>[...document.querySelectorAll(".pronto-number-pad [data-number-key]")].find(button=>button.dataset.numberKey===key&&!button.closest("[hidden]")).click();',


   'for(let i=0;i<100&&!document.getElementById("app");i++)await new Promise(r=>setTimeout(r,80));',
   'const root=document.getElementById("app");if(!root)throw Error("app container missing");root.replaceChildren();',
   'const client={',
   'async myAccessStatus(){return {allowed:window.__merchantTest.staffAllowed,reason:window.__merchantTest.staffAllowed?"open":"blocked"};},',
   'async merchantBranches(){return [{id:b,name:"Principal"}];},',
   'async merchantSnapshot(){return {role:"cashier",products:[{id:p,name:"Arroz",code:"PR-000001",unit:"kg",category:"Alimentação",priceCents:7000,stock:window.__merchantTest.stock,minStock:1}],branches:[{id:b,name:"Principal"}],sessions:[{id:s,operatorId:u,openingCash:20000,openedAt:new Date().toISOString()}],sales:[]};},',
   'async merchantAction(action,payload){const t=window.__merchantTest;t.calls.push({action,payload});if(action!=="sale_complete")throw Error("unexpected");',
   'if(t.outcome==="stock")throw Object.assign(Error("supabase_request_failed"),{detail:"insufficient_stock"});',
   'if(t.outcome==="network")throw Error("supabase_unavailable");',
   't.stock-=1;if(t.outcome==="lost_confirmation"){t.record=payload.idempotency_key;throw Error("supabase_unavailable");}',
   'return {sale_id:u,duplicate:false,total_cents:7000};},',
   'async saleForRequest(request){const t=window.__merchantTest;return t.record===request.idempotency_key?u:null;},',
   'async saleReceipt(){return {sale:{id:u,created_at:new Date().toISOString(),seller_id:u,subtotal_cents:7000,discount_cents:0,total_cents:7000,method:"cash",status:"completed"},',
   'items:[{snapshot_name:"Arroz",qty:1,unit_price_cents:7000,line_total_cents:7000}],payments:[{method:"cash",amount_cents:7000}]};},',
   'async signOut(){}};',
   'window.__merchantTest.client=client;',
   'const {mountWorkspaceTools}=await import("/src/ui/workspace.js");mountWorkspaceTools(document);',
   'const mod=await import("/src/supabase-shop-dashboard.js");',
   'await mod.mountSupabaseMerchantPilot({root,client,account:{userId:u,email:"caixa@example.org",ubuntuAdmin:false,grants:[{id:u,name:"Loja",role:"cashier"}]},onLogout:()=>{}});',
   'return {search:!!document.querySelector("#shop-search"),buttons:document.querySelectorAll("[data-shop-method]").length};',
   '})()'
  ].join('');
  // Five payment methods plus a separate mixed-payment selector.
  const start=await js(init);assert.deepEqual(start,{search:true,buttons:6});
  const help=await js(`(async()=>{
   const html=await (await fetch('/index.html')).text();
   const support=new DOMParser().parseFromString(html,'text/html').getElementById('pronto-support');
   document.body.append(support);
   const {mountSupportChat}=await import('/src/ui/pronto-support-chat.js');mountSupportChat(support);
   const get=s=>document.querySelector(s),trigger=get('.shop-header [data-open-support]');
   const visible=trigger.getBoundingClientRect().width>=44;
   trigger.click();
   const centre=get('#support-centre');
   const modal=centre.matches(':modal'),phones=centre.querySelectorAll('a[href^="tel:+258"]').length;
   get('[data-support-chat-open]').click();
   const input=get('#pronto-chat-question');input.value='Como imprimo uma cotação?';input.form.requestSubmit();
   const answer=get('.pronto-chat-messages').textContent.includes('Cotação');
   get('[data-chat-close]').click();get('[data-help-close]').click();
   return {visible,modal,phones,answer,closed:!centre.open};
  })()`);
  assert.deepEqual(help,{visible:true,modal:true,phones:2,answer:true,closed:true});
  const quickSearch=await js(`(()=>{
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));
   const input=document.querySelector('.ui-palette input');
   input.value='arroz';input.dispatchEvent(new Event('input'));
   const results=document.querySelector('#ui-hits').textContent;
   input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
   return {found:results.includes('Arroz'),query:document.querySelector('#shop-search').value,
    closed:!document.querySelector('.ui-palette[open]')};
  })()`);
  assert.deepEqual(quickSearch,{found:true,query:'PR-000001',closed:true});
  const textControls=await js([
   '(()=>{const dialog=document.createElement("dialog");document.body.append(dialog);',
   'dialog.innerHTML="<form><label>Nome do devedor<input name=devedor maxlength=40 required></label><label>Motivo da rejeição<textarea name=motivo maxlength=80 required></textarea></label></form>";',
   'let submitted=0;const form=dialog.querySelector("form");form.onsubmit=event=>{event.preventDefault();submitted++;};',
   'dialog.showModal();const tap=window.__tapNumber;',
   '["shift","j","o","s","accents","é","space","letters","ç","done"].forEach(key=>tap(key==="j"?"J":key));',
   'const name=form.elements.devedor.value;',
   'form.elements.motivo.focus();["s","e","m","space","s","t","o","c","k","newline","symbols","1","2","backspace","done"].forEach(tap);',
   'const result={name,reason:form.elements.motivo.value,submitted,closed:!dialog.querySelector(".pronto-text-pad")};',
   'form.requestSubmit();result.submittedAfterSave=submitted;dialog.close();dialog.remove();return result;})()'
  ].join(''));
  assert.deepEqual(textControls,{name:'José ç',reason:'sem stock\n1',submitted:0,closed:true,submittedAfterSave:1});

  const screenControls=await js([
   '(async()=>{const {mountScreenView,updateShopClock}=await import("/src/ui/pronto-screen-view.js");',
   'let nativeFull=true;',
   'window.prontoScreenView={async isFullScreen(){return {ok:true,fullscreen:nativeFull};},',
   'async setFullScreen(value){nativeFull=value;return {ok:true,fullscreen:value};}};',
   'mountScreenView();await Promise.resolve();',
   'const clock=document.querySelector("[data-shop-clock]"),button=document.querySelector(".pronto-fullscreen-toggle");',
   'updateShopClock(document,new Date("2026-11-30T22:05:00Z"));',
   'const before=button.title;button.click();await Promise.resolve();',
   'return {date:clock.querySelector("[data-shop-clock-date]").textContent,time:clock.querySelector("[data-shop-clock-time]").textContent,',
   'clockBeforeCashier:clock.nextElementSibling.matches("[data-shop-cashier-toggle]"),before,after:button.title,nativeFull};})()'
  ].join(''));
  assert.deepEqual(screenControls,{date:'01/12/2026',time:'00:05',clockBeforeCashier:true,
   before:'Sair do ecrã inteiro',after:'Abrir em ecrã inteiro',nativeFull:false});

  const walletColors=await js([
   '(()=>{const mpesa=document.querySelector("[data-shop-method=mpesa]");',
   'const emola=document.querySelector("[data-shop-method=emola]");',
   'mpesa.click();const selectedMpesa=document.querySelector("[data-shop-method=mpesa]");const mpesaColor=getComputedStyle(selectedMpesa).backgroundColor;',
   'document.querySelector("[data-shop-method=emola]").click();const selectedEmola=document.querySelector("[data-shop-method=emola]");const emolaColor=getComputedStyle(selectedEmola).backgroundColor;',
   'const emolaText=getComputedStyle(selectedEmola).color;',
   'return {mpesaColor,emolaColor,emolaText};})()'
  ].join(''));
  assert.deepEqual(walletColors,{
   mpesaColor:'rgb(224, 239, 233)',emolaColor:'rgb(224, 239, 233)',emolaText:'rgb(0, 108, 85)'
  });
  const switched=await js([
   '(()=>{const search=document.querySelector("#shop-search");',
   'for(const m of ["emola","cash","mixed","mpesa","mixed"])document.querySelector("[data-shop-method="+m+"]").click();',
   'return {same:search===document.querySelector("#shop-search"),mixed:!!document.querySelector("[name=pay_emola]"),active:document.querySelector("[data-shop-method=mixed]").getAttribute("aria-pressed")};',
   '})()'
  ].join(''));
  assert.deepEqual(switched,{same:true,mixed:true,active:'true'});
  // Homologação 11: responsive merchant navigation at Android-size viewport.
  await debug.send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:2,mobile:true});
  // The test fixture is not an installed PWA; supply its viewport meta so
  // Chromium emulates the same CSS viewport as a normal Android installation.
  await js('(()=>{let m=document.querySelector("meta[name=viewport]");if(!m){m=document.createElement("meta");m.name="viewport";document.head.append(m);}m.content="width=device-width,initial-scale=1";return true;})()');
  await wait(310); // mobile drawer has a 200ms visibility transition
  const focused=await js(`(()=>{
   const get=s=>document.querySelector(s),visible=s=>get(s).getClientRects().length>0;
   const initial={sidebar:visible('.shop-sidebar'),navigation:visible('.shop-mobile-bottom'),
    search:visible('#shop-search'),payment:visible('.shop-methods'),cart:visible('[data-sale-cart]'),
    empty:get('[data-sale-pay]').disabled};
   get('.sale-home').click();
   return initial;
  })()`);
  assert.deepEqual(focused,{sidebar:false,navigation:false,search:true,payment:false,cart:true,empty:true});
  // Other modules still need the full mobile navigation and drawer.
  const mobile=await js([
   '(()=>{const app=document.querySelector(".shop-layout");',
   'const bottom=document.querySelector(".shop-mobile-bottom");',
   'const sidebar=document.querySelector(".shop-sidebar");',
   'const computed=getComputedStyle(bottom);',
   'const initial={bottomVisible:computed.display!=="none",fixed:computed.position==="fixed",',
   'bottomButtons:bottom.querySelectorAll("button").length,centralSell:bottom.children[2]?.dataset.shopView==="sell",sidebarHidden:getComputedStyle(sidebar).visibility==="hidden" || sidebar.getBoundingClientRect().right<=0};',
   'document.querySelector("[data-shop-menu-toggle]").click();',
   'initial.open=!!document.querySelector(".shop-layout.shop-menu-open");',
   'initial.sideVisible=getComputedStyle(document.querySelector(".shop-sidebar")).visibility==="visible";',
   'document.querySelector(".shop-sidebar-shade").click();',
   'initial.closed=!document.querySelector(".shop-layout.shop-menu-open");',
   'return initial;})()'
  ].join(''));
  assert.deepEqual(mobile,{
   bottomVisible:true,fixed:true,bottomButtons:5,centralSell:true,sidebarHidden:true,open:true,sideVisible:true,closed:true
  });
  assert.equal(await js(`(()=>{
   document.querySelector('.shop-mobile-bottom [data-shop-view=sell]').click();
   return !!document.querySelector('.shop-selling')&&!document.querySelector('.shop-mobile-bottom').getClientRects().length;
  })()`),true);
  const scannerMobile=await js([
   '(()=>{const button=document.querySelector("[data-shop-scan]");const input=document.querySelector("#shop-search");',
   'return {shown:!!button&&getComputedStyle(button).display!=="none",nextToSearch:!!input&&input.closest(".shop-search-control")===button?.closest(".shop-search-control")};})()'
  ].join(''));
  assert.deepEqual(scannerMobile,{shown:true,nextToSearch:true});
  const scannedManually=await js([
   '(()=>{document.querySelector("[data-shop-scan]").click();const dialog=document.querySelector(".shop-scan-dialog");',
   'const field=dialog.querySelector("[name=code]");field.value="PR-000001";field.closest("form").requestSubmit();',
   'return {closed:!document.querySelector(".shop-scan-dialog"),cart:document.querySelectorAll(".shop-cart-row").length};})()'
  ].join(''));
  assert.deepEqual(scannedManually,{closed:true,cart:1});
  const practice=await js(`(async()=>{
   const get=s=>document.querySelector(s),test=window.__merchantTest;
   const requests=[],cart=get('.shop-cart-row'),calls=test.calls.length;
   test.client.trainingProgress=async(b,r)=>{
    requests.push(r);
    return {role:'cashier',sector:'general',completed:[],team:null};
   };
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));
   const input=get('.ui-palette[open] input');
   input.value='Treinamento';input.dispatchEvent(new Event('input'));
   input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
   for(let i=0;i<100&&!get('dialog.training [data-lesson="sale"]:enabled');i++)await new Promise(ok=>setTimeout(ok,30));
   const dialog=get('dialog.training[open]');
   if(!dialog||dialog.querySelector('[data-tr="team"],[data-tr-sector]'))throw Error('incorrect training role');
   dialog.querySelector('[data-lesson="sale"]').click();
   for(const i of [0,1])dialog.querySelector('[data-plus="'+i+'"]').click();
   const total=dialog.querySelector('.tr-total strong').textContent;
   dialog.querySelector('[data-tr="exit"]').click();
   return {total,requests,closed:!dialog.open,sameCart:cart===get('.shop-cart-row'),operations:test.calls.length-calls};
  })()`);
  assert.deepEqual(practice,{total:'75 MT',requests:[{}],closed:true,sameCart:true,operations:0});
  const cartSteps=await js(`(()=>{
   const get=s=>document.querySelector(s),visible=s=>get(s).getClientRects().length>0;
   get('[data-sale-cart]').click();
   get('[data-qty="1"]').click();
   const savedOpen=window.open,requests=window.__merchantTest.calls.length;
   let quote='';
   const popup={document:{open(){},write(html){quote=html;},close(){}}};
   try{window.open=()=>popup;get('[data-sale-quotation]').click();}finally{window.open=savedOpen;}
   if(popup.opener!==null||!quote.includes('Cotação sem valor fiscal')||!quote.includes('140,00 MT')||
      requests!==window.__merchantTest.calls.length)throw Error('Quotation should retain the cart and never charge it');
   const result={qty:get('[data-cart-qty]').value,price:get('[data-sale-pay]').textContent.trim(),
    cart:visible('.sale-lines'),products:visible('.sale-catalog'),discountDisabled:get('[name=discount]').disabled};
   get('[data-qty="-1"]').click();
   get('[data-sale-pay]').click();
   result.pay=visible('.shop-methods')&&visible('.sale-lines')&&get('.sale-payment').matches(':modal');
   get('[data-sale-back]').click();
   get('[data-sale-products]').click();
   result.returned=visible('.sale-catalog')&&visible('[data-sale-cart]')&&!visible('.shop-methods');
   return result;
  })()`);
  assert.deepEqual(cartSteps,{qty:'2',price:'Pagar 140,00 MT',cart:true,products:false,discountDisabled:true,pay:true,returned:true});
  // On iPhone, BarcodeDetector may be missing. The camera must still open and
  // the locally bundled fallback must decode and release its video tracks.
  const fallback=await js([
   '(async()=>{const {openShopCodeScanner}=await import("/src/shop-mobile-scanner.js");',
   'const canvas=document.createElement("canvas");canvas.width=64;canvas.height=48;',
   'canvas.getContext("2d").fillRect(0,0,64,48);const stream=canvas.captureStream(15);',
   'let decoderStopped=false;window.__fallbackRead="";',
   'window.ZXingBrowser={BrowserMultiFormatReader:class{async decodeFromVideoElement(v,callback){window.__fallbackDetect=callback;return {stop(){decoderStopped=true;}};}}};',
   'openShopCodeScanner({Detector:undefined,doc:document,navigatorRef:{mediaDevices:{getUserMedia:async()=>stream}},',
   'onCode:code=>{window.__fallbackRead=code;return true;}});',
   'for(let i=0;i<70&&!window.__fallbackDetect;i++)await new Promise(ok=>setTimeout(ok,30));',
   'const video=document.querySelector(".shop-scan-dialog video");',
   'const shown=!!video&&!video.hidden&&video.srcObject===stream;',
   'if(window.__fallbackDetect)window.__fallbackDetect({getText:()=>"PR-000001"});',
   'await new Promise(ok=>setTimeout(ok,50));delete window.ZXingBrowser;',
   'return {shown,decoded:window.__fallbackRead,closed:!document.querySelector(".shop-scan-dialog"),',
   'cameraStopped:stream.getTracks().every(t=>t.readyState==="ended"),decoderStopped};})()'
  ].join(''));
  assert.deepEqual(fallback,{shown:true,decoded:'PR-000001',closed:true,cameraStopped:true,decoderStopped:true});
  await debug.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await wait(80);
  const desktop=await js(`(()=>{
   const get=s=>document.querySelector(s),rect=s=>get(s).getBoundingClientRect();
   get('[data-sale-filter="category:Alimentação"]').click();
   const checks=[rect('.shop-sidebar').width===0,rect('.sale-catalog').left===0,
    rect('.sale-products').right<rect('.sale-basket').left,rect('.sale-basket').right===innerWidth,
    getComputedStyle(get('.sale-products')).gridTemplateColumns.split(' ').length===4,
    rect('[data-sale-pay]').bottom<=innerHeight,rect('#shop-sale-form').height===0,
    !!get('[data-sale-filter="category:Alimentação"][aria-pressed=true]'), !!get('[data-shop-add]')];
   get('[data-sale-pay]').click();
   return [...checks,rect('#shop-sale-form').height>0,window.__merchantTest.calls.length===0];
  })()`);
  assert.deepEqual(desktop,Array(11).fill(true));
  const sale=await js([
   '(async()=>{document.querySelector("[data-shop-method=mixed]").click();',
   'const f=document.getElementById("shop-sale-form");',
   'f.querySelector("[name=pay_cash]").value="20";',
   'f.querySelector("[name=pay_emola]").value="50";',
   'f.querySelector("[name=cash_received]").focus();',
   '["5","0",".","2","5","backspace","5"].forEach(window.__tapNumber);',
   'const typed=f.querySelector("[name=cash_received]").value;',
   'window.__tapNumber("done");',
   'const customerBefore=window.__customerStates.at(-1);',
   // Resolve the payment, stock and receipt separately. Only the write may
   // block the change and the next sale, even on a very slow connection.
   'const t=window.__merchantTest,c=t.client,write=c.merchantAction,snapshot=c.merchantSnapshot;',
   't.attempts=0;c.merchantAction=async(...args)=>{t.attempts++;await new Promise(r=>t.commit=r);c.merchantAction=write;return write(...args)};',
   'c.merchantSnapshot=async(...args)=>{const old=await snapshot(...args);await new Promise(r=>t.sync=r);c.merchantSnapshot=snapshot;return old;};',
   'c.saleReceiptInfo=async(a,b,id)=>{await new Promise(r=>t.info=r);return{id,created_at:"2026-12-19T17:00:00Z",total_cents:7000}};',
   'f.querySelector("[name=confirmed]").checked=true;f.requestSubmit();f.requestSubmit();',
   't.blocked=f.querySelector("[type=submit]").disabled&&!document.querySelector(".pronto-sale-success-dialog");t.commit();',
   'for(let i=0;i<70;i++){if(document.querySelector("#shop-message")?.textContent.includes("Venda concluída"))break;await new Promise(r=>setTimeout(r,30));}',
   'return {calls:window.__merchantTest.calls,feedback:document.querySelector("#shop-message")?.textContent,cart:document.querySelectorAll(".shop-cart-row").length,typed,customerBefore,customerAfter:window.__customerStates.at(-1)};',
   '})()'
  ].join(''));
  assert.equal(sale.calls.length,1);
  assert.equal(sale.calls[0].action,'sale_complete');
  assert.deepEqual(sale.calls[0].payload.allocations.map(a=>[a.method,a.amount_cents]),[['cash',2000],['emola',5000]]);
  assert.equal(sale.typed,"50.25");
  assert.equal(sale.calls[0].payload.cash_received_cents,5025);
  assert.deepEqual(sale.customerBefore.items,[{name:'Arroz',quantity:1,unit:7000,total:7000}]);
  assert.equal(sale.customerBefore.change,3025);
  assert.deepEqual({phase:sale.customerAfter.phase,total:sale.customerAfter.total,change:sale.customerAfter.change},
   {phase:'paid',total:7000,change:3025});
  assert.equal(sale.cart,0);
  assert.match(sale.feedback,/Venda concluída/);
  assert.deepEqual(await js(`(()=>{
   const t=window.__merchantTest,d=document.querySelector('.pronto-sale-success-dialog[open]');
   return [t.attempts,t.blocked,typeof t.sync,typeof t.info,d.querySelector('[data-sale-done=print]').disabled,
    d.querySelector('[data-sale-done=new]').disabled,!!document.querySelector('.pronto-feedback-success')];
  })()`),[1,true,'function','function',true,false,false]);

  const recovery=await js([
   '(async()=>{const t=window.__merchantTest;',
   'const waitFor=async selector=>{for(let i=0;i<70&&!document.querySelector(selector);i++)await new Promise(r=>setTimeout(r,30));};',
   'document.querySelector("[data-sale-done=new]").click();',
   'const search=document.querySelector("#shop-search");search.value="PR-000001";',
   'search.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));',
   't.sync();t.info();delete t.client.saleReceiptInfo;await new Promise(r=>setTimeout(r,30));',
   'if(document.querySelector(".pronto-sale-success-dialog")||document.querySelectorAll(".shop-cart-row").length!==1)throw Error("late response changed next sale");',
   'const submit=()=>{const pay=document.querySelector("[data-sale-pay]");if(pay.getClientRects().length)pay.click();const f=document.querySelector("#shop-sale-form");f.elements.cash_received.value="100";f.requestSubmit();};',
   't.outcome="stock";submit();await waitFor("#shop-checkout-feedback:not([hidden])");',
   'const rejected={pending:!!document.querySelector("[data-shop-check-sale]"),cash:document.querySelector("[name=cash_received]").value,',
   'feedback:document.querySelector("#shop-checkout-feedback").textContent,cart:document.querySelectorAll(".shop-cart-row").length};',
   't.outcome="lost_confirmation";submit();await waitFor(".pronto-sale-success-dialog[open]");',
   'const recovered={cash:document.querySelector(".pronto-sale-success-change")?.textContent,',
   'duplicate:!!document.querySelector(".pronto-sale-success-note"),cart:document.querySelectorAll(".shop-cart-row").length,calls:t.calls.length};',
   'document.querySelector("[data-sale-done=new]").click();',
   'const nextSearch=document.querySelector("#shop-search");nextSearch.value="PR-000001";',
   'nextSearch.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));',
   't.outcome="network";submit();await waitFor("[data-shop-check-sale]");',
   'const key=t.calls.at(-1).payload.idempotency_key;',
   'const blocked=document.querySelector("#shop-sale-form button[type=submit]").disabled;',
   'document.querySelector("[data-shop-check-sale]").click();',
   'await new Promise(r=>setTimeout(r,80));const checkDidNotWrite=t.calls.length===4;',
   't.lookups=0;t.client.saleReceiptInfo=async(a,b,id)=>{if(!t.lookups++)throw Error("network");return {id,created_at:"2026-12-19T22:30:00Z",total_cents:7000}};',
   't.outcome="success";document.querySelector("[data-shop-retry]").click();',
   'await waitFor(".pronto-sale-success-dialog[open]");',
   'await waitFor("[data-receipt-print-error]:not([hidden])");document.querySelector("[data-sale-done=print]").click();',
   'await waitFor(".pronto-sale-success-ref:not(:empty)");',
   'const reference=document.querySelector(".pronto-sale-success-ref").textContent;',
   'document.querySelector(".pronto-sale-success-dialog [data-sale-done=close]").click();',
   'return {rejected,recovered,blocked,checkDidNotWrite,sameKey:t.calls.at(-1).payload.idempotency_key===key,calls:t.calls.length,lookups:t.lookups,reference};})()'
  ].join(''));
  assert.deepEqual(recovery.rejected,{
   pending:false,cash:'100',feedback:'O stock mudou. Confira os artigos e ajuste as quantidades no carrinho.',cart:1
  });
  assert.match(recovery.recovered.cash,/30,00/);
  assert.deepEqual({...recovery.recovered,cash:undefined},{cash:undefined,duplicate:true,cart:0,calls:3});
  assert.equal(recovery.blocked,true);
  assert.equal(recovery.checkDidNotWrite,true);
  assert.equal(recovery.sameKey,true);
  assert.equal(recovery.calls,5);
  assert.equal(recovery.lookups,2);
  assert.match(recovery.reference,/^Referência: 2012/); // Maputo time, from the server

  const accessLocked=await js([
   '(async()=>{window.__merchantTest.staffAllowed=false;window.dispatchEvent(new Event("focus"));',
   'for(let i=0;i<40&&!document.body.textContent.includes("Acesso ao Pronto POS encerrado");i++)await new Promise(r=>setTimeout(r,20));',
   'return {locked:document.body.textContent.includes("Acesso ao Pronto POS encerrado"),',
   'search:!!document.querySelector("#shop-search"),customer:window.__customerStates.at(-1).phase};})()'
  ].join(''));
  assert.deepEqual(accessLocked,{locked:true,search:false,customer:'cleared'});

  // The same real Chrome page now checks PIN enrollment and lock/unlock.
  const pinMounted=await js([
   '(async()=>{const root=document.querySelector("#app");',
   'window.__pinChecks={pin:null,locked:false};',
   'const pinClient={',
   'async sessionPin(action,value){if(action==="status")return {configured:false};',
   'if(action==="create"){window.__pinChecks.pin=value;return {ok:true};}',
   'if(action==="verify"){const ok=value===window.__pinChecks.pin;if(ok)window.__pinChecks.locked=false;return {ok,reason:ok?null:"incorrect_pin",remaining_attempts:4};}',
   'return {ok:false};},',
   'lockScreen(){window.__pinChecks.locked=true;},async signOut(){}};',
   'const module=await import("/src/supabase-pin-lock.js");',
   'window.__gate=await module.mountProntoPinGate({root,client:pinClient,account:{userId:"11111111-1111-4111-8111-111111111111",email:"caixa@example.org"},',
   'open:()=>{root.innerHTML="<div id=protected-work>Venda em memória</div>";},onLogout:()=>{},idleMs:60000});',
   'return {title:document.querySelector("#pronto-pin-title")?.textContent,inert:root.inert};})()'
  ].join(''));
  assert.deepEqual(pinMounted,{title:'Criar PIN de 5 dígitos',inert:true});
  const enrolled=await js([
   '(async()=>{const form=document.querySelector("#pronto-pin-form");',
   'for(const name of ["new","confirm"]){const input=form.elements.namedItem(name);input.focus();',
   'if(input.type!=="password"||!document.querySelector(".pronto-pin-backdrop .pronto-number-pad"))throw Error("PIN keypad missing for "+name);',
   '["4","8","2","9","1","9","done"].forEach(window.__tapNumber);if(input.value!=="48291")throw Error("PIN length not preserved");}form.requestSubmit();',
   'for(let i=0;i<80&&!document.querySelector("#protected-work");i++)await new Promise(r=>setTimeout(r,20));',
   'const protectedNode=document.querySelector("#protected-work");window.__protectedNode=protectedNode;',
   'return {opened:!!protectedNode,toolbar:!!document.querySelector("[data-pin-lock]"),locked:window.__pinChecks.locked};})()'
  ].join(''));
  assert.deepEqual(enrolled,{opened:true,toolbar:true,locked:false});
  // The desktop PIN shortcuts must disappear on mobile without disabling the PIN gate.
  await debug.send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:2,mobile:true});
  const mobilePinControl=await js('getComputedStyle(document.querySelector(".pronto-pin-controls")).display');
  assert.equal(mobilePinControl,'none');
  await debug.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  const locked=await js([
   '(()=>{document.querySelector("[data-pin-lock]").click();',
   'return {inert:document.querySelector("#app").inert,overlay:!!document.querySelector(".pronto-pin-backdrop"),',
   'preserved:document.querySelector("#protected-work")===window.__protectedNode};})()'
  ].join(''));
  assert.deepEqual(locked,{inert:true,overlay:true,preserved:true});
  const unlocked=await js([
   '(async()=>{const form=document.querySelector("#pronto-pin-form");',
   'const screen=document.querySelector(".pronto-pin-backdrop");',
   'if(screen.querySelector(".pin-city-stats,[data-pin-kpi]"))throw Error("Locked screen exposes sales");',
   'const animations=[...screen.querySelectorAll(".pronto-pin-panel,.pronto-pin-keypad")].map(el=>getComputedStyle(el).animationName);',
   'if(!animations.length||animations.some(name=>name!=="none"))throw Error("Lock screen should be static");',
   'for(const digit of "48291")form.querySelector("[data-pin-key="+String.fromCharCode(34)+digit+String.fromCharCode(34)+"]").click();form.requestSubmit();',
   'for(let i=0;i<80&&document.querySelector(".pronto-pin-backdrop");i++)await new Promise(r=>setTimeout(r,20));',
   'return {inert:document.querySelector("#app").inert,overlay:!!document.querySelector(".pronto-pin-backdrop"),',
   'preserved:document.querySelector("#protected-work")===window.__protectedNode};})()'
  ].join(''));
  assert.deepEqual(unlocked,{inert:false,overlay:false,preserved:true});
  const backgroundLock=await js([
   '(()=>{Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});',
   'document.dispatchEvent(new Event("visibilitychange"));',
   'const result={locked:!!document.querySelector(".pronto-pin-backdrop"),inert:document.querySelector("#app").inert};',
   'delete document.hidden;return result;})()'
  ].join(''));
  assert.deepEqual(backgroundLock,{locked:true,inert:true});

 }finally{
  if(debug)debug.close();if(browser)browser.kill('SIGKILL');
  if(opened)await new Promise(ok=>srv.close(ok));
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
 }
});
