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
test('Chrome loads the local ECharts library, mounts and updates charts, and retains static fallback',{skip:!chrome,timeout:55000},async()=>{
 const server=createPreviewServer(process.cwd()),profile=await mkdtemp(join(tmpdir(),'pronto-charts-'));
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
  const result=await run(`(async()=>{
   const mod=await import('/src/operations-charts.js');
   const root=document.createElement('div');root.className='shop-layout';root.style.width='650px';document.body.append(root);
   const line={type:'line',labels:['01/12','02/12','03/12'],series:[{name:'Vendas',data:[10000,null,12000]}]};
   const bar={type:'bar',items:[{label:'Arroz',value:12000},{label:'Devolução',value:-1000}]};
   const pie={type:'donut',items:[{label:'M-Pesa',value:10000},{label:'Numerário',value:20000}]};
   const html=()=>mod.chartPanel('line',line,'<p>Alternativa</p>')+mod.chartPanel('bar',bar,'<p>Valores exactos</p>',{details:true})+mod.chartPanel('pie',pie,'<p>Alternativa</p>');
   root.innerHTML=html();
   const controller=mod.createOperationsCharts(root);await controller.sync();
   const mounts=[...root.querySelectorAll('.executive-chart-mount')],lib=globalThis.echarts;
   const result=[lib?.version==='6.1.0',root.querySelectorAll('.is-chart-ready').length===3,mounts.every(m=>!!m.querySelector('canvas')),lib.getInstanceByDom(mounts[0]).getOption().series[0].data[1]===null];
   const first=lib.getInstanceByDom(mounts[0]);line.series[0].data[0]=30000;root.innerHTML=html();await controller.sync();
   result.push(lib.getInstanceByDom(root.querySelector('.executive-chart-mount'))===first,first.getOption().series[0].data[0]===300);
   root.innerHTML='';await controller.sync();result.push(first.isDisposed());
   root.innerHTML=html();const fallback=mod.createOperationsCharts(root,{load:()=>Promise.reject(Error('offline'))});await fallback.sync();
   result.push(root.querySelector('details').open,root.querySelectorAll('.is-chart-ready').length===0);
   fallback.clear();root.remove();return result;
  })()`);
  assert.deepEqual(result,Array(9).fill(true));
 }finally{client?.close();proc?.kill('SIGKILL');if(ready)await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
