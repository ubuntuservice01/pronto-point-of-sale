import {esc,MONEY} from './supabase-shop-core.js';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const text=(value,max)=>typeof value==='string'&&Array.from(value).length<=max;
const money=value=>Number.isSafeInteger(value)&&value>=0;
const revision=value=>Number.isSafeInteger(value)&&value>=1&&value<=2147483647;
const date=value=>text(value,40)&&Number.isFinite(Date.parse(value));
const nullableDate=value=>value===null||date(value);
const statuses=new Set(['pending','accepted','partially_accepted','rejected','cancelled']);
const serviceStatuses=new Set(['queued','preparing','ready','delivered','cancelled']);
const reasons=new Set(['session_ended','qr_unavailable','tab_closed','branch_unavailable','premium_inactive','bill_requested']);
const reasonLabels={session_ended:'A sessão do cliente terminou.',qr_unavailable:'O acesso pelo QR está indisponível.',tab_closed:'A comanda foi encerrada.',branch_unavailable:'O atendimento desta filial está indisponível.',premium_inactive:'O acesso digital está suspenso.',bill_requested:'A conta já foi solicitada.'};
const statusLabels={pending:'Aguarda confirmação',accepted:'Aceite pelo balcão',partially_accepted:'Aceite parcialmente',rejected:'Rejeitado pelo balcão',cancelled:'Pedido sem efeito'};
const serviceLabels={queued:'Na fila de preparação',preparing:'Em preparação',ready:'Pronto',delivered:'Entregue',cancelled:'Artigo cancelado'};
const dates=new Intl.DateTimeFormat('pt-MZ',{timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

export function normalizeRestaurantGuestOrderDecision(row){
 if(!uuid(row?.id)||!revision(row.revision)||!statuses.has(row.status)||typeof row.actionable!=='boolean'||
  typeof row.can_reject!=='boolean'||(row.invalid_reason!==null&&!reasons.has(row.invalid_reason))||
  !date(row.created_at)||!nullableDate(row.decided_at)||(row.decision_key!==null&&!uuid(row.decision_key))||
  (row.reason!==null&&!text(row.reason,180))||!money(row.total_cents)||row.total_cents<1||row.total_cents>999999999||
  !(row.accepted_total_cents===null&&row.decision_key===null&&['pending','cancelled'].includes(row.status)||
   money(row.accepted_total_cents)&&row.accepted_total_cents<=row.total_cents)||
  !Array.isArray(row.items)||row.items.length<1||row.items.length>20)throw Error('restaurant_order_response');
 const items=row.items.map((item,index)=>{
  if(!text(item?.name,200)||!text(item.unit,30)||!Number.isFinite(item.quantity)||item.quantity<=0||item.quantity>20||
   !money(item.price_cents)||!money(item.unit_total_cents)||!money(item.line_total_cents)||item.line_total_cents<1||!text(item.note,300)||
   item.line_index!==index||!['pending','accepted','rejected'].includes(item.decision_status)||
   (item.service_status!==null&&!serviceStatuses.has(item.service_status))||
   !['preparing_at','ready_at','delivered_at','cancelled_at'].every(key=>nullableDate(item[key]))||
   !Array.isArray(item.extras)||item.extras.length>15)throw Error('restaurant_order_response');
  if(item.decision_status!=='accepted'&&item.service_status!==null)throw Error('restaurant_order_response');
  const extras=item.extras.map(extra=>{
   if(!text(extra?.name,80)||!Number.isInteger(extra.quantity)||extra.quantity<1||extra.quantity>5||!money(extra.price_cents))throw Error('restaurant_order_response');
   return {name:extra.name,quantity:extra.quantity,price_cents:extra.price_cents};
  });
  return {name:item.name,unit:item.unit,quantity:item.quantity,price_cents:item.price_cents,
   unit_total_cents:item.unit_total_cents,line_total_cents:item.line_total_cents,note:item.note,extras,
   line_index:item.line_index,decision_status:item.decision_status,service_status:item.service_status,
   preparing_at:item.preparing_at,ready_at:item.ready_at,delivered_at:item.delivered_at,cancelled_at:item.cancelled_at};
 });
 const accepted=items.filter(item=>item.decision_status==='accepted');
 if(items.reduce((sum,item)=>sum+item.line_total_cents,0)!==row.total_cents||
  (row.decision_key===null?null:accepted.reduce((sum,item)=>sum+item.line_total_cents,0))!==row.accepted_total_cents)throw Error('restaurant_order_response');
 if(row.status==='pending'&&(row.decision_key!==null||row.decided_at!==null||accepted.length||items.some(item=>item.decision_status!=='pending')))throw Error('restaurant_order_response');
 if(['accepted','partially_accepted','rejected'].includes(row.status)&&(!row.decision_key||!row.decided_at||items.some(item=>item.decision_status==='pending')))throw Error('restaurant_order_response');
 if(row.status==='accepted'&&accepted.length!==items.length||row.status==='partially_accepted'&&(!accepted.length||accepted.length===items.length)||row.status==='rejected'&&accepted.length)throw Error('restaurant_order_response');
 if(['partially_accepted','rejected'].includes(row.status)&&(!row.reason||Array.from(row.reason.trim()).length<3))throw Error('restaurant_order_response');
 return {id:row.id,revision:row.revision,status:row.status,actionable:row.actionable,can_reject:row.can_reject,
  invalid_reason:row.invalid_reason,created_at:row.created_at,decision_key:row.decision_key,decided_at:row.decided_at,
  reason:row.reason,items,total_cents:row.total_cents,accepted_total_cents:row.accepted_total_cents,duplicate:row.duplicate===true};
}

export function normalizeRestaurantGuestOrderLookup(value){
 if(!value||typeof value.matched!=='boolean')throw Error('restaurant_order_response');
 const order=normalizeRestaurantGuestOrderDecision(value.order);
 if(value.matched&&!order.decision_key)throw Error('restaurant_order_response');
 return {order,matched:value.matched};
}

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
   !text(row.phone_masked,24)||!/^\+?[0-9*• ]+$/.test(row.phone_masked)||!/[•*]{2,}/.test(row.phone_masked)||row.verified!==false)throw Error('restaurant_order_response');
  ids.add(row.id);
  return {...normalizeRestaurantGuestOrderDecision(row),session_id:row.session_id,table_id:row.table_id,table_name:row.table_name,reference:row.reference,
   customer_name:row.customer_name,phone_masked:row.phone_masked,verified:false};
 });
 return {orders,pending_count:value.pending_count,visible_count:value.visible_count,truncated:value.truncated};
}

export function restaurantOrderDecision(data,action,order){
 if(!order||order.status!=='pending'||!['accept','reject'].includes(action)||data?.get?.('order_id')!==order.id||
  String(order.revision)!==data.get('revision'))throw Error('O pedido mudou. Actualize a fila antes de confirmar.');
 if(action==='accept'&&!order.actionable||action==='reject'&&!order.can_reject)throw Error('Esta decisão está indisponível. Actualize a fila e confira o atendimento.');
 const accepted=action==='reject'?[]:data.getAll('accepted').map(value=>{
  if(typeof value!=='string'||!/^\d{1,2}$/.test(value))throw Error('Seleccione as linhas do pedido que pretende aceitar.');
  return Number(value);
 }).sort((a,b)=>a-b);
 if(new Set(accepted).size!==accepted.length||accepted.some(index=>!order.items.some(item=>item.line_index===index))||action==='accept'&&!accepted.length)
  throw Error('Seleccione pelo menos uma linha válida para aceitar.');
 const raw=data.get('reason');if(typeof raw!=='string')throw Error('Indique o motivo da rejeição.');
 const reason=raw.normalize('NFC').trim(),reasonLength=Array.from(reason).length;
 if(reasonLength>180||/[\u0000-\u001f\u007f]/.test(reason)||reasonLength>0&&reasonLength<3||accepted.length<order.items.length&&reasonLength<3)
  throw Error('Indique um motivo entre 3 e 180 caracteres para as linhas rejeitadas.');
 const confirmed=data.get('confirmed')==='on';
 if(accepted.length&&!confirmed)throw Error('Confirme presencialmente o pedido com o cliente antes de aceitar.');
 return {orderId:order.id,revision:order.revision,accepted,reason,confirmed};
}

// Only operation identifiers survive a reload. Reasons and the decision's
// contents remain in memory; callers must look up this key before retrying.
export function createRestaurantOrderDecisionStore({storage,cryptoObject=globalThis.crypto}={}){
 const target=()=>storage===undefined?globalThis.sessionStorage:storage;
 const storageKey=scope=>{
  if(typeof scope!=='string'||!scope||scope.length>500)throw Error('restaurant_order_scope');
  return 'pronto.restaurant.order-decision.v1:'+scope;
 };
 function read(scope){
  try{
   const raw=target()?.getItem(storageKey(scope));if(!raw)return null;
   const value=JSON.parse(raw);
   if(value?.version!==1||!uuid(value.orderId)||!uuid(value.key)||!revision(value.revision))throw Error();
   return {version:1,orderId:value.orderId,revision:value.revision,key:value.key};
  }catch{throw Error('restaurant_order_decision_storage');}
 }
 return {
  read,
  begin(scope,orderId,orderRevision){
   if(!uuid(orderId)||!revision(orderRevision))throw Error('restaurant_order_response');
   if(read(scope))throw Error('restaurant_order_decision_pending');
   let key;try{key=cryptoObject.randomUUID();if(!uuid(key))throw Error();}catch{throw Error('restaurant_order_decision_crypto');}
   const value={version:1,orderId,revision:orderRevision,key};
   try{const store=target(),encoded=JSON.stringify(value),name=storageKey(scope);if(!store)throw Error();store.setItem(name,encoded);if(store.getItem(name)!==encoded)throw Error();}
   catch{throw Error('restaurant_order_decision_storage');}
   return value;
  },
  clear(scope,key){
   try{if(read(scope)?.key===key)target().removeItem(storageKey(scope));return read(scope)?.key!==key;}catch{return false;}
  }
 };
}

export function restaurantOrderTableLabel(queue,tableId){
 const count=(queue?.orders||[]).filter(row=>row.table_id===tableId&&row.status==='pending').length;
 return count?count+' pedido(s) digital(is) pendente(s)':'';
}

export function renderRestaurantOrderQueue({queue,role,error='',busy=false,recoveryBusy=busy,decisionsEnabled=false,drafts=new Map(),attempt=null}={}){
 if(!['owner','manager','cashier'].includes(role))return '';
 const rows=queue?.orders||[];
 const cards=rows.map(order=>'<article class="restaurant-digital-order" data-restaurant-order="'+esc(order.id)+'" data-order-state="'+esc(order.status)+'">'+
  '<div class="restaurant-guest-session-heading"><h4>'+esc(order.table_name)+'</h4><span class="restaurant-guest-status">'+esc(statusLabels[order.status]||'Estado indisponível')+'</span></div>'+
  '<p>Origem QR · Referência da sessão <strong>'+esc(order.reference)+'</strong></p>'+
  '<p><strong>'+esc(order.customer_name)+'</strong> · '+esc(order.phone_masked)+'</p><p class="shop-help">Nome e contacto declarados pelo cliente.</p>'+
  '<p class="shop-help">Recebido em '+esc(dates.format(new Date(order.created_at)))+'</p>'+
  (order.invalid_reason?'<p class="restaurant-guest-notice">'+esc(reasonLabels[order.invalid_reason])+'</p>':'')+
  '<ul class="restaurant-order-lines">'+order.items.map(item=>'<li><div><strong>'+esc(item.quantity)+' '+esc(item.unit)+' · '+esc(item.name)+'</strong><span>'+MONEY(item.line_total_cents)+'</span></div>'+
   item.extras.map(extra=>'<p>'+esc(extra.quantity)+' × '+esc(extra.name)+' · +'+MONEY(extra.price_cents)+' por unidade</p>').join('')+
   (item.note?'<p>Observação: '+esc(item.note)+'</p>':'')+
   (item.decision_status==='rejected'?'<p class="restaurant-order-rejected">Artigo rejeitado</p>':'')+
   (item.service_status?'<p class="restaurant-order-service">'+esc(serviceLabels[item.service_status]||'Estado indisponível')+'</p>':'')+'</li>').join('')+'</ul>'+
  '<p class="restaurant-order-total">Total '+(order.status==='pending'?'pendente':'do pedido original')+': <strong>'+MONEY(order.total_cents)+'</strong></p>'+
  (['accepted','partially_accepted'].includes(order.status)?'<p>Total aceite pelo balcão: <strong>'+MONEY(order.accepted_total_cents)+'</strong></p><p class="shop-help">Consulte a comanda para o valor actual após eventuais cancelamentos.</p>':'')+
  (order.reason?'<p>Motivo comunicado ao cliente: '+esc(order.reason)+'</p>':'')+
  (order.decided_at?'<p class="shop-help">Decisão registada em '+esc(dates.format(new Date(order.decided_at)))+'</p>':'')+
  (decisionsEnabled&&order.status==='pending'?renderDecisionForm(order,{busy,draft:drafts.get(order.id),attempt}):'')+'</article>').join('');
 return '<section class="shop-box restaurant-guest-admin" aria-label="Pedidos digitais recebidos"><h3>Pedidos digitais recebidos'+
  (queue?.pending_count?' <span class="restaurant-guest-count">'+queue.pending_count+'</span>':'')+'</h3>'+
  '<p class="shop-help">Confirme o pedido presencialmente com o cliente. Os valores pendentes ainda não integram a conta nem foram enviados para preparação.</p>'+
  (attempt?renderAttempt(attempt,recoveryBusy):'')+
  (error?'<p class="restaurant-guest-notice" role="status">'+esc(error)+'</p>':'')+
  (!queue?'<p class="shop-help">'+(error?'Actualize para consultar os pedidos recebidos.':'A consultar pedidos digitais…')+'</p>':
   (queue.truncated?'<p class="shop-help">A lista mostra '+rows.length+' registos, com prioridade aos pedidos pendentes. O histórico anterior não está incluído nesta vista.</p>':'')+
   (rows.length?'<div class="restaurant-digital-orders">'+cards+'</div>':'<p class="shop-help">Sem pedidos digitais recebidos nesta filial.</p>'))+'</section>';
}

function renderAttempt(attempt,busy){
 const awaiting=attempt.phase==='submitting'||attempt.phase==='reading';
 return '<section class="restaurant-guest-notice restaurant-order-recovery" aria-label="Resultado da decisão" role="status">'+
  '<p>'+(attempt.phase==='submitting'?'A registar a decisão do balcão…':attempt.phase==='reading'?'A consultar o resultado desta decisão…':'Há uma decisão por confirmar. Consulte o resultado antes de repetir ou decidir outro pedido.')+'</p>'+
  '<div class="restaurant-guest-actions"><button type="button" data-order-admin-action="recover"'+(busy||awaiting?' disabled':'')+'>Consultar resultado da decisão</button>'+
  (attempt.phase==='retryable'&&attempt.decision?'<button type="button" data-order-admin-action="retry"'+(busy?' disabled':'')+'>Repetir a mesma decisão</button>':'')+
  (attempt.phase==='retryable'?'<button type="button" data-order-admin-action="new-decision"'+(busy?' disabled':'')+'>Refazer confirmação presencial</button>':'')+'</div>'+
  (attempt.phase==='retryable'?'<p class="shop-help">A consulta ainda não encontrou esta decisão. A tentativa anterior pode concluir; uma nova confirmação só será aplicada se o pedido continuar por decidir.'+
   (attempt.decision?' Repetir conserva as linhas, o motivo e a referência originais.':' O conteúdo da tentativa não é guardado neste navegador.')+'</p>':'')+'</section>';
}

function renderDecisionForm(order,{busy,draft,attempt}){
 const current=draft?.revision===order.revision?draft:null;
 const selected=new Set(current?.accepted||order.items.map(item=>item.line_index));
 const selectedTotal=order.items.filter(item=>selected.has(item.line_index)).reduce((sum,item)=>sum+item.line_total_cents,0);
 const blocked=busy||!!attempt,disabled=blocked?' disabled':'';
 const partial=selected.size<order.items.length;
 return '<form data-order-form="decide" data-order-id="'+esc(order.id)+'" class="restaurant-order-decision" novalidate>'+
  '<input type="hidden" name="order_id" value="'+esc(order.id)+'"><input type="hidden" name="revision" value="'+esc(order.revision)+'">'+
  '<fieldset'+disabled+'><legend>Linhas a aceitar</legend>'+order.items.map(item=>'<label class="restaurant-order-choice"><input type="checkbox" name="accepted" value="'+item.line_index+'"'+
   (selected.has(item.line_index)?' checked':'')+(!order.actionable?' disabled':'')+'><span>'+esc(item.quantity)+' '+esc(item.unit)+' · '+esc(item.name)+'</span><strong>'+MONEY(item.line_total_cents)+'</strong></label>').join('')+'</fieldset>'+
  '<p class="restaurant-order-selected" data-order-selected-total>Total seleccionado: <strong>'+MONEY(selectedTotal)+'</strong></p>'+
  '<p class="shop-help" data-order-selection-hint>'+(partial?'As linhas não seleccionadas serão rejeitadas.':'Todas as linhas estão seleccionadas.')+'</p>'+
  '<label>Motivo da rejeição total ou parcial<input name="reason" type="text" maxlength="180" value="'+esc(current?.reason||'')+'" autocomplete="off"'+disabled+'></label>'+
  '<label class="restaurant-guest-presence"><input type="checkbox" name="confirmed"'+(current?.confirmed?' checked':'')+disabled+'><span>Confirmei presencialmente as linhas e os valores com o cliente da referência <strong>'+esc(order.reference)+'</strong>.</span></label>'+
  '<div class="restaurant-guest-actions"><button type="submit" name="decision" value="accept"'+(blocked||!order.actionable||!selected.size?' disabled':'')+'>Aceitar linhas seleccionadas</button>'+
  '<button type="submit" name="decision" value="reject"'+(blocked||!order.can_reject?' disabled':'')+'>Rejeitar todo o pedido</button></div></form>';
}
