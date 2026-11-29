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
  for(const node of root.querySelectorAll('[data-preparation-start]')){
   const duration=preparationDuration(Number(node.dataset.preparationStart),now);
   if(node.textContent!==duration)node.textContent=duration;
  }
 },1000);
 signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
}
