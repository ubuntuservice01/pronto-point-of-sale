import {esc} from './supabase-shop-core.js';
import {renderRestaurantItemEta,renderRestaurantEtaPriority,refreshRestaurantEtaAge} from './restaurant-eta-admin.js';

export const kitchenLabels={queued:'Na fila',preparing:'Em preparação',ready:'Pronto',cancelled:'Cancelado'};

export const isDigitalRestaurantItem=item=>Boolean(item?.guest_order_id||item?.source==='qr');

// Preparation receives only operational details. Prices and customer identity
// are deliberately not read by this renderer, even in a merchant snapshot.
export function renderServiceDetails(item){
 const extras=Array.isArray(item.extras)?item.extras.filter(extra=>typeof extra?.name==='string'&&Number.isInteger(extra.quantity)&&extra.quantity>0):[];
 return (isDigitalRestaurantItem(item)?'<p class="shop-help" data-service-source="qr">Origem QR</p>':'')+
  (extras.length?'<ul class="restaurant-service-extras">'+extras.map(extra=>'<li>Extra: '+esc(extra.quantity)+' × '+esc(extra.name)+' por unidade</li>').join('')+'</ul>':'')+
  (item.kitchen_note?'<p class="restaurant-service-note">Observação: '+esc(item.kitchen_note)+'</p>':'')+
  renderRestaurantItemEta(item);
}

function digitalServiceActions(tab,item,{role,preparation,delivery,review}){
 if(tab?.state!=='open'||!isDigitalRestaurantItem(item))return '';
 const manager=['owner','manager'].includes(role),operator=['owner','manager','cashier','comanda'].includes(role);
 const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
 const form=(command,body)=>'<form class="shop-form" data-shop-form="restaurant_'+command+'">'+hidden('tab_id',tab.id)+hidden('item_id',item.id)+body+'</form>';
 const action=(name,version,body)=>'<div data-service-action="'+name+'" data-service-version="'+version+'">'+body+'</div>';
 let html='';
 if(preparation&&['owner','manager','cashier'].includes(role)&&item.counter_status==='pending'&&['queued','preparing'].includes(item.kitchen_status)){
  const next=item.kitchen_status==='queued'?'preparing':'ready';
  html+=action('prepare',next,form('kitchen_update',hidden('status',next)+'<button type="submit">'+(next==='preparing'?'Começar preparação':'Marcar como pronto')+'</button>'));
 }
 if(preparation&&manager&&item.kitchen_status==='queued')html+=action('priority',String(item.eta?.priority_revision||''),renderRestaurantEtaPriority(item,{role}));
 if(delivery&&operator&&item.counter_status==='pending'&&item.kitchen_status==='ready')html+=action('deliver','ready',form('guest_item_deliver','<button type="submit">Marcar como entregue</button>'));
 if(manager&&item.counter_status==='pending'&&['queued','preparing'].includes(item.kitchen_status))html+=action('cancel','kitchen_cancel','<details><summary>Cancelar artigo em preparação</summary>'+form('kitchen_cancel','<label>Motivo<textarea name="reason" required minlength="3" maxlength="180"></textarea></label><button type="submit">Confirmar cancelamento</button>')+'</details>');
 else if(delivery&&operator&&item.counter_status==='delivered')html+=action('cancel','counter_cancel','<details><summary>Pedir cancelamento</summary>'+form('counter_cancel','<label>Motivo<textarea name="reason" required minlength="3" maxlength="180"></textarea></label><button type="submit">Pedir revisão do cancelamento</button>')+'</details>');
 if(review&&manager&&item.counter_status==='cancel_review')html+=action('review','counter_review',form('counter_review','<label>Decisão<select name="resolution" required><option value="">Seleccione</option><option value="returned">Devolvido em condições de venda</option><option value="loss">Aprovar e dar baixa por perda</option><option value="reject">Recusar cancelamento</option></select></label><button type="submit">Guardar decisão</button>'));
 return html;
}

export function renderDigitalServiceControls(tab,item,{role,preparation=false,delivery=true,review=false}={}){
 if(!isDigitalRestaurantItem(item))return '';
 return '<div data-digital-service-controls="'+esc(item.id)+'" data-service-tab="'+esc(tab.id)+'" data-service-role="'+esc(role)+'" data-service-preparation="'+preparation+'" data-service-delivery="'+delivery+'" data-service-review="'+review+'">'+
  digitalServiceActions(tab,item,{role,preparation,delivery,review})+'</div>';
}

export function preparationDuration(start,end){
 const seconds=Math.floor(Math.max(0,end-start)/1000);
 const hours=Math.floor(seconds/3600);
 const minutes=String(Math.floor(seconds/60)%60).padStart(2,'0');
 const remainder=String(seconds%60).padStart(2,'0');
 return hours?hours+':'+minutes+':'+remainder:minutes+':'+remainder;
}

export function renderKitchenStatus(order){
 const {kitchen_started_at:started,kitchen_ready_at:ready,kitchen_cancelled_at:cancelled}=order;
 const status=order.counter_status==='cancelled'?'cancelled':order.kitchen_status;
 const start=Date.parse(started),end=Date.parse(ready||cancelled);
 const running=status==='preparing';
 const duration=Number.isFinite(start)&&(running||Number.isFinite(end))?
  '<span class="kitchen-duration">'+(running?'Em preparo há':'Tempo de preparo')+
  ' <strong'+(running?' data-preparation-start="'+esc(start)+'"':'')+'>'+
  preparationDuration(start,running?Date.now():end)+'</strong></span>':'';
 return '<span class="kitchen-status" data-kitchen-status-item="'+esc(order.id)+'">'+
  '<span class="credit-tag kitchen-state" data-kitchen-state="'+esc(status)+'">'+esc(kitchenLabels[status])+
  '</span>'+duration+(isDigitalRestaurantItem(order)&&['delivered','cancel_review'].includes(order.counter_status)?
   '<span class="credit-tag" data-service-delivery-state="'+esc(order.counter_status)+'">'+(order.counter_status==='delivered'?'Entregue':'Cancelamento em revisão')+'</span>':'')+'</span>';
}

export function refreshKitchenStatuses(root,tabs){
 const statuses=new Map(tabs.flatMap(tab=>tab.items.filter(item=>item.kitchen_status).map(item=>[item.id,item])));
 for(const node of root.querySelectorAll('[data-kitchen-status-item]')){
  const item=statuses.get(node.dataset.kitchenStatusItem);
  if(!item){node.remove();continue;}
  const next=renderKitchenStatus(item);if(node.outerHTML!==next)node.outerHTML=next;
 }
 for(const node of root.querySelectorAll('[data-restaurant-item-eta]')){
  const item=statuses.get(node.dataset.restaurantItemEta);
  if(!item){node.remove();continue;}
  const next=renderRestaurantItemEta(item,{showSource:node.dataset.etaSource==='true'});
  if(node.outerHTML!==next)node.outerHTML=next;
 }
 for(const node of root.querySelectorAll('[data-restaurant-eta-priority]')){
  const item=statuses.get(node.dataset.restaurantEtaPriority);
  if(!item){node.remove();continue;}
  const allowed=item.kitchen_status==='queued'&&item.counter_status!=='cancelled'&&item.eta;
  const revision=allowed?String(item.eta.priority_revision):'';
  if(node.dataset.etaRevision!==revision)node.outerHTML=renderRestaurantEtaPriority(item,{role:node.dataset.etaRole});
 }
 for(const node of root.querySelectorAll('[data-digital-service-controls]')){
  const tab=tabs.find(value=>value.id===node.dataset.serviceTab),item=tab?.items.find(value=>value.id===node.dataset.digitalServiceControls);
  if(!item){node.replaceChildren();continue;}
  const options={role:node.dataset.serviceRole,preparation:node.dataset.servicePreparation==='true',delivery:node.dataset.serviceDelivery==='true',review:node.dataset.serviceReview==='true'};
  const template=root.ownerDocument.createElement('template');template.innerHTML=digitalServiceActions(tab,item,options);
  const desired=[...template.content.children],keys=new Set(desired.map(child=>child.dataset.serviceAction));
  for(const child of [...node.children])if(!keys.has(child.dataset.serviceAction))child.remove();
  for(const child of desired){
   const old=[...node.children].find(value=>value.dataset.serviceAction===child.dataset.serviceAction);
   // Retain a still-valid cancellation form, including its open details and
   // typed reason. Changed/removed actions cannot keep stale permissions.
   if(!old)node.append(child);else if(old.dataset.serviceVersion!==child.dataset.serviceVersion)old.replaceWith(child);
  }
 }
}

export function startPreparationTimers(root,signal){
 const timer=setInterval(()=>{
  if(document.hidden)return;
  const now=Date.now();
  refreshRestaurantEtaAge(root,now);
  for(const node of root.querySelectorAll('[data-order-age-start]'))updateOrderAge(node,now);
  for(const node of root.querySelectorAll('[data-preparation-start]')){
   const duration=preparationDuration(Number(node.dataset.preparationStart),now);
   if(node.textContent!==duration)node.textContent=duration;
  }
 },1000);
 signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
}

/* Prioridade visual por tempo de espera; não altera a ordem fiscal nem o servidor. */
export function orderPriority(start,now=Date.now()){
 const elapsed=Math.max(0,now-start);
 return elapsed>=20*60000?'late':elapsed>=10*60000?'attention':'normal';
}
const priorityLabels={normal:'Normal',attention:'Atenção',late:'Atrasado'};
export function renderOrderAge(started,finished=null,{active=true,label='Tempo desde o pedido',now=Date.now()}={}){
 const start=Date.parse(started),end=Date.parse(finished);
 if(!Number.isFinite(start)||(!active&&!Number.isFinite(end)))return '';
 const priority=orderPriority(start,now);
 return '<div class="pronto-order-age"'+(active?' data-order-age-start="'+esc(start)+'" data-order-priority="'+priority+'"':'')+'>'+
  '<div><span class="pronto-order-age-label">'+esc(label)+'</span><strong data-order-clock>'+
  preparationDuration(start,active?now:end)+'</strong></div>'+
  (active?'<span class="pronto-order-priority" data-order-priority-label>'+priorityLabels[priority]+'</span>':'')+'</div>';
}
export function updateOrderAge(node,now){
 const start=Number(node.dataset.orderAgeStart);
 if(!Number.isFinite(start))return;
 const priority=orderPriority(start,now),clock=node.querySelector('[data-order-clock]'),label=node.querySelector('[data-order-priority-label]');
 if(clock)clock.textContent=preparationDuration(start,now);
 node.dataset.orderPriority=priority;
 if(label)label.textContent=priorityLabels[priority];
}
export function renderOrderBoard(entries,states,statusOf,card){
 return '<div class="pronto-order-board">'+states.map(([state,label])=>{
  const items=entries.filter(entry=>statusOf(entry)===state);
  return '<section class="pronto-order-lane" data-order-lane="'+esc(state)+'"><h4>'+esc(label)+
   ' <span class="pronto-order-count">'+items.length+'</span></h4><div class="pronto-order-stack">'+
   (items.length?items.map(card).join(''):'<p class="pronto-order-empty">Sem pedidos</p>')+'</div></section>';
 }).join('')+'</div>';
}
