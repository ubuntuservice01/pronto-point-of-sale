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
 const t=r.totals,k=r.kitchen,q=r.qr_orders,l=r.loyalty,c=r.costs;
 const signed=n=>Number.isSafeInteger(n);
 const nullableMoney=n=>n===null||integer(n);
 if(!l||!c||!['identified_members','new_to_branch','returning_to_branch','repeat_in_period','recorded_visits','eligible_cents','points_granted','points_consumed','reward_requests','fulfilled_rewards'].every(x=>integer(l[x]))||
 !nullableMoney(l.average_eligible_cents)||l.financial_impact_available!==false||l.campaign_attribution_available!==false||
 !['sales_count','complete_cost_sales','incomplete_cost_sales','known_cost_cents'].every(x=>integer(c[x]))||
 !nullableMoney(c.estimated_cost_cents)||!nullableMoney(c.net_sales_before_returns_cents)||
 !(c.estimated_contribution_before_returns_cents===null||signed(c.estimated_contribution_before_returns_cents))||
 c.basis!=='current_lot_costs_not_frozen'||c.ingredient_consumption_validated!==false||
 c.complete_cost_sales+c.incomplete_cost_sales!==c.sales_count||
 (c.incomplete_cost_sales>0&&(c.estimated_cost_cents!==null||c.estimated_contribution_before_returns_cents!==null)))throw Error('restaurant_report_invalid');
 const validRows=(key,max,check)=>Array.isArray(r[key])&&r[key].length<=max&&r[key].every(x=>x&&check(x));
 if(!validRows('recipe_costs',200,x=>typeof x.product_name==='string'&&integer(x.selling_price_cents)&&integer(x.revision)&&typeof x.saved_at==='string'&&(x.portion_cost_cents===null||nonnegative(x.portion_cost_cents))&&(x.indicative_margin_percent===null||typeof x.indicative_margin_percent==='number'&&Number.isFinite(x.indicative_margin_percent))))throw Error('restaurant_report_invalid');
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
const sectorLabel=s=>({kitchen:'Cozinha',bar:'Bar',counter:'Balcão',unspecified:'Não definido'})[s]||s;
const pct=n=>n===null?'Sem dados':n.toLocaleString('pt-MZ',{maximumFractionDigits:1})+'%';
const loyaltyItems=l=>[['Clientes identificados',l.identified_members],['Novos na filial',l.new_to_branch],['Já conhecidos na filial',l.returning_to_branch],['Repetiram visita no período',l.repeat_in_period],['Visitas registadas',l.recorded_visits],['Valor elegível por cliente',money(l.average_eligible_cents)],['Valor elegível total',money(l.eligible_cents)],['Pontos atribuídos',l.points_granted],['Pontos utilizados',l.points_consumed],['Pedidos de benefícios',l.reward_requests],['Benefícios entregues',l.fulfilled_rewards],['Impacto financeiro de campanhas','Indisponível']];
const costItems=c=>[['Vendas com custo completo',c.complete_cost_sales],['Vendas com custo incompleto',c.incomplete_cost_sales],['Parcela de custo conhecida',money(c.known_cost_cents)],['Custo estimado total',money(c.estimated_cost_cents)],['Vendas sem IVA antes de devoluções',money(c.net_sales_before_returns_cents)],['Contribuição estimada antes de devoluções',money(c.estimated_contribution_before_returns_cents)]];
const recipeRows=r=>r.recipe_costs.map(x=>[x.product_name,x.revision,x.saved_at.slice(0,10),money(x.selling_price_cents),money(x.portion_cost_cents===null?null:Math.round(x.portion_cost_cents)),pct(x.indicative_margin_percent)]);
const recipeColumns=['Produto','Versão','Data da ficha','Preço actual (MT)','Custo estimado (MT)','Margem indicativa'];
const notes=['Relatório operacional não fiscal; apenas comandas, não vendas directas.','Devoluções confirmadas no período podem referir-se a vendas anteriores.','Horários referem-se a pagamentos; tempos de preparação usam apenas observações válidas.','Colaboradores: operações atribuídas ao actor registado, não produtividade individual.','Fidelização: apenas visitas identificadas; cliente novo significa primeira visita registada na filial. Impacto financeiro e atribuição de campanhas indisponíveis.','Custos de lotes actuais, não congelados; contribuição antes de devoluções e despesas, não lucro. Consumo automático de ingredientes ainda não validado.','Fichas técnicas: valores actuais de planeamento, não margens históricas. Listagens de mesas, produtos, colaboradores e fichas limitadas a 200 registos.'];
export function restaurantReportDocumentData(r,branchName){
 const t=r.totals,k=r.kitchen,q=r.qr_orders;
 return {meta:[['Filial',branchName],['Período',r.start+' a '+r.end],['Fuso horário','Africa/Maputo']],
 summary:[['Filial',branchName],['Comandas pagas',t.paid_tabs],['Vendas antes de devoluções',money(t.gross_sales_cents)],['Devoluções',money(t.confirmed_returns_cents)],['Valor médio por comanda',money(t.average_ticket_cents)],['Comandas abertas no período',t.opened_tabs],['Comandas canceladas',t.cancelled_tabs],['Com mesa',t.with_table],['Sem mesa',t.without_table],['Linhas concluídas',k.ready_lines],['Tempos válidos',k.timed_lines],['Tempo médio de preparação',duration(k.average_minutes)]],
 sections:[
 {title:'Vendas por dia',columns:['Dia','Comandas pagas','Vendas (MT)'],rows:r.by_day.map(x=>[x.day,x.paid_tabs,money(x.gross_sales_cents)])},
 {title:'Vendas por mesa',columns:['Mesa','Comandas pagas','Vendas (MT)','Duração média'],rows:r.by_table.map(x=>[x.table_name,x.paid_tabs,money(x.gross_sales_cents),duration(x.average_visit_minutes)])},
 {title:'Horários de pagamento',columns:['Hora','Comandas pagas','Vendas (MT)'],rows:r.by_hour.map(x=>[String(x.hour).padStart(2,'0')+':00',x.paid_tabs,money(x.gross_sales_cents)])},
 {title:'Produtos vendidos',columns:['Produto','Quantidade','Valor das linhas (MT)'],rows:r.by_product.map(x=>[x.product_name,x.quantity,money(x.gross_line_cents)])},
 {title:'Desempenho por sector',columns:['Sector','Linhas concluídas','Tempos válidos','Média'],rows:r.by_sector.map(x=>[sectorLabel(x.sector),x.ready_lines,x.timed_lines,duration(x.average_minutes)])},
 {title:'Actividade dos colaboradores',columns:['Colaborador','Comandas cobradas','Valor cobrado (MT)','Linhas registadas','Linhas entregues','Cancelamentos solicitados e concluídos'],rows:r.by_staff.map(x=>[x.staff_name,x.paid_tabs,money(x.paid_cents),x.added_lines,x.delivered_lines,x.cancelled_lines])},
 {title:'Pedidos QR',columns:['Indicador','Valor'],rows:[['Recebidos',q.submitted],['Aceites',q.accepted],['Parcialmente aceites',q.partially_accepted],['Rejeitados',q.rejected],['Pendentes',q.pending],['Outros estados',q.other],['Decisões com tempo válido',q.timed_decisions],['Tempo médio de decisão',duration(q.average_decision_minutes)]]},
 {title:'Fidelização',columns:['Indicador','Valor'],rows:loyaltyItems(r.loyalty)},
 {title:'Custos estimados',columns:['Indicador','Valor'],rows:costItems(r.costs)},
 {title:'Fichas técnicas actuais',columns:recipeColumns,rows:recipeRows(r)},
 {title:'Notas de interpretação',columns:['Nota'],rows:notes.map(x=>[x])}
 ]};
}
export function restaurantReportCSV(r,branchName,businessName){
 const d=restaurantReportDocumentData(r,branchName);
 const rows=[['Empresa',businessName],...d.meta,['Documento','Relatório operacional não fiscal'],['Resumo','Valor'],...d.summary];
 for(const section of d.sections)rows.push([], [section.title],section.columns,...section.rows);
 return '\uFEFF'+rows.map(row=>row.map(value=>{
  const s=String(value??'');return '"'+(/^\s*[=+\-@\t\r]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';
 }).join(';')).join('\r\n');
}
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
 prontoCard({title:'Pedidos através do QR',bodyHTML:indicators([['Recebidos',q.submitted],['Aceites',q.accepted],['Parcialmente aceites',q.partially_accepted],['Rejeitados',q.rejected],['Pendentes',q.pending],['Outros estados',q.other],['Decisões com tempo válido',q.timed_decisions],['Tempo médio de decisão',duration(q.average_decision_minutes)]])+'<p class="shop-help">Pedidos recebidos no período, classificados pelo estado actual. Não inclui dados pessoais dos clientes.</p>'})+
 prontoCard({title:'Clientes e fidelização',bodyHTML:indicators(loyaltyItems(r.loyalty))+'<p class="shop-help">'+esc(notes[4])+'</p>'})+
 prontoCard({title:'Custos e contribuição estimada',bodyHTML:indicators(costItems(r.costs))+'<p class="shop-help">'+esc(notes[5])+'</p>'})+
 prontoCard({title:'Fichas técnicas actuais',bodyHTML:table(recipeColumns,recipeRows(r))+'<p class="shop-help">'+esc(notes[6])+'</p>'})+
 '<div class="document-export-actions"><button type="button" data-restaurant-report-export="pdf">Imprimir / PDF</button><button type="button" data-restaurant-report-export="xlsx">Exportar Excel</button><button type="button" data-restaurant-report-export="csv">Exportar CSV</button></div>';
}
export function renderRestaurantReportSlot({from,to}){
 return prontoCard({title:'Relatórios especializados de restaurante',description:'Indicadores da filial actual, independentes dos relatórios financeiros e fiscais.',
 bodyHTML:'<div data-restaurant-report-panel><form data-restaurant-report-form class="shop-form"><label>De<input type="date" name="from" required value="'+esc(from)+'"></label><label>Até<input type="date" name="to" required value="'+esc(to)+'"></label><button type="submit" class="shop-submit">Consultar restaurante</button></form><p role="status" data-restaurant-report-status class="shop-help">Escolha um período de até 93 dias.</p><div data-restaurant-report-result></div></div>',className:'shop-box'});
}
export function mountRestaurantReportPanel(panel,{client,business,branch,isCurrent,signal,onExport}){
 if(!panel||typeof client.restaurantReports!=='function')return;
 const form=panel.querySelector('[data-restaurant-report-form]'),status=panel.querySelector('[data-restaurant-report-status]'),result=panel.querySelector('[data-restaurant-report-result]');
 if(!form||!status||!result)return;
 let busy=false,loaded=null;
 const current=()=>panel.isConnected&&isCurrent()&&!signal?.aborted&&!client.isScreenLocked?.();
 form.addEventListener('submit',async event=>{
  event.preventDefault();event.stopPropagation();
  if(busy||!current())return;
  const from=form.elements.namedItem('from').value,to=form.elements.namedItem('to').value;
  loaded=null;result.replaceChildren();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>92){status.textContent='Escolha um período válido de até 93 dias.';return;}
  busy=true;const button=form.querySelector('button[type=submit]');button.disabled=true;status.textContent='A consultar indicadores…';
  try{const raw=await client.restaurantReports(business,branch,from,to,{signal});
   if(!current())return;
   loaded=validateRestaurantReport(raw,{business,branch,from,to});
   result.innerHTML=renderRestaurantReport(loaded);
   status.textContent='Indicadores actualizados.';
  }catch{if(current())status.textContent='Não foi possível consultar os indicadores. Verifique as datas, a ligação e as permissões.';}
  finally{busy=false;if(current())button.disabled=false;}
 },{signal});
 result.addEventListener('click',async event=>{
  const button=event.target.closest('[data-restaurant-report-export]');
  if(!button||!loaded||busy||!current()||typeof onExport!=='function')return;
  event.preventDefault();event.stopPropagation();
  const format=button.dataset.restaurantReportExport;
  if(!['pdf','xlsx','csv'].includes(format))return;
  busy=true;button.disabled=true;
  try{await onExport(format,loaded,current);if(current())status.textContent='Exportação preparada.';}
  catch{if(current())status.textContent='Não foi possível exportar o relatório.';}
  finally{busy=false;if(current())button.disabled=false;}
 },{signal});
}
