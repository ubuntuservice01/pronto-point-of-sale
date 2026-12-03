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
test('Compact cashier checkout keeps total, payment methods and conclusion in viewport',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-compact-checkout-'));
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
  for(const [width,height] of [[1640,900],[1280,800],[1280,720]]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   for(const method of ['cash','mpesa','mixed','credit']){
    await run(`(async()=>{
     const {renderShopScreen}=await import('/src/supabase-shop-ui.js');
     const grant={id:'shop',name:'Mercearia Teste',role:'owner'};
     const products=Array.from({length:12},(_,i)=>({id:'p'+i,name:'Produto '+i,code:'100'+i,category:'Geral',unit:'un',stock:30,minStock:0,priceCents:10000}));
     const root=document.createElement('div');
     root.innerHTML=renderShopScreen({account:{userId:'user',email:'dono@exemplo.co.mz'},grants:[grant],grant,branches:[{id:'branch',name:'Filial Principal'}],branchId:'branch',data:{products,sessions:[],sales:[]},cashState:{policy:{openingRequired:false,blindClose:false},sessions:[]},cart:products.map(p=>({productId:p.id,quantity:1})),view:'sell',method:${JSON.stringify(method)},discount:'0',query:'',feedback:'',pending:null,cashierMode:true,credit:{customers:[{id:'c1',name:'Cliente',active:true,creditLimit:200000}],debts:[],today:'2026-12-03'}});
     document.body.replaceChildren(root);
     document.querySelector('#shop-checkout-panel').scrollIntoView({block:'start'});
     return true;
    })()`);
    await sleep(70);
    const result=await run(`(()=>{
     const panel=document.querySelector('#shop-checkout-panel'),head=document.querySelector('.shop-header').getBoundingClientRect(),form=document.querySelector('#shop-sale-form'),list=panel.querySelector('.shop-cart-list');
     const rect=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom}};
     const total=rect(panel.querySelector('.shop-total')),payment=rect(panel.querySelector('.shop-methods')),submit=rect(form.querySelector('.shop-submit'));
     return {total,payment,submit,header:head.bottom,height:innerHeight,cartScroll:list.scrollHeight>list.clientHeight,button:!form.querySelector('.shop-submit').disabled,formCount:document.querySelectorAll('#shop-sale-form').length};
    })()`);
    assert.ok(result.total.top>=result.header-1&&result.payment.top>=result.header-1&&result.submit.bottom<=height-1,JSON.stringify({width,height,method,...result}));
    assert.equal(result.cartScroll,true);assert.equal(result.button,true);assert.equal(result.formCount,1);
   }
  }
 }finally{client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
