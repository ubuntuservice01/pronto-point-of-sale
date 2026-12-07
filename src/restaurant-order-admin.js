import {esc,MONEY} from './supabase-shop-core.js';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const text=(value,max)=>typeof value==='string'&&Array.from(value).length<=max;
const money=value=>Number.isSafeInteger(value)&&value>=0;
const reasons=new Set(['session_ended','qr_unavailable','tab_closed','branch_unavailable','premium_inactive','bill_requested']);
const reasonLabels={session_ended:'A sessão do cliente terminou.',qr_unavailable:'O acesso pelo QR está indisponível.',tab_closed:'A comanda foi encerrada.',branch_unavailable:'O atendimento desta filial está indisponível.',premium_inactive:'O acesso digital está suspenso.',bill_requested:'A conta já foi solicitada.'};
const dates=new Intl.DateTimeFormat('pt-MZ',{timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

// Keep only the fields needed by the counter. Full contacts, credential hashes,
// fiscal settings and client-supplied response properties never reach this view.
export function normalizeRestaurantGuestOrders(value){
 if(!value||!Array.isArray(value.orders)||value.orders.length>500||
  !Number.isSafeInteger(value.pending_count)||value.pending_count<0||
  !Number.isSafeInteger(value.visible_count)||value.visible_count<0||typeof value.truncated!=='boolean')throw Error('restaurant_order_response');
 const ids=new Set();
 const orders=value.orders.map(row=>{
  if(!uuid(row?.id)||ids.has(row.id)||!uuid(row.session_id)||!uuid(row.table_id)||
   !text(row.table_name,120)||!text(row.reference,16)||!text(row.customer_name,80)||
   !text(row.phone_masked,24)||!/^\+?[0-9*• ]+$/.test(row.phone_masked)||!/[•*]{2,}/.test(row.phone_masked)||row.verified!==false||
   !['pending','cancelled'].includes(row.status)||typeof row.actionable!=='boolean'||
   (row.invalid_reason!==null&&!reasons.has(row.invalid_reason))||
   !text(row.created_at,40)||!Number.isFinite(Date.parse(row.created_at))||!money(row.total_cents)||
   !Array.isArray(row.items)||row.items.length<1||row.items.length>20)throw Error('restaurant_order_response');
  ids.add(row.id);
  const items=row.items.map(item=>{
   if(!text(item?.name,200)||!text(item.unit,30)||!Number.isFinite(item.quantity)||item.quantity<=0||item.quantity>20||
    !money(item.price_cents)||!money(item.unit_total_cents)||!money(item.line_total_cents)||!text(item.note,300)||
    !Array.isArray(item.extras)||item.extras.length>15)throw Error('restaurant_order_response');
   const extras=item.extras.map(extra=>{
    if(!text(extra?.name,80)||!Number.isInteger(extra.quantity)||extra.quantity<1||extra.quantity>5||!money(extra.price_cents))throw Error('restaurant_order_response');
    return {name:extra.name,quantity:extra.quantity,price_cents:extra.price_cents};
   });
   return {name:item.name,unit:item.unit,quantity:item.quantity,price_cents:item.price_cents,
    unit_total_cents:item.unit_total_cents,line_total_cents:item.line_total_cents,note:item.note,extras};
  });
  if(items.reduce((sum,item)=>sum+item.line_total_cents,0)!==row.total_cents)throw Error('restaurant_order_response');
  return {id:row.id,session_id:row.session_id,table_id:row.table_id,table_name:row.table_name,reference:row.reference,
   customer_name:row.customer_name,phone_masked:row.phone_masked,verified:false,status:row.status,
   actionable:row.actionable,invalid_reason:row.invalid_reason,created_at:row.created_at,items,total_cents:row.total_cents};
 });
 return {orders,pending_count:value.pending_count,visible_count:value.visible_count,truncated:value.truncated};
}

export function restaurantOrderTableLabel(queue,tableId){
 const count=(queue?.orders||[]).filter(row=>row.table_id===tableId&&row.status==='pending').length;
 return count?count+' pedido(s) digital(is) pendente(s)':'';
}

export function renderRestaurantOrderQueue({queue,role,error=''}={}){
 if(!['owner','manager','cashier'].includes(role))return '';
 const rows=queue?.orders||[];
 const cards=rows.map(order=>'<article class="restaurant-digital-order" data-restaurant-order="'+esc(order.id)+'" data-order-state="'+esc(order.status)+'">'+
  '<div class="restaurant-guest-session-heading"><h4>'+esc(order.table_name)+'</h4><span class="restaurant-guest-status">'+(order.status==='cancelled'?'Pedido sem efeito':'Aguarda confirmação')+'</span></div>'+
  '<p>Origem QR · Referência da sessão <strong>'+esc(order.reference)+'</strong></p>'+
  '<p><strong>'+esc(order.customer_name)+'</strong> · '+esc(order.phone_masked)+'</p><p class="shop-help">Nome e contacto declarados pelo cliente.</p>'+
  '<p class="shop-help">Recebido em '+esc(dates.format(new Date(order.created_at)))+'</p>'+
  (order.invalid_reason?'<p class="restaurant-guest-notice">'+esc(reasonLabels[order.invalid_reason])+'</p>':'')+
  '<ul class="restaurant-order-lines">'+order.items.map(item=>'<li><div><strong>'+esc(item.quantity)+' '+esc(item.unit)+' · '+esc(item.name)+'</strong><span>'+MONEY(item.line_total_cents)+'</span></div>'+
   item.extras.map(extra=>'<p>'+esc(extra.quantity)+' × '+esc(extra.name)+' · +'+MONEY(extra.price_cents)+' por unidade</p>').join('')+
   (item.note?'<p>Observação: '+esc(item.note)+'</p>':'')+'</li>').join('')+'</ul>'+
  '<p class="restaurant-order-total">Total '+(order.status==='pending'?'pendente':'do pedido sem efeito')+': <strong>'+MONEY(order.total_cents)+'</strong></p></article>').join('');
 return '<section class="shop-box restaurant-guest-admin" aria-label="Pedidos digitais recebidos"><h3>Pedidos digitais recebidos'+
  (queue?.pending_count?' <span class="restaurant-guest-count">'+queue.pending_count+'</span>':'')+'</h3>'+
  '<p class="shop-help">Estes pedidos aguardam confirmação. Os valores pendentes ainda não integram a conta nem foram enviados para preparação.</p>'+
  (error?'<p class="restaurant-guest-notice" role="status">'+esc(error)+'</p>':'')+
  (!queue?'<p class="shop-help">'+(error?'Actualize para consultar os pedidos recebidos.':'A consultar pedidos digitais…')+'</p>':
   (queue.truncated?'<p class="shop-help">A lista mostra '+rows.length+' registos, com prioridade aos pedidos pendentes. O histórico anterior não está incluído nesta vista.</p>':'')+
   (rows.length?'<div class="restaurant-digital-orders">'+cards+'</div>':'<p class="shop-help">Sem pedidos digitais recebidos nesta filial.</p>'))+'</section>';
}
