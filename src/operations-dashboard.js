import {esc,MONEY} from './supabase-shop-core.js';
import {showBusinessMenuItem} from './business-modules.js';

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
const dateTime=new Intl.DateTimeFormat('pt-MZ',{dateStyle:'short',timeStyle:'medium',timeZone:'Africa/Maputo'});
const attr=(name,value)=>' '+name+'="'+esc(value)+'"';

export function renderOperationsResults({snapshot,page=0,loading=false,error='',restaurantEnabled=false,modules,filters,activeBranchId}){
 const pending=snapshot?.pending;
 const cards=pending?pendingCards.filter(([id,,view])=>
  (!['kitchen','bills','counter'].includes(id)||restaurantEnabled||pending[id]>0)&&
  (showBusinessMenuItem(view,modules)||pending[id]>0)).map(([id,label,view])=>
  '<div class="operations-metric"><dt>'+esc(label)+'</dt><dd>'+esc(pending[id])+'</dd>'+
  (filters.branchId===activeBranchId&&showBusinessMenuItem(view,modules)&&
   (!['kitchen','bills','counter'].includes(id)||restaurantEnabled)?
   '<dd><button class="operations-link" type="button" data-shop-view="'+view+'">Abrir módulo</button></dd>':'')+
  '</div>').join(''):'';
 const list=snapshot?.events.map(event=>
  '<li class="operations-event"><div><strong>'+esc(titles[event.kind]||'Movimento registado')+'</strong>'+
  (event.detail?'<p>'+esc(event.detail)+'</p>':'')+
  '<p class="shop-help">'+esc(event.branch_name)+(event.actor_name?' · '+esc(event.actor_name):'')+
  ' · Ref. '+esc(event.id.slice(0,8))+'</p></div>'+
  '<div class="operations-event-time">'+(event.amount_cents===null?'':'<strong>'+MONEY(event.amount_cents)+'</strong>')+
  '<time'+attr('datetime',event.at)+'>'+esc(dateTime.format(new Date(event.at)))+'</time></div></li>').join('')||'';
 const disabled=loading?' disabled':'';
 return (loading&&!snapshot?'<p class="shop-help" role="status">A consultar operações…</p>':'')+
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

export function renderOperationsDashboard({state,branches,role,today,restaurantEnabled,modules,activeBranchId}){
 const {filters}=state;
 const options=operationsBranchOptions(state.branches||branches,filters.branchId);
 const categories=operationsCategories.filter(([key])=>key!=='restaurant'||restaurantEnabled)
  .map(([key,label])=>'<option'+attr('value',key)+(key===filters.category?' selected':'')+'>'+esc(label)+'</option>').join('');
 return '<section class="shop-box operations-dashboard"><div class="operations-heading"><h2>Painel de operações</h2>'+
  (role==='owner'?'<button type="button" class="operations-link" data-shop-view="audit">Abrir auditoria</button>':'')+'</div>'+
  '<form class="shop-form operations-filter" id="shop-operations-form">'+
  '<label>Filial<select name="branch_id">'+options+'</select></label>'+
  '<label>De<input type="date" name="from" required min="2000-01-01"'+attr('max',today)+attr('value',filters.from)+'></label>'+
  '<label>Até<input type="date" name="to" required min="2000-01-01"'+attr('max',today)+attr('value',filters.to)+'></label>'+
  '<label>Tipo<select name="category">'+categories+'</select></label>'+
  '<button type="submit" class="shop-submit">Actualizar painel</button></form></section>'+
  '<div id="shop-operations-results">'+renderOperationsResults({...state,restaurantEnabled,modules,activeBranchId})+'</div>';
}
