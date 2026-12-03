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
test('Fixed merchant header stays on screen at desktop and mobile widths without covering the toolbar',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-header-'));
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
   const {renderShopScreen}=await import('/src/supabase-shop-ui.js');
   const grant={id:'shop',name:'Mercearia Teste',role:'owner'};
   const root=document.createElement('div');root.id='header-fixture';
   root.innerHTML=renderShopScreen({account:{userId:'user',email:'dono@exemplo.co.mz'},grants:[grant],grant,branches:[{id:'branch',name:'Filial Principal'}],branchId:'branch',data:{products:[],sessions:[],sales:[]},cart:[],view:'cash',method:'cash',discount:'0',query:'',feedback:'',pending:null});
   document.body.replaceChildren(root);
   root.querySelector('.shop-main').style.minHeight='2200px';
   const slot=root.querySelector('[data-shop-fullscreen]');
   slot.innerHTML='<button type="button" class="pronto-fullscreen-toggle" aria-label="Ecrã inteiro">⛶</button>';
   return true;
  })()`);
  for(const width of [1280,768,390,320]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<681});
   await sleep(120);
   const result=await run(`(()=>{
    window.scrollTo(0,0);
    const shell=document.querySelector('.shop-layout'),header=shell.querySelector('.shop-header'),toolbar=shell.querySelector('.shop-toolbar'),sidebar=shell.querySelector('.shop-sidebar');
    const h=header.getBoundingClientRect();
    const checks=[getComputedStyle(header).position==='fixed',h.top>=5&&h.top<=10,h.left>=5&&h.right<=document.documentElement.clientWidth-5,toolbar.getBoundingClientRect().top>=h.bottom-1];
    if(innerWidth>830)checks.push(sidebar.getBoundingClientRect().top>=h.bottom&&sidebar.getBoundingClientRect().top-h.bottom<=10);
    else {shell.classList.add('shop-menu-open');checks.push(getComputedStyle(sidebar).visibility==='visible'&&Number(getComputedStyle(sidebar).zIndex)>Number(getComputedStyle(header).zIndex));shell.classList.remove('shop-menu-open');}
    const profile=shell.querySelector('.shop-profile-menu');profile.open=true;
    const pop=profile.querySelector('.shop-profile-popover').getBoundingClientRect();
    checks.push(pop.left>=-1&&pop.right<=innerWidth+1);profile.open=false;
    const actions=shell.querySelector('.shop-header-actions').getBoundingClientRect();
    checks.push(actions.right<=innerWidth+1);
    window.scrollTo(0,500);
    checks.push(scrollY>0,Math.abs(header.getBoundingClientRect().top-h.top)<1);
    return checks;
   })()`);
   assert.deepEqual(result,Array(9).fill(true),'header at '+width+'px');
  }
 }finally{client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
