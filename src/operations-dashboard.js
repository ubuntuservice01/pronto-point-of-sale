import {displayDay,skeleton} from './ui/workspace.js';
import {esc,MONEY} from './supabase-shop-core.js';
import {showBusinessMenuItem} from './business-modules.js';
import {icon} from './icons.js';
import {chartPanel} from './operations-charts.js';
import {reportProfitAvailable} from './supabase-reports-ui.js';

const operationsCategories=[
 ['all','Todos os tipos'],['sales','Vendas e devoluções'],['cash','Caixa e turnos'],
 ['stock','Stock'],['finance','Compras, despesas e dívidas'],['restaurant','Mesas e pedidos']
];

const titles={
 sale:'Venda registada',return:'Devolução',legacy_return:'Devolução',
 cash_open:'Caixa aberto',cash_close_requested:'Fecho de caixa solicitado',cash_close:'Caixa fechado',
 cash_in:'Entrada de caixa',cash_out:'Saída de caixa',shift_submitted:'Passagem de turno registada',
 shift_received:'Passagem de turno confirmada',transfer_sent:'Transferência enviada',
 transfer_received:'Transferência recebida',transfer_cancelled:'Transferência cancelada',
 restock_requested:'Reposição pedida',restock_approved:'Reposição aprovada',restock_rejected:'Reposição recusada',stock_usage_reported:'Perda ou saída interna registada',
 stock_usage_approved:'Ocorrência de stock aprovada',stock_usage_rejected:'Ocorrência de stock recusada',
 stock_adjusted:'Ajuste de stock',purchase:'Compra registada',expense:'Despesa registada',
 debt_payment:'Pagamento de dívida',table_open:'Atendimento aberto',bill_requested:'Conta pedida',
 table_paid:'Atendimento pago',table_cancelled:'Atendimento cancelado',order_sent:'Pedido registado',
 order_preparing:'Preparação iniciada',order_ready:'Pedido pronto',order_delivered:'Pedido entregue',
 order_cancelled:'Pedido cancelado'
};

const pendingCards=[
 ['cash_open','Caixas abertos','cash'],
 ['shift_pending','Passagens de turno por confirmar','shift_handover'],
 ['transfers','Transferências em trânsito','transfers'],
 ['restock','Pedidos de reposição por decidir','restock'],
 ['stock_reviews','Ocorrências de stock por rever','stock_usage'],
 ['kitchen','Pedidos por preparar ou em preparação','kitchen'],
 ['bills','Contas por cobrar','restaurant'],
 ['counter','Entregas ou cancelamentos por tratar','counter']
];
const dateTime=new Intl.DateTimeFormat('pt-MZ',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Maputo'});
const attr=(name,value)=>' '+name+'="'+esc(value)+'"';


const paymentNames={cash:'Numerário',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência',bank:'Banco',card:'Cartão'};
const paymentColors=['#006c55','#657572','#97afa7','#324b46','#527e71','#aebeb9'];
const validAmount=value=>typeof value==='number'&&Number.isFinite(value);
const money=value=>validAmount(value)?MONEY(value):'Indisponível';
const numeric=value=>Number.isFinite(value)?new Intl.NumberFormat('pt-MZ').format(value):'Indisponível';
const DAY=86400000;
const isoDay=ms=>new Date(ms).toISOString().slice(0,10);
const dayValue=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s))&&isoDay(Date.parse(s))===s?Date.parse(s):NaN;
export function operationsPeriod(preset,today){
 const end=dayValue(today);if(!Number.isFinite(end))return null;
 const date=new Date(end);
 const start=preset==='today'?end:preset==='week'?end-((date.getUTCDay()+6)%7)*DAY:
  preset==='month'?Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1):NaN;
 return Number.isFinite(start)?{from:isoDay(start),to:today}:null;
}
// A bounded series of complete, non-overlapping ranges. No sampling of paginated history.
export function operationsTrendRanges(from,to){
 const start=dayValue(from),end=dayValue(to),days=(end-start)/DAY+1;
 if(!Number.isInteger(days)||days<1||days>31)return [];
 const count=Math.min(days,7);
 return Array.from({length:count},(_,i)=>({
  from:isoDay(start+Math.floor(i*days/count)*DAY),
  to:isoDay(start+(Math.floor((i+1)*days/count)-1)*DAY)
 }));
}
const shortDay=s=>s.slice(8,10)+'/'+s.slice(5,7);
const rangeLabel=r=>shortDay(r.from)+(r.from===r.to?'':'–'+shortDay(r.to));
function executiveCard(label,value,detail,i=0,spark=null){
 const glyph=['reports','cash','expenses','reports','history','debts','sell','returns'][i%8];
 return '<article class="executive-kpi"><div class="executive-kpi-top"><small>'+esc(label)+'</small><span class="executive-kpi-icon">'+icon(glyph)+'</span></div><strong>'+esc(value)+'</strong><span>'+esc(detail)+'</span>'+(spark?chartPanel('kpi-'+i,spark,''):'')+'</article>';
}
function signedBars(items,key){
 const usable=items.filter(p=>validAmount(p.value));
 if(!usable.length)return '<p class="shop-help">Sem valores disponíveis para esta consulta.</p>';
 const max=Math.max(1,...usable.map(p=>Math.abs(p.value)));
 const fallback='<ol class="executive-bars executive-compare">'+items.map(p=>'<li><div class="executive-bar-label"><span>'+esc(p.label)+'</span><strong>'+esc(money(p.value))+'</strong></div>'+
  (validAmount(p.value)?'<div class="executive-bar-track" aria-hidden="true"><span class="'+(p.value<0?'negative':p.tone==='expense'?'expense':'')+'" style="width:'+Math.min(100,Math.abs(p.value)/max*100).toFixed(2)+'%"></span></div>':'')+'</li>').join('')+'</ol>';
 return chartPanel(key,{type:'bar',items:usable},fallback,{details:true});
}
export function renderOperationsTrend(trend=[],trendError='',loading=false){
 if(!trend.length)return '<p class="shop-help" role="status">'+esc(trendError||(loading?'A preparar evolução…':'Seleccione um período e actualize o painel para consultar a evolução.'))+'</p>';
 const series=[{key:'net',label:'Vendas líquidas',color:'#087f68'},{key:'expenses',label:'Despesas',color:'#899894'}];
 const points=trend.flatMap(r=>series.map(s=>r[s.key])).filter(validAmount);
 if(!points.length)return '<p class="shop-help">Evolução indisponível neste período.</p>';
 const min=Math.min(0,...points),max=Math.max(1,...points),width=640,height=220,left=58,right=22,top=16,bottom=36;
 const x=i=>trend.length===1?(left+width-right)/2:left+i*(width-left-right)/(trend.length-1);
 const y=n=>top+(max-n)/(max-min)*(height-top-bottom);
 const grid=Array.from({length:5},(_,i)=>{
  const val=min+(max-min)*i/4,at=y(val);
  return '<line x1="'+left+'" x2="'+(width-right)+'" y1="'+at+'" y2="'+at+'" class="executive-gridline"/><text x="'+(left-8)+'" y="'+(at+4)+'" text-anchor="end">'+esc(new Intl.NumberFormat('pt-MZ',{notation:'compact',maximumFractionDigits:1}).format(val/100))+'</text>';
 }).join('');
 const lines=series.map(s=>{
  let segments=[],segment=[];
  trend.forEach((r,i)=>{if(validAmount(r[s.key]))segment.push([x(i),y(r[s.key])]);else if(segment.length){segments.push(segment);segment=[];}});
  if(segment.length)segments.push(segment);
  return segments.map(seg=>'<polyline points="'+seg.map(p=>p.map(n=>n.toFixed(2)).join(',')).join(' ')+'" fill="none" stroke="'+s.color+'" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'+
    seg.map(([px,py])=>'<circle cx="'+px.toFixed(2)+'" cy="'+py.toFixed(2)+'" r="4" fill="#fff" stroke="'+s.color+'" stroke-width="2"/>').join('')).join('');
 }).join('');
 const labels=trend.map((r,i)=>'<text x="'+x(i)+'" y="'+(height-12)+'" text-anchor="middle">'+esc(shortDay(r.from))+'</text>').join('');
 return '<div class="executive-series-legend">'+series.map(s=>'<span><i style="background:'+s.color+'"></i>'+esc(s.label)+'</span>').join('')+'</div>'+
  chartPanel('sales-trend',{type:'line',labels:trend.map(rangeLabel),series:series.map(s=>({name:s.label,color:s.color,data:trend.map(r=>r[s.key])}))},'<div class="executive-trend-scroll"><svg class="executive-trend" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Evolução de vendas líquidas e despesas em meticais. Valores exactos na tabela abaixo.">'+grid+lines+labels+'</svg></div>')+
  (trendError?'<p class="shop-help" role="status">'+esc(trendError)+'</p>':'')+
  '<details class="executive-chart-data"><summary>Ver valores por intervalo</summary><div class="executive-chart-table"><table class="shop-table"><thead><tr><th>Período</th><th>Vendas líquidas</th><th>Despesas</th></tr></thead><tbody>'+trend.map(r=>'<tr><td>'+esc(rangeLabel(r))+'</td><td>'+esc(money(r.net))+'</td><td>'+esc(money(r.expenses))+'</td></tr>').join('')+'</tbody></table></div></details>';
}
export function renderExecutiveDashboard({report,financialError='',loading=false,filters,trend=[],trendError='',trendFetchedAt=null}){
 const heading='<div class="executive-heading"><div><h3>Visão executiva</h3><p class="shop-help">O filtro por tipo aplica-se apenas ao histórico.</p></div></div>';
 if(loading&&!report&&!financialError)return skeleton('A consultar indicadores financeiros…');
 if(!report)return '<section class="shop-box executive-dashboard">'+heading+
  '<p class="shop-help" role="status">'+esc(financialError||(loading?'A consultar indicadores financeiros…':'Indicadores financeiros ainda não disponíveis.'))+'</p></section>';
 const t=report.totals;
 const cards=[
  ['Vendas líquidas',money(t.net),'Vendas menos devoluções'],
  ['Recebimentos líquidos',money(t.received),'Pagamentos efectivamente registados'],
  ['Despesas',money(t.expenses),'Despesas registadas no período'],
  ['Lucro líquido estimado',!reportProfitAvailable(t,t.netProfit)?'Indisponível':money(t.netProfit),'Não equivale ao lucro contabilístico']
 ];
 const more=[
  ['Vendas realizadas',numeric(t.salesCount),'Transacções registadas'],
  ['Dívidas a receber',money(t.debts),'Saldo em aberto, não apenas do período'],
  ['Vendas brutas',money(t.gross),'Antes de devoluções'],
  ['Devoluções',money(t.returns),'Devoluções registadas']
 ];
 const products=report.products.filter(p=>validAmount(p.revenue)).sort((a,b)=>b.revenue-a.revenue).slice(0,6);
 const max=Math.max(1,...products.map(p=>Math.abs(p.revenue)));
 const productChart=products.length?'<ol class="executive-bars">'+products.map(p=>
  '<li><div class="executive-bar-label"><span>'+esc(p.name)+'</span><strong>'+esc(money(p.revenue))+'</strong></div>'+
  '<div class="executive-bar-track" aria-hidden="true"><span'+(p.revenue<0?' class="negative"':'')+' style="width:'+Math.min(100,Math.abs(p.revenue)/max*100).toFixed(2)+'%"></span></div></li>').join('')+'</ol>':
  '<p class="shop-help">Sem vendas por produto neste período.</p>';
 const methods=report.methods.filter(p=>validAmount(p.amount));
 const total=methods.reduce((sum,p)=>sum+p.amount,0);
 const pieAllowed=total>0&&methods.every(p=>p.amount>=0)&&methods.length<=paymentColors.length;
 let stop=0;
 const segments=pieAllowed?methods.map((p,i)=>{
  const start=stop;stop+=p.amount/total*100;
  return paymentColors[i]+' '+start.toFixed(4)+'% '+Math.min(100,stop).toFixed(4)+'%';
 }).join(','):'';
 const methodName=p=>paymentNames[p.name]||p.name||'Outro';
 const donut=pieAllowed?'<div class="executive-donut" aria-hidden="true" style="background:conic-gradient('+segments+')"><div><small>Total por meio</small><strong>'+esc(money(total))+'</strong></div></div>':'';
 const legend=methods.length?'<ul class="executive-legend">'+methods.map((p,i)=>
  '<li>'+(pieAllowed?'<span class="executive-swatch" aria-hidden="true" style="background:'+paymentColors[i]+'"></span>':'')+
  '<span>'+esc(methodName(p))+'</span><strong>'+esc(money(p.amount))+'</strong>'+
  (pieAllowed?'<small>'+numeric(Math.round(p.amount/total*1000)/10)+'%</small>':'')+'</li>').join('')+'</ul>':'<p class="shop-help">Sem recebimentos por meio neste período.</p>';
 const dateLabel=filters?esc(displayDay(filters.from))+' a '+esc(displayDay(filters.to)):'';
 const spark=key=>new Set(trend.map(r=>r[key]).filter(validAmount)).size>1?{type:'spark',labels:trend.map(rangeLabel),series:[{name:key,color:key==='expenses'?'#899894':'#087f68',data:trend.map(r=>r[key])}]}:null;
 const bestProduct=products.find(p=>p.revenue>0);
 const bestBranch=(report.branches||[]).filter(p=>validAmount(p.amount)&&p.amount>0).sort((a,b)=>b.amount-a.amount)[0];
 const bestPayment=methods.filter(p=>p.amount>0).sort((a,b)=>b.amount-a.amount)[0];
 const insights=[
  bestProduct?['Produto em destaque',bestProduct.name+' · '+money(bestProduct.revenue)]:null,
  bestBranch?['Filial com mais vendas brutas',bestBranch.name+' · '+money(bestBranch.amount)]:null,
  bestPayment?['Meio com maior recebimento',methodName(bestPayment)+' · '+money(bestPayment.amount)]:null
 ].filter(Boolean);
 const insightPanel=insights.length?'<section class="executive-insights"><h3>Leitura do negócio</h3><div>'+insights.map(([label,value])=>'<article><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></article>').join('')+'</div></section>':'';
 const productVisual=products.length?chartPanel('products',{type:'bar',items:products.map(p=>({label:p.name,value:p.revenue}))},productChart,{details:true}):productChart;
 const paymentVisual=pieAllowed?chartPanel('payments',{type:'donut',items:methods.map((p,i)=>({label:methodName(p),value:p.amount,color:paymentColors[i]}))},donut):donut;
 return '<section class="executive-dashboard" aria-label="Visão executiva">'+heading+
  '<p class="executive-period">'+dateLabel+(report.generatedAt?' · Dados actualizados em '+esc(dateTime.format(new Date(report.generatedAt))):'')+'</p>'+
  (financialError?'<p class="shop-help" role="status">'+esc(financialError)+'</p>':'')+
  '<div class="executive-kpis">'+cards.map((c,i)=>executiveCard(...c,i,i===0?spark('net'):i===2?spark('expenses'):null)).join('')+'</div>'+
  (t.unknownCosts>0?'<p class="credit-warning">Existem vendas sem custo registado. Não é possível apresentar lucro estimado com rigor.</p>':'')+
  '<div class="executive-charts executive-primary-charts"><article class="shop-box executive-chart"><div class="executive-chart-heading"><h3>Evolução das vendas</h3><span>MT</span></div><p class="shop-help">Valores por dia ou por intervalos do período seleccionado.</p>'+
  (trendFetchedAt?'<p class="executive-chart-time">Evolução actualizada em '+esc(dateTime.format(new Date(trendFetchedAt)))+'</p>':'')+
  renderOperationsTrend(trend,trendError,loading)+'</article>'+
  '<article class="shop-box executive-chart"><h3>Comparação financeira</h3><p class="shop-help">Valores do período; lucro estimado não equivale a saldo de caixa.</p>'+
  signedBars([{label:'Vendas líquidas',value:t.net},{label:'Recebimentos líquidos',value:t.received},{label:'Despesas',value:t.expenses,tone:'expense'},{label:'Lucro líquido estimado',value:!reportProfitAvailable(t,t.netProfit)?null:t.netProfit}],'financial')+'</article></div>'+
  '<div class="executive-charts"><article class="shop-box executive-chart"><h3>Vendas por produto</h3><p class="shop-help">Até seis produtos com maior valor de vendas no relatório.</p>'+productVisual+'</article>'+
  '<article class="shop-box executive-chart"><h3>Recebimentos por meio</h3><p class="shop-help">Valores líquidos por meio de pagamento.</p>'+paymentVisual+legend+
  (!pieAllowed&&methods.some(p=>p.amount<0)?'<p class="shop-help">Existem valores negativos; a distribuição é apresentada em lista, sem percentagens.</p>':'')+'</article></div>'+
  '<div class="executive-charts executive-secondary-charts"><article class="shop-box executive-chart"><h3>Desempenho por filial</h3><p class="shop-help">Vendas brutas por filial na consulta (até seis).</p>'+
  signedBars((report.branches||[]).filter(p=>validAmount(p.amount)).sort((a,b)=>b.amount-a.amount).slice(0,6).map(p=>({label:p.name,value:p.amount})),'branches')+'</article>'+
  '<article class="shop-box executive-chart"><h3>Despesas por categoria</h3><p class="shop-help">Categorias com maior valor registado (até seis).</p>'+
  signedBars((report.categories||[]).filter(p=>validAmount(p.amount)).sort((a,b)=>b.amount-a.amount).slice(0,6).map(p=>({label:p.name,value:p.amount,tone:'expense'})),'expenses')+'</article></div>'+
  insightPanel+'<div class="executive-kpis executive-kpis-secondary">'+more.map((c,i)=>executiveCard(...c,i+4)).join('')+'</div>'+
  '<p class="shop-help">Indicadores de gestão, não documentos fiscais. Os recebimentos podem incluir pagamentos de dívidas anteriores.</p></section>';
}

export function renderOperationsResults({snapshot,page=0,loading=false,error='',restaurantEnabled=false,modules,filters,activeBranchId,financialReport=null,financialError='',trend=[],trendError='',trendFetchedAt=null}){
 const pending=snapshot?.pending;
 const cards=pending?pendingCards.filter(([id,,view])=>
  (!['kitchen','bills','counter'].includes(id)||restaurantEnabled)&&
  (showBusinessMenuItem(view,modules)||pending[id]>0)).map(([id,label,view])=>
  '<div class="operations-metric"><dt>'+esc(label)+'</dt><dd>'+esc(pending[id])+'</dd>'+
  (filters.branchId===activeBranchId&&showBusinessMenuItem(view,modules)&&
   (!['kitchen','bills','counter'].includes(id)||restaurantEnabled)?
   '<dd><button class="operations-link" type="button" data-shop-view="'+view+'">Abrir módulo</button></dd>':'')+
  '</div>').join(''):'';
 const list=snapshot?.events.filter(event=>restaurantEnabled||event.category!=='restaurant').map(event=>
  '<li class="operations-event"><div><strong>'+esc(titles[event.kind]||'Movimento registado')+'</strong>'+
  (event.detail?'<p>'+esc(event.detail)+'</p>':'')+
  '<p class="shop-help">'+esc(event.branch_name)+(event.actor_name?' · '+esc(event.actor_name):'')+
  ' · Ref. '+esc(event.id.slice(0,8))+'</p></div>'+
  '<div class="operations-event-time">'+(event.amount_cents===null?'':'<strong>'+MONEY(event.amount_cents)+'</strong>')+
  '<time'+attr('datetime',event.at)+'>'+esc(dateTime.format(new Date(event.at)))+'</time></div></li>').join('')||'';
 const disabled=loading?' disabled':'';
 return renderExecutiveDashboard({report:financialReport,financialError,loading,filters,trend,trendError,trendFetchedAt})+
  (loading&&!snapshot?'<p class="shop-help" role="status">A consultar operações…</p>':'')+
  (error?'<p class="shop-help" role="status">'+esc(error)+'</p>':'')+
  (snapshot?'<section class="shop-box"><div class="operations-heading"><div><h3>Pendentes agora</h3>'+
   '<p class="shop-help">Filiais seleccionadas, independentemente do período do histórico.</p></div>'+
   '<p class="shop-help">Actualizado em '+esc(dateTime.format(new Date(snapshot.as_of)))+'</p></div>'+
   '<dl class="operations-metrics">'+cards+'</dl></section>'+
   '<section class="shop-box"><h3>Histórico de operações</h3>'+
   (list?'<ol class="operations-list">'+list+'</ol>':'<p class="shop-help">Sem operações para os filtros seleccionados.</p>')+
   '<div class="operations-pages">'+
   (page>0?'<button type="button" data-operations-page="prev"'+disabled+'>Anterior</button>':'')+
   ((page>0||snapshot.has_more)?'<span>Página '+(page+1)+'</span>':'')+
   (snapshot.has_more?'<button type="button" data-operations-page="next"'+disabled+'>Seguinte</button>':'')+
   '</div></section>':'');
}

export function operationsBranchOptions(branches,selected){
 return '<option value="">Todas as filiais com acesso</option>'+branches.map(b=>
  '<option'+attr('value',b.id)+(b.id===selected?' selected':'')+'>'+
  esc(b.name+(b.active===false?' (inactiva)':''))+'</option>').join('');
}

export function renderOperationsDashboard({state,branches,role,today,restaurantEnabled,modules,activeBranchId,shortcutHTML=''}){
 const {filters}=state;
 const options=operationsBranchOptions(state.branches||branches,filters.branchId);
 const categories=operationsCategories.filter(([key])=>key!=='restaurant'||restaurantEnabled)
  .map(([key,label])=>'<option'+attr('value',key)+(key===filters.category?' selected':'')+'>'+esc(label)+'</option>').join('');
 return '<section class="shop-box operations-dashboard executive-filter-panel"><div class="operations-heading"><div><h2>Painel de operações</h2></div>'+
  '<div class="ui-dashboard-actions">'+shortcutHTML+(role==='owner'?'<button type="button" class="operations-link" data-shop-view="audit">Abrir auditoria</button>':'')+'</div></div>'+
  '<div class="executive-period-presets" role="group" aria-label="Períodos rápidos">'+[['today','Hoje'],['week','Esta semana'],['month','Este mês']].map(([key,label])=>{
   const range=operationsPeriod(key,today);
   const selected=range&&filters.from===range.from&&filters.to===range.to;
   return '<button type="button" data-operations-period="'+key+'" aria-pressed="'+Boolean(selected)+'">'+label+'</button>';
  }).join('')+'</div>'+
  '<details class="ui-period"><summary>Filtros</summary><form class="shop-form operations-filter" id="shop-operations-form">'+
  '<label>Filial<select name="branch_id">'+options+'</select></label>'+
  '<label>De<input type="date" name="from" required min="2000-01-01"'+attr('max',today)+attr('value',filters.from)+'></label>'+
  '<label>Até<input type="date" name="to" required min="2000-01-01"'+attr('max',today)+attr('value',filters.to)+'></label>'+
  '<label>Tipo<select name="category">'+categories+'</select></label>'+
  '<button type="submit" class="shop-submit">Actualizar painel</button></form></details></section>'+
  '<div id="shop-operations-results">'+renderOperationsResults({...state,restaurantEnabled,modules,activeBranchId})+'</div>';
}
