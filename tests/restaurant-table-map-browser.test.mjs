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
test('Restaurant map renders a selected service without horizontal overflow',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-restaurant-map-'));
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
   const grant={id:'shop',name:'Restaurante Teste',role:'owner',businessType:'restaurant'};
   const tables=Array.from({length:12},(_,i)=>({id:'t'+i,name:'Mesa '+(i+1),occupied:i===0}));
   const tabs=[{id:'tab1',label:'Mesa 1',state:'open',opened_at:'2026-12-03T08:00:00Z',bill_requested_at:'2026-12-03T09:00:00Z',total_cents:12000,items:[{id:'item',product_name:'Prato',quantity:1,unit:'un',counter_status:'delivered',added_at:'2026-12-03T08:00:00Z'}]}];
   const root=document.createElement('div');
   root.innerHTML=renderShopScreen({account:{userId:'user',email:'dono@exemplo.co.mz'},grants:[grant],grant,branches:[{id:'branch',name:'Principal'}],branchId:'branch',data:{products:[],sessions:[],sales:[]},cashState:{policy:{openingRequired:false,blindClose:false},sessions:[]},cart:[],view:'restaurant',method:'cash',discount:'0',query:'',feedback:'',pending:null,restaurant:{tables,tabs},restaurantSelection:'table:t0'});
   document.body.replaceChildren(root);return true;
  })()`);
  for(const width of [1440,390]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<681});await sleep(100);
   const result=await run(`(()=>{const map=document.querySelector('.restaurant-map-card').getBoundingClientRect(),panel=document.querySelector('.restaurant-detail-panel').getBoundingClientRect(),tiles=document.querySelectorAll('.restaurant-table-tile');return {count:tiles.length,selected:tiles[0].getAttribute('aria-pressed'),state:tiles[0].dataset.state,charge:!!document.querySelector('.restaurant-detail-panel [data-shop-form="restaurant_tab_pay"]'),sideBySide:panel.left>=map.right-1,stacked:panel.top>=map.bottom-1,overflow:document.documentElement.scrollWidth>innerWidth+1};})()`);
   assert.equal(result.count,12);assert.equal(result.selected,'true');assert.equal(result.state,'bill');assert.equal(result.charge,true);assert.equal(result.overflow,false,JSON.stringify({width,...result}));assert.equal(width>900?result.sideBySide:result.stacked,true);
  }
 }finally{client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
