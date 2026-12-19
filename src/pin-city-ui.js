// PIN scene: dynamic, scoped aggregate values. Never invent sales figures.
// Data are held in RAM for the current authenticated session only.
import {MONEY,esc} from './supabase-shop-core.js';
// Runtime-only cache. No KPIs or business identifiers survive closing this tab.
let activeMetrics=null;
export function setPinKPIs(value){
 activeMetrics=value&&validatePinKPIs(value,value.userId)?value:null;
 return activeMetrics;
}
export function readPinKPIs(userId){
 return validatePinKPIs(activeMetrics,userId);
}
export function clearPinKPIs(userId){
 if(!userId||activeMetrics?.userId===userId)activeMetrics=null;
}
const fmtCount=n=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0}).format(n);
const positive=n=>Number.isSafeInteger(n)&&n>=0;
export function getPinKPIs({today,month,businessId,branchId,userId,shopName,role}={}){
 const daily=today?.totals,monthly=month?.totals;
 if(!positive(daily?.gross)||!positive(monthly?.gross)||!positive(daily?.salesCount)||!positive(monthly?.salesCount)||
 !/^[0-9a-f-]{36}$/i.test(String(businessId||''))||!/^[0-9a-f-]{36}$/i.test(String(userId||'')))
  return null;
 return Object.freeze({userId,businessId,branchId:String(branchId||''),
  shopName:String(shopName||'A sua loja').slice(0,80),role:String(role||''),
  todayCents:daily.gross,monthCents:monthly.gross,todayCount:daily.salesCount,monthCount:monthly.salesCount,
  day:String(today.start||'').slice(0,10),monthStart:String(month.start||'').slice(0,10),
  at:Date.now()});
}
export function validatePinKPIs(value,userId){
 const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(!value||value.userId!==userId||Date.now()-value.at>15*60*1000||value.at>Date.now()+30000||
  value.day!==localDay||value.monthStart!==localDay.slice(0,8)+'01'||
 !positive(value.todayCents)||!positive(value.monthCents)||!positive(value.todayCount)||!positive(value.monthCount)||
 !/^[0-9a-f-]{36}$/i.test(value.businessId))return null;
 return value;
}
export function pinCityBackdrop({metrics:m}={}){
 if(!m)return '';
 return '<aside class="pin-city-stats" aria-label="Vendas da loja">'+
  '<div>Vendas de hoje<strong data-pin-kpi="today">'+esc(MONEY(m.todayCents))+'</strong></div>'+
  '<div>Vendas deste mês<strong data-pin-kpi="month">'+esc(MONEY(m.monthCents))+'</strong></div>'+
  '<div>Transacções hoje<strong data-pin-kpi="todayCount">'+esc(fmtCount(m.todayCount))+'</strong></div><div>Transacções deste mês<strong data-pin-kpi="monthCount">'+esc(fmtCount(m.monthCount))+'</strong></div></aside>';
}
export function updatePinCityBackdrop(root,metrics){
 for(const [key,value] of Object.entries({
  today:metrics?MONEY(metrics.todayCents):'—',
  month:metrics?MONEY(metrics.monthCents):'—',
  todayCount:metrics?fmtCount(metrics.todayCount):'—',
  monthCount:metrics?fmtCount(metrics.monthCount):'—'
 })){
  const node=root?.querySelector('[data-pin-kpi="'+key+'"]');
  if(node)node.textContent=value;
 }
}
