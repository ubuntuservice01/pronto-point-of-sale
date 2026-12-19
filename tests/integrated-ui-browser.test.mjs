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
test('Integrated UI: viewport layout, named controls and rendering budget',{skip:!chrome,timeout:90000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-ui-qa-'));
 let proc,client,ready=false;
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));ready=true;
  const url='http://127.0.0.1:'+server.address().port+'/';
  const debugPort=await freePort();
  proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port='+debugPort,'--window-size=1440,900',url],{stdio:'ignore'});
  let endpoint;
  for(let i=0;i<95;i++){if(proc.exitCode!==null)throw Error('Chrome failed');try{const pages=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();endpoint=pages.find(x=>x.type==='page'&&x.webSocketDebuggerUrl)?.webSocketDebuggerUrl;if(endpoint)break;}catch{}await sleep(160);}
  assert.ok(endpoint);client=await connect(endpoint);
  const run=async expression=>{const d=await client.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(d.exceptionDetails)throw Error(JSON.stringify(d.exceptionDetails));return d.result.value;};
  await client.send('Page.navigate',{url});
  let onSite=false;for(let i=0;i<70;i++){try{onSite=await run('location.origin==='+JSON.stringify(new URL(url).origin)+' && document.readyState==="complete"');if(onSite)break;}catch{}await sleep(100);}assert.equal(onSite,true);
  await run(`(async()=>{
   const {renderShopScreen}=await import('/src/supabase-shop-ui.js');
   const {renderUbuntuAdminShell}=await import('/src/supabase-admin-ui.js');
   const {renderAdmin360Overview}=await import('/src/supabase-admin-360.js');
   const {normalizeReports}=await import('/src/supabase-reports-ui.js');
   const grant={id:'shop',name:'Empresa de teste',role:'owner',businessType:'general'};
   const products=Array.from({length:305},(_,i)=>({id:'p'+i,name:'Produto '+i,code:'SKU-'+i,category:'Geral',unit:'un',priceCents:1000,stock:10,minStock:2,active:true,revision:1}));
   const inventory={products,batches:[],movements:[],suggestions:[],today:'2026-12-03'};
   const credit={customers:[{id:'c',name:'Cliente Teste',active:true,creditLimit:10000}],debts:[],payments:[],sales:[]};
   const finance={suppliers:[{id:'s',name:'Fornecedor Teste',active:true}],purchases:[],expenses:[],schedules:[]};
   const report=normalizeReports({totals:{sales_count:1,gross_sales_cents:1000,net_sales_cents:1000,cogs_missing_lines:1},by_method:[],by_seller:[],by_product:[],by_branch:[],expenses_by_category:[],start:'2026-12-01',end:'2026-12-03',branch_id:'branch'});
   const staffManagement={staff:[{id:'staff',name:'Operador',email:'teste@example.org',role:'cashier',active:true,allowedNow:true,branchIds:null,scheduleEnabled:false,startTime:'07:00',endTime:'19:00',weekdays:[1,2,3,4,5],manualMode:'auto'}]};
   const opts={account:{userId:'user',email:'dono@example.org'},grants:[grant],grant,branches:[{id:'branch',name:'Principal'}],branchId:'branch',data:{products,sessions:[],sales:[]},cashState:{policy:{openingRequired:false,blindClose:false},sessions:[]},cart:[],method:'cash',discount:'0',query:'',feedback:'',pending:null,inventory,selectedProductId:'p0',credit,selectedCustomerId:'c',finance,supplierId:'s',report,staffManagement};
   window.qaRender=view=>{
    const t=performance.now();const root=document.createElement('div');root.id='app';
    if(view==='admin'){root.innerHTML=renderUbuntuAdminShell({email:'admin@example.org'});root.querySelector('#pronto-admin-content').innerHTML=renderAdmin360Overview({businesses:[],plans:[]});}
    else root.innerHTML=renderShopScreen({...opts,view:view==='detail'?'inventory':view,selectedProductId:view==='detail'?'p0':'',settingsSection:'seguranca'});
    document.body.replaceChildren(root);const height=document.body.offsetHeight;
    return {ms:performance.now()-t,height};
   };return true;
  })()`);
  const views=['sell','customers','debts','inventory','detail','suppliers','purchases','expenses','reports','team','settings','tax_authority','admin'];
  for(const width of [1440,1024,768,390,320]){
   await client.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<681});
   for(const view of views){
    const result=await run(`(()=>{const p=window.qaRender(${JSON.stringify(view)});const els=[...document.querySelectorAll('button,input,select,textarea')].filter(e=>e.getClientRects().length&&e.type!=='hidden');const main=document.querySelector('.shop-main,.pronto-admin-main');const target=document.querySelector('[data-inventory-select]');return {...p,viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,main:!!main,controls:els.length,emptyButtons:els.filter(e=>e.tagName==='BUTTON'&&!e.textContent.trim()&&!e.getAttribute('aria-label')&&!e.title).length,rows:document.querySelectorAll('.ui-catalog tbody tr').length,touch:target?.getBoundingClientRect().height||null};})()`);
    console.log(JSON.stringify({width,view,...result}));
    assert.equal(result.main,true,view);assert.ok(result.controls>0,view);
    assert.ok(result.ms<1500,'Render budget exceeded: '+JSON.stringify({view,width,...result}));
    if(view==='inventory'){assert.equal(result.rows,12);assert.ok(result.touch>=44,'Stock touch target');}
    if(view==='tax_authority'){
     const check=await run(`(async()=>{
      const {mountTaxAuthority}=await import('/src/tax-authority.js');
      mountTaxAuthority(document.querySelector('#app'),{client:{},business:'shop',isCurrent:()=>true});
      const box=document.querySelector('[data-tax-authority]');
      const heading=box.querySelector('[data-tax-process] h3');
      const headings=[...document.querySelectorAll('.shop-main h2')].map(h=>h.textContent.trim());
      const fits=heading.clientHeight<60&&box.scrollWidth<=box.clientWidth+1;
      box.querySelector('[data-tax-open]').click();
      const office=box.querySelector('[name=office]');office.value='Lichinga';
      const step=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
      step('ArrowRight');
      const docs=box.querySelector('#tax-panel-documents').offsetHeight>0;
      step('ArrowLeft');
      return {headings,fits,docs,form:office.offsetHeight>0&&box.querySelector('[name=office]').value==='Lichinga',
       visible:box.querySelectorAll('[role=tabpanel]:not([hidden])').length};
     })()`);
     assert.deepEqual(check,{headings:['Autoridade Tributária'],fits:true,docs:true,form:true,visible:1});
    }
    if(view==='settings'||view==='admin')assert.equal(result.emptyButtons,0,'Unnamed button: '+view);
    assert.ok(result.documentWidth<=result.viewport+2,'Horizontal overflow: '+JSON.stringify({view,width,...result}));
   }
  }
 }finally{client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
