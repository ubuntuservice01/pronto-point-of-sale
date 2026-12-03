import {esc} from './supabase-shop-core.js';

export const kitchenLabels={queued:'Na fila',preparing:'Em preparação',ready:'Pronto',cancelled:'Cancelado'};

export function preparationDuration(start,end){
 const seconds=Math.floor(Math.max(0,end-start)/1000);
 const hours=Math.floor(seconds/3600);
 const minutes=String(Math.floor(seconds/60)%60).padStart(2,'0');
 const remainder=String(seconds%60).padStart(2,'0');
 return hours?hours+':'+minutes+':'+remainder:minutes+':'+remainder;
}

export function renderKitchenStatus(order){
 const {kitchen_status:status,kitchen_started_at:started,kitchen_ready_at:ready,kitchen_cancelled_at:cancelled}=order;
 const start=Date.parse(started),end=Date.parse(ready||cancelled);
 const running=status==='preparing';
 const duration=Number.isFinite(start)&&(running||Number.isFinite(end))?
  '<span class="kitchen-duration">'+(running?'Em preparo há':'Tempo de preparo')+
  ' <strong'+(running?' data-preparation-start="'+esc(start)+'"':'')+'>'+
  preparationDuration(start,running?Date.now():end)+'</strong></span>':'';
 return '<span class="kitchen-status" data-kitchen-status-item="'+esc(order.id)+'">'+
  '<span class="credit-tag kitchen-state" data-kitchen-state="'+esc(status)+'">'+esc(kitchenLabels[status])+
  '</span>'+duration+'</span>';
}

export function refreshKitchenStatuses(root,tabs){
 const statuses=new Map(tabs.flatMap(tab=>tab.items.filter(item=>item.kitchen_status).map(item=>[item.id,item])));
 for(const node of root.querySelectorAll('[data-kitchen-status-item]')){
  const item=statuses.get(node.dataset.kitchenStatusItem);
  if(item&&node.querySelector('[data-kitchen-state]')?.dataset.kitchenState!==item.kitchen_status){
   node.outerHTML=renderKitchenStatus(item);
  }
 }
}

export function startPreparationTimers(root,signal){
 const timer=setInterval(()=>{
  if(document.hidden)return;
  const now=Date.now();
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
