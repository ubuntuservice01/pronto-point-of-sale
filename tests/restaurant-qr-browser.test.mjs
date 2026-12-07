import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {createPreviewServer} from '../scripts/dev.mjs';

const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(cmd=>spawnSync('which',[cmd],{stdio:'ignore'}).status===0);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function freePort(){const server=createServer();await new Promise((ok,bad)=>server.once('error',bad).listen(0,'127.0.0.1',ok));const port=server.address().port;await new Promise(ok=>server.close(ok));return port;}
async function connect(url){
 const ws=new WebSocket(url);await new Promise((ok,bad)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',bad,{once:true});});
 let next=0;const calls=new Map();
 ws.addEventListener('message',event=>{const data=JSON.parse(event.data);if(!data.id)return;const call=calls.get(data.id);if(call){calls.delete(data.id);data.error?call.reject(Error(JSON.stringify(data.error))):call.resolve(data.result);}});
 return {send(method,params={}){return new Promise((resolve,reject)=>{const id=++next;calls.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});},close(){ws.close();}};
}

test('QR PNG decodes to the exact table URL; batch print and mobile counter controls work',{skip:!chrome,timeout:60000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-restaurant-qr-'));
 let proc,client,printClient,ready=false;
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));ready=true;
  const url='http://127.0.0.1:'+server.address().port+'/',debugPort=await freePort();
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-popup-blocking','--user-data-dir='+profile,'--remote-debugging-port='+debugPort,'--window-size=1280,900',url],{stdio:'ignore'});
  let endpoint;
  for(let i=0;i<95;i++){if(proc.exitCode!==null)throw Error('Chrome failed');try{const pages=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();endpoint=pages.find(page=>page.type==='page'&&page.webSocketDebuggerUrl)?.webSocketDebuggerUrl;if(endpoint)break;}catch{}await sleep(160);}
  assert.ok(endpoint);client=await connect(endpoint);
  const run=async expression=>{const data=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(data.exceptionDetails)throw Error(JSON.stringify(data.exceptionDetails));return data.result.value;};
  let loaded=false;
  for(let i=0;i<80;i++){try{loaded=await run('location.origin==='+JSON.stringify(new URL(url).origin)+' && document.readyState==="complete"');if(loaded)break;}catch{}await sleep(100);}
  assert.equal(loaded,true);
  const qrResult=await run(`(async()=>{
   const qr=await import('/src/restaurant-qr.js');
   const table={table_id:'f0761224-4636-4071-b2de-b7ef1cae4387',table_name:'Mesa 1',slug:'ac7ed418-33d4-470f-bd7b-17175b7b3c77',active:true};
   const svg=await qr.createRestaurantQrSvg(qr.restaurantQrUrl(table.slug),{size:768});
   const rects=[...svg.querySelectorAll('rect')].slice(1),quiet=Math.min(...rects.map(rect=>Number(rect.getAttribute('x')))),module=Number(rects[0].getAttribute('width'));
   const blob=await qr.createRestaurantQrPngBlob({table,businessName:'Restaurante Teste',branchName:'Principal'});
   const blobUrl=URL.createObjectURL(blob),image=new Image();image.src=blobUrl;await image.decode();
   const result=await new ZXingBrowser.BrowserQRCodeReader().decodeFromImageElement(image);URL.revokeObjectURL(blobUrl);
   const tables=Array.from({length:5},(_,i)=>({...table,table_id:'table-'+i,table_name:'Mesa '+(i+1),slug:table.slug.slice(0,-1)+i}));
   const printed=await qr.printRestaurantQrs({tables,businessName:'Restaurante Teste',branchName:'Principal',autoPrint:false});
   const printDoc=printed.window.document;let printCount=0;printed.window.print=()=>{printCount++;};printDoc.querySelector('button').click();
   const printInfo={count:printed.count,svgs:printDoc.querySelectorAll('svg').length,cards:printDoc.querySelectorAll('.qr-print-card').length,ready:!printDoc.querySelector('button').disabled,printCount,csp:printDoc.querySelector('meta[http-equiv="Content-Security-Policy"]').content,scripts:printDoc.scripts.length};
   globalThis.qrPrintWindow=printed.window;
   return {decoded:result.getText(),width:image.width,height:image.height,type:blob.type,bytes:blob.size,quietModules:quiet/module,...printInfo};
  })()`);
  assert.equal(qrResult.decoded,'https://pronto-pos-ubuntu.lovable.app/mesa/index.html?mesa=ac7ed418-33d4-470f-bd7b-17175b7b3c77');
  assert.equal(qrResult.type,'image/png');assert.equal(qrResult.width,1400);assert.equal(qrResult.height,1800);assert.ok(qrResult.bytes>1000);assert.ok(qrResult.quietModules>=4);
  assert.equal(qrResult.cards,5);assert.equal(qrResult.svgs,5);assert.equal(qrResult.count,5);assert.equal(qrResult.ready,true);assert.equal(qrResult.printCount,1);assert.equal(qrResult.scripts,0);assert.match(qrResult.csp,/default-src 'none'/);
  const pages=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json(),printPage=pages.find(page=>page.type==='page'&&page.url==='about:blank');
  assert.ok(printPage?.webSocketDebuggerUrl);printClient=await connect(printPage.webSocketDebuggerUrl);
  const pdf=await printClient.send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
  const bytes=Buffer.from(pdf.data,'base64');assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  assert.equal((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2,'Five QR labels fit on two A4 pages');
  printClient.close();printClient=null;await run('globalThis.qrPrintWindow.close();delete globalThis.qrPrintWindow;true');
  await run(`(async()=>{
   const {renderRestaurantGuestAdmin}=await import('/src/restaurant-guest-admin-ui.js');
   const style=document.createElement('link');style.rel='stylesheet';style.href='/src/restaurant-guest-admin.css';document.head.append(style);await new Promise((ok,bad)=>{style.onload=ok;style.onerror=bad;});
   const root=document.createElement('div');root.className='shop-layout';root.innerHTML='<main class="shop-main">'+renderRestaurantGuestAdmin({role:'owner',premiumActive:true,qr:{business_name:'Restaurante Teste',branch_name:'Principal',tables:[{table_id:'table1',table_name:'Mesa 1',slug:'ac7ed418-33d4-470f-bd7b-17175b7b3c77',active:true}]},queue:{sessions:[{id:'request1',table_id:'table1',table_name:'Mesa 1',reference:'ABCD-1234',status:'pending',created_at:'2026-12-07T10:00:00Z',expires_at:'2026-12-07T10:05:00Z',revision:0,device:'Safari · iOS'}]}})+'</main>';
   document.body.replaceChildren(root);
  })()`);
  for(const width of [1280,390]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});await sleep(100);
   const rendered=await run(`(()=>{const form=document.querySelector('[data-guest-form="decide"]'),check=form.querySelector('[name="confirmed"]'),heading=document.querySelector('.restaurant-guest-heading').getBoundingClientRect(),summary=document.querySelector('.restaurant-guest-summary').getBoundingClientRect();check.checked=false;const initiallyValid=form.checkValidity();check.checked=true;return {overflow:document.documentElement.scrollWidth>innerWidth+1,headingOverlaps:summary.top<heading.bottom,initiallyValid,confirmedValid:form.checkValidity(),smallButton:[...document.querySelectorAll('[data-guest-action]')].some(button=>button.getBoundingClientRect().height<44),privateCredentials:document.body.textContent.includes('p_secret')};})()`);
   assert.equal(rendered.overflow,false,JSON.stringify({width,...rendered}));assert.equal(rendered.headingOverlaps,false);assert.equal(rendered.initiallyValid,false);assert.equal(rendered.confirmedValid,true);assert.equal(rendered.smallButton,false);assert.equal(rendered.privateCredentials,false);
  }
 }finally{printClient?.close();client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
