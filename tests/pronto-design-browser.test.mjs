import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {createPreviewServer} from '../scripts/dev.mjs';

const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser']
 .find(cmd=>spawnSync('which',[cmd],{stdio:'ignore'}).status===0);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){
 const s=createServer();await new Promise((ok,bad)=>s.once('error',bad).listen(0,'127.0.0.1',ok));
 const p=s.address().port;await new Promise(ok=>s.close(ok));return p;
}
async function connect(url){
 const ws=new WebSocket(url);
 await new Promise((ok,bad)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',bad,{once:true});});
 let next=0;const calls=new Map();
 ws.addEventListener('message',evt=>{
  const data=JSON.parse(evt.data);
  if(!data.id)return;
  const p=calls.get(data.id);
  if(p){calls.delete(data.id);data.error?p.reject(Error(JSON.stringify(data.error))):p.resolve(data.result);}
 });
 return {
  send(method,params={}){return new Promise((resolve,reject)=>{
   const id=++next;calls.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));
  });},close(){ws.close();}
 };
}
test('Universal design tokens render consistently in desktop and mobile workspaces',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-design-'));
 let proc,client,ready=false;
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));ready=true;
  const url='http://127.0.0.1:'+server.address().port+'/';
  const debugPort=await freePort();
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+debugPort,'--window-size=1280,900',url],{stdio:'ignore'});
  let endpoint;
  for(let i=0;i<95;i++){
   if(proc.exitCode!==null)throw Error('Chrome failed');
   try{const pages=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();endpoint=pages.find(x=>x.type==='page'&&x.webSocketDebuggerUrl)?.webSocketDebuggerUrl;if(endpoint)break;}catch{}
   await sleep(160);
  }
  assert.ok(endpoint);
  client=await connect(endpoint);
  const run=async expression=>{const d=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(d.exceptionDetails)throw Error(JSON.stringify(d.exceptionDetails));return d.result.value;};
  await client.send('Page.navigate',{url});
  let onSite=false;
  for(let i=0;i<70;i++){try{onSite=await run('location.origin==='+JSON.stringify(new URL(url).origin)+' && document.readyState==="complete"');if(onSite)break;}catch{}await sleep(100);}
  assert.equal(onSite,true);
  await run(`(async()=>{
   for(let i=0;i<100&&!document.querySelector('#app .workspace');i++)await new Promise(r=>setTimeout(r,20));
   const container=document.createElement('div');container.id='app';
   const root=document.createElement('div');root.className='shop-layout';root.dataset.shopAppearance='true';root.style.setProperty('--shop-brand-primary','#301080');root.style.setProperty('--shop-brand-on-primary','#ffffff');
   root.innerHTML='<main class="shop-main"><section class="shop-box" id="card"><h3>Mesas e pedidos</h3><form><button type="submit">Adicionar mesa</button></form><button type="button" class="pronto-button" data-variant="primary">Guardar</button></section></main>';
   container.append(root);document.body.replaceChildren(container);return true;
  })()`);
  for(const [width,padding,title] of [[1280,'20px','16px'],[390,'16px','16px']]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<681});await sleep(100);
   const result=await run(`(()=>{const root=document.querySelector('.shop-layout'),card=document.querySelector('#card'),css=getComputedStyle(card),button=card.querySelector('form button'),brand=card.querySelector('.pronto-button');return {radius:css.borderRadius,padding:css.paddingTop,background:css.backgroundColor,shadow:css.boxShadow!=='none',title:getComputedStyle(card.querySelector('h3')).fontSize,control:button.getBoundingClientRect().height>=44,brand:getComputedStyle(brand).backgroundColor,page:getComputedStyle(root).backgroundColor,pattern:getComputedStyle(root).backgroundImage};})()`);
   assert.deepEqual(result,{radius:'8px',padding,background:'rgb(250, 251, 250)',shadow:false,title,control:true,brand:'rgb(48, 16, 128)',page:'rgb(244, 245, 245)',pattern:'none'});
  }
 }finally{client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
