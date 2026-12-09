import {esc,MONEY} from './supabase-shop-core.js';
import {prontoCard,prontoTable,prontoKPIGroup} from './ui/pronto-components.js';

const integer=n=>Number.isSafeInteger(n)&&n>=0;
const money=n=>n===null?'Sem dados':MONEY(n);
const duration=n=>n===null?'Sem dados':n.toLocaleString('pt-MZ',{maximumFractionDigits:1})+' min';
const nonnegative=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export function validateRestaurantReport(r,{business,branch,from,to}){
 if(!r||r.business_id!==business||r.branch_id!==branch||r.start!==from||r.end!==to||
 r.timezone!=='Africa/Maputo'||r.scope!=='operational_non_fiscal'||!r.totals||!r.kitchen||!r.qr_orders||
 !Array.isArray(r.by_day)||r.by_day.length>93||!Array.isArray(r.by_table)||r.by_table.length>200)throw Error('restaurant_report_invalid');
 const t=r.totals,k=r.kitchen,q=r.qr_orders;
 const validRows=(key,max,check)=>Array.isArray(r[key])&&r[key].length<=max&&r[key].every(x=>x&&check(x));
 if(!validRows('by_hour',24,x=>integer(x.hour)&&x.hour<=23&&integer(x.paid_tabs)&&integer(x.gross_sales_cents))||
 !validRows('by_product',200,x=>typeof x.product_name==='string'&&nonnegative(x.quantity)&&integer(x.gross_line_cents))||
 !validRows('by_sector',20,x=>typeof x.sector==='string'&&integer(x.ready_lines)&&integer(x.timed_lines)&&x.timed_lines<=x.ready_lines&&(x.average_minutes===null||nonnegative(x.average_minutes)))||
 !validRows('by_staff',200,x=>typeof x.staff_name==='string'&&['paid_tabs','paid_cents','added_lines','delivered_lines','cancelled_lines'].every(k=>integer(x[k]))))throw Error('restaurant_report_invalid');
 if(!['paid_tabs','gross_sales_cents','confirmed_returns_cents','opened_tabs','cancelled_tabs','with_table','without_table'].every(x=>integer(t[x]))||
 !(t.average_ticket_cents===null||integer(t.average_ticket_cents))||!integer(k.ready_lines)||!integer(k.timed_lines)||
 !(k.average_minutes===null||nonnegative(k.average_minutes))||
 !['submitted','accepted','partially_accepted','rejected','pending','other','timed_decisions'].every(x=>integer(q[x]))||
 !(q.average_decision_minutes===null||nonnegative(q.average_decision_minutes))||
 !r.by_day.every(x=>typeof x.day==='string'&&x.day>=from&&x.day<=to&&integer(x.paid_tabs)&&integer(x.gross_sales_cents))||
 !r.by_table.every(x=>typeof x.table_name==='string'&&integer(x.paid_tabs)&&integer(x.gross_sales_cents)&&(x.average_visit_minutes===null||nonnegative(x.average_visit_minutes))))throw Error('restaurant_report_invalid');
 return r;
}
const table=(columns,rows)=>prontoTable({columns,rows,className:'shop-table pronto-report-table',wrapperClass:'credit-list pronto-report-table-wrap',emptyText:'Sem registos no período.'});
const indicators=items=>prontoKPIGroup({items,className:'finance-kpis',itemClass:'finance-kpi'});
export function renderRestaurantReport(r){
 const t=r.totals,k=r.kitchen,q=r.qr_orders;
 return '<p class="shop-help">Período: '+esc(r.start)+' a '+esc(r.end)+' · Filial actual · Hora de Maputo</p>'+
 prontoCard({title:'Comandas e vendas',bodyHTML:indicators([
 ['Comandas pagas',t.paid_tabs],['Vendas de comandas (antes de devoluções)',money(t.gross_sales_cents)],
 ['Devoluções confirmadas no período',money(t.confirmed_returns_cents)],['Valor médio por comanda',money(t.average_ticket_cents)],
 ['Comandas abertas no período',t.opened_tabs],['Comandas canceladas no período',t.cancelled_tabs],
 ['Com mesa',t.with_table],['Sem mesa',t.without_table]
 ])+'<p class="shop-help">As devoluções podem referir-se a vendas anteriores. Não inclui vendas directas sem comanda; não é um documento fiscal.</p>'})+
 prontoCard({title:'Vendas por dia',bodyHTML:table(['Dia','Comandas pagas','Vendas (MT)'],r.by_day.map(x=>[x.day,x.paid_tabs,money(x.gross_sales_cents)]))})+
 prontoCard({title:'Vendas por mesa',bodyHTML:table(['Mesa','Comandas pagas','Vendas (MT)','Duração média da visita'],r.by_table.map(x=>[x.table_name,x.paid_tabs,money(x.gross_sales_cents),duration(x.average_visit_minutes)]))+'<p class="shop-help">Até 200 mesas, ordenadas por vendas.</p>'})+
 prontoCard({title:'Cozinha e bar',bodyHTML:indicators([['Linhas concluídas',k.ready_lines],['Linhas com tempo válido',k.timed_lines],['Tempo médio de preparação',duration(k.average_minutes)]])+'<p class="shop-help">Média apenas das linhas com início e conclusão válidos; não utiliza previsões.</p>'})+
 prontoCard({title:'Horários de pagamento',bodyHTML:table(['Hora','Comandas pagas','Vendas (MT)'],r.by_hour.map(x=>[String(x.hour).padStart(2,'0')+':00',x.paid_tabs,money(x.gross_sales_cents)]))+'<p class="shop-help">Hora de pagamento, não hora de chegada ou ocupação das mesas.</p>'})+
 prontoCard({title:'Produtos vendidos',bodyHTML:table(['Produto','Quantidade','Valor das linhas (MT)'],r.by_product.map(x=>[x.product_name,x.quantity,money(x.gross_line_cents)]))+'<p class="shop-help">Até 200 produtos por valor das linhas comerciais, antes de descontos gerais e devoluções.</p>'})+
 prontoCard({title:'Desempenho por sector',bodyHTML:table(['Sector','Linhas concluídas','Tempos válidos','Média'],r.by_sector.map(x=>[({kitchen:'Cozinha',bar:'Bar',counter:'Balcão',unspecified:'Não definido'})[x.sector]||x.sector,x.ready_lines,x.timed_lines,duration(x.average_minutes)]))})+
 prontoCard({title:'Actividade dos colaboradores',bodyHTML:table(['Colaborador','Comandas cobradas','Valor cobrado (MT)','Linhas registadas','Linhas entregues','Cancelamentos solicitados e concluídos'],r.by_staff.map(x=>[x.staff_name,x.paid_tabs,money(x.paid_cents),x.added_lines,x.delivered_lines,x.cancelled_lines]))+'<p class="shop-help">Até 200 colaboradores. Cada operação é atribuída ao actor registado; os valores cobrados não medem vendas pessoais nem produtividade individual da cozinha.</p>'})+
 prontoCard({title:'Pedidos através do QR',bodyHTML:indicators([['Recebidos',q.submitted],['Aceites',q.accepted],['Parcialmente aceites',q.partially_accepted],['Rejeitados',q.rejected],['Pendentes',q.pending],['Outros estados',q.other],['Decisões com tempo válido',q.timed_decisions],['Tempo médio de decisão',duration(q.average_decision_minutes)]])+'<p class="shop-help">Pedidos recebidos no período, classificados pelo estado actual. Não inclui dados pessoais dos clientes.</p>'});
}
export function renderRestaurantReportSlot({from,to}){
 return prontoCard({title:'Relatórios especializados de restaurante',description:'Indicadores da filial actual, independentes dos relatórios financeiros e fiscais.',
 bodyHTML:'<div data-restaurant-report-panel><form data-restaurant-report-form class="shop-form"><label>De<input type="date" name="from" required value="'+esc(from)+'"></label><label>Até<input type="date" name="to" required value="'+esc(to)+'"></label><button type="submit" class="shop-submit">Consultar restaurante</button></form><p role="status" data-restaurant-report-status class="shop-help">Escolha um período de até 93 dias.</p><div data-restaurant-report-result></div></div>',className:'shop-box'});
}
export function mountRestaurantReportPanel(panel,{client,business,branch,isCurrent,signal}){
 if(!panel||typeof client.restaurantReports!=='function')return;
 const form=panel.querySelector('[data-restaurant-report-form]'),status=panel.querySelector('[data-restaurant-report-status]'),result=panel.querySelector('[data-restaurant-report-result]');
 if(!form||!status||!result)return;
 let busy=false;
 const current=()=>panel.isConnected&&isCurrent()&&!signal?.aborted&&!client.isScreenLocked?.();
 form.addEventListener('submit',async event=>{
  event.preventDefault();event.stopPropagation();
  if(busy||!current())return;
  const from=form.elements.namedItem('from').value,to=form.elements.namedItem('to').value;
  result.replaceChildren();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>92){status.textContent='Escolha um período válido de até 93 dias.';return;}
  busy=true;const button=form.querySelector('button[type=submit]');button.disabled=true;status.textContent='A consultar indicadores…';
  try{const raw=await client.restaurantReports(business,branch,from,to,{signal});
   if(!current())return;
   result.innerHTML=renderRestaurantReport(validateRestaurantReport(raw,{business,branch,from,to}));
   status.textContent='Indicadores actualizados.';
  }catch{if(current())status.textContent='Não foi possível consultar os indicadores. Verifique as datas, a ligação e as permissões.';}
  finally{busy=false;if(current())button.disabled=false;}
 },{signal});
}
