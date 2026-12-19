// Locally bundled Apache ECharts. No runtime CDN, remote analytics, or new data queries.
import {esc,MONEY} from './supabase-shop-core.js';
const valid=n=>typeof n==='number'&&Number.isFinite(n);
const values=n=>valid(n)?n/100:null;
const format=n=>valid(n)?MONEY(Math.round(n*100)):'Indisponível';
const palette=['#006c55','#657572','#97afa7','#324b46','#527e71','#aebeb9','#5e8f83','#80918d'];
const cleanLabel=s=>String(s??'').replace(/[{}]/g,'').slice(0,120);
export function chartPanel(key,spec,fallback,{details=false}={}){
 if(!spec)return fallback;
 return '<div class="executive-chart-enhance" data-operations-chart="'+esc(key)+'" data-chart-spec="'+esc(JSON.stringify(spec))+'"><div class="executive-chart-mount'+(spec.type==='spark'?' executive-spark':'')+'" hidden aria-hidden="true"></div>'+
 (details?'<details class="executive-chart-fallback executive-chart-data" open><summary>Ver valores exactos</summary>'+fallback+'</details>':'<div class="executive-chart-fallback">'+fallback+'</div>')+'</div>';
}
export function buildChartOption(spec,{reducedMotion=false,dark=false}={}){
 const muted=dark?'#b1bfbb':'#52615e',text=dark?'#e4ebe8':'#192523',line=dark?'#384542':'#d8dfdc';
 const common={animation:!reducedMotion,animationDuration:150,animationDurationUpdate:150,textStyle:{fontFamily:'DM Sans, system-ui, sans-serif',color:muted,fontSize:12},color:palette,backgroundColor:'transparent',
  tooltip:{trigger:'axis',renderMode:'richText',confine:true,backgroundColor:dark?'#1b2321':'#fafbfa',borderColor:line,textStyle:{color:text,fontSize:12},valueFormatter:format},aria:{enabled:true}};
 const axis={axisLine:{show:false},axisTick:{show:false},axisLabel:{color:muted,fontSize:12},splitLine:{show:true,lineStyle:{color:line,type:'dashed'}}};
 if(spec.type==='line'||spec.type==='spark'){
  const spark=spec.type==='spark';
  const series=spec.series.map((s,i)=>{const color=/^#[0-9a-f]{6}$/i.test(s.color||'')?s.color:palette[i%palette.length];return {id:'line-'+i,name:cleanLabel(s.name),type:'line',data:s.data.map(values),smooth:0.3,smoothMonotone:'x',connectNulls:false,symbol:'circle',symbolSize:spark?0:6,showSymbol:!spark,lineStyle:{width:spark?2:3,color},itemStyle:{color},emphasis:{focus:'series'}};});
  return {...common,grid:spark?{left:1,right:1,top:4,bottom:4}:{left:12,right:18,top:46,bottom:22,containLabel:true},legend:spark?undefined:{top:4,left:8,icon:'roundRect',itemWidth:13,itemHeight:7,textStyle:{color:'#43545f'}},
   tooltip:{...common.tooltip,show:!spark,axisPointer:{type:'line',lineStyle:{color:'#9aacb5',type:'dashed'}}},
   xAxis:{...axis,type:'category',boundaryGap:spec.labels.length===1,data:spec.labels.map(cleanLabel),show:!spark,splitLine:{show:false}},yAxis:{...axis,type:'value',show:!spark,axisLabel:{...axis.axisLabel,formatter:n=>new Intl.NumberFormat('pt-MZ',{notation:'compact',maximumFractionDigits:1}).format(n)}},series};
 }
 if(spec.type==='donut'){
  return {...common,tooltip:{...common.tooltip,trigger:'item'},legend:{show:false},
   graphic:[{type:'text',left:'center',top:'43%',style:{text:'Total recebido',fill:muted,fontSize:12}},{type:'text',left:'center',top:'51%',style:{text:format(spec.items.reduce((n,p)=>n+values(p.value),0)),fill:text,fontSize:17,fontWeight:700}}],
   series:[{name:'Recebimentos',type:'pie',radius:['61%','84%'],center:['50%','50%'],avoidLabelOverlap:true,padAngle:3,label:{show:false},labelLine:{show:false},itemStyle:{borderRadius:7,borderColor:dark?'#1b2321':'#fafbfa',borderWidth:2},emphasis:{scale:true,scaleSize:6},data:spec.items.map((p,i)=>({name:cleanLabel(p.label),value:values(p.value),itemStyle:{color:/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:palette[i%palette.length]}}))}]};
 }
 if(spec.type==='bar'){
  const items=spec.items.filter(p=>valid(p.value)).slice().reverse();
  return {...common,grid:{left:8,right:38,top:12,bottom:15,containLabel:true},tooltip:{...common.tooltip,trigger:'item'},xAxis:{...axis,type:'value',axisLabel:{...axis.axisLabel,formatter:n=>new Intl.NumberFormat('pt-MZ',{notation:'compact',maximumFractionDigits:1}).format(n)}},yAxis:{...axis,type:'category',data:items.map(p=>cleanLabel(p.label)),axisLabel:{...axis.axisLabel,width:118,overflow:'truncate'},splitLine:{show:false}},series:[{name:'Montante',type:'bar',barMaxWidth:24,data:items.map(p=>({value:values(p.value),itemStyle:{color:p.value<0?'#ae3645':p.tone==='expense'?muted:dark?'#70cfb3':'#006c55',borderRadius:p.value<0?[5,0,0,5]:[0,5,5,0]}})),emphasis:{focus:'self'}}]};
 }
 throw Error('unknown_chart_type');
}
let pendingLibrary;
export function loadOperationsChartLibrary(){
 if(globalThis.echarts?.version==='6.1.0')return Promise.resolve(globalThis.echarts);
 if(!pendingLibrary)pendingLibrary=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=new URL('../vendor/echarts.common.min.js',import.meta.url).href;
  script.async=true;
  script.onload=()=>globalThis.echarts?.version==='6.1.0'?resolve(globalThis.echarts):(script.remove(),reject(Error('chart_version')));
  script.onerror=()=>{script.remove();reject(Error('chart_load'));};
  document.head.append(script);
 }).catch(error=>{pendingLibrary=null;throw error;});
 return pendingLibrary;
}
// Scope is the existing merchant dashboard root; retain instances between result refreshes,
// release them on navigation/lock/logout, and never mount a stale async response.
export function createOperationsCharts(root,{load=loadOperationsChartLibrary}={}){
 let revision=0;
 const active=new Map();
 const dispose=entry=>{entry.observer?.disconnect();entry.chart.dispose();entry.mount.remove();};
 const clear=()=>{revision++;for(const entry of active.values())dispose(entry);active.clear();};
 const sync=async()=>{
  const current=++revision;
  const panels=[...root.querySelectorAll('[data-operations-chart]')];
  const keys=new Set(panels.map(p=>p.dataset.operationsChart));
  for(const [key,entry] of active)if(!keys.has(key)){dispose(entry);active.delete(key);}
  if(!panels.length)return;
  let library;try{library=await load();}catch{if(current===revision)clear();return;}
  if(current!==revision)return;
  for(const panel of panels){
   if(!root.contains(panel))continue;
   const key=panel.dataset.operationsChart,serialized=panel.dataset.chartSpec;
   let entry=active.get(key);
   try{
    const spec=JSON.parse(serialized);
    const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
    const slot=panel.querySelector('.executive-chart-mount');
    if(!slot)continue;
    if(entry&&entry.mount!==slot){slot.replaceWith(entry.mount);}
    if(!entry){
     slot.hidden=false;
     const chart=library.init(slot,null,{renderer:'canvas'});
     const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(slot.isConnected&&slot.clientWidth>0)chart.resize();}):null;
     observer?.observe(slot);
     entry={chart,mount:slot,observer,serialized:null};active.set(key,entry);
    }
    const dark=root.ownerDocument?.documentElement?.dataset?.theme==='dark';
    if(entry.serialized!==serialized||entry.reducedMotion!==reducedMotion||entry.dark!==dark){
     entry.dark=dark;
     entry.chart.setOption(buildChartOption(spec,{reducedMotion,dark}),{notMerge:false,replaceMerge:['series']});entry.serialized=serialized;entry.reducedMotion=reducedMotion;
    }
    entry.chart.resize();panel.classList.add('is-chart-ready');
    const fallback=panel.querySelector('details.executive-chart-fallback');
    if(fallback&&!fallback.dataset.initialized){fallback.open=entry.fallbackOpen??false;fallback.dataset.initialized='true';fallback.addEventListener('toggle',()=>{entry.fallbackOpen=fallback.open;});}
   }catch{
    if(entry){dispose(entry);active.delete(key);}else{const slot=panel.querySelector('.executive-chart-mount');if(slot){library.dispose(slot);slot.hidden=true;}}
    panel.classList.remove('is-chart-ready');
    const fallback=panel.querySelector('details.executive-chart-fallback');if(fallback)fallback.open=true;
   }
  }
 };
 return {sync,clear};
}
