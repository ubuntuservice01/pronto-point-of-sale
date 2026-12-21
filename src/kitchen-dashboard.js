import {bindTraining} from './training-entry.js';
import {esc} from './supabase-shop-core.js';
import {renderKitchenStatus,startPreparationTimers,renderOrderAge,renderOrderBoard,isDigitalRestaurantItem,renderServiceDetails} from './kitchen-timing.js';
import {mergeRestaurantEtaSnapshot,restaurantPreparationOrder} from './restaurant-eta-admin.js';

const clock=new Intl.DateTimeFormat('pt-MZ',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Maputo'});

export function renderKitchenQueue({snapshot,grants,businessId,branchId,page,busy,notice,today=false}){
 const businesses=grants.map(g=>'<option value="'+esc(g.id)+'"'+(g.id===businessId?' selected':'')+'>'+esc(g.name)+'</option>').join('');
 const options=(snapshot?.branches||[]).map(b=>'<option value="'+esc(b.id)+'"'+
  (b.id===branchId?' selected':'')+'>'+esc(b.name)+'</option>').join('');
 const totals=snapshot?.counts;
 const counts=today&&totals?'<dl class="kitchen-counts">'+
  [['Total',totals.total],['Na fila',totals.queued],['Em preparação',totals.preparing],
   ['Prontos',totals.ready],['Cancelados',totals.cancelled]].map(([label,value])=>
   '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>':'';
 const entries=(snapshot?.orders||[]).filter(order=>order.service_sector!=='bar').sort(restaurantPreparationOrder);
 const orders=renderOrderBoard(entries,[['queued','Na fila'],['preparing','Em preparação'],['ready','Prontos'],...(today?[['cancelled','Cancelados']]:[])],order=>order.kitchen_status,order=>{
  const preparing=order.kitchen_status==='preparing';
  const actionable=['preparing','queued'].includes(order.kitchen_status)&&(!isDigitalRestaurantItem(order)||order.counter_status==='pending');
  const sent=clock.format(new Date(order.added_at));
  const finished=order.kitchen_cancelled_at||order.kitchen_ready_at;
  return '<article class="cash-session-card kitchen-ticket pronto-order-card"><div class="cash-session-heading"><strong>'+
   esc(order.branch_name)+' · '+esc(order.order_label)+'</strong>'+renderKitchenStatus(order)+'</div>'+
   '<h3>'+esc(order.quantity)+' '+esc(order.unit)+' · '+esc(order.product_name)+'</h3>'+
   renderOrderAge(order.added_at,finished,{active:actionable})+
   renderServiceDetails(order)+
   '<p class="shop-help">Enviado às '+esc(sent)+(finished?' · '+
    (order.kitchen_cancelled_at?'Cancelado às ':'Pronto às ')+esc(clock.format(new Date(finished))):'')+'</p>'+
   (order.cancel_reason?'<p>Motivo: '+esc(order.cancel_reason)+'</p>':'')+
   (actionable?'<button class="shop-submit" type="button" data-kitchen-item="'+esc(order.id)+'"'+(busy?' disabled':'')+'>'+
   (preparing?'Marcar como pronto':'Começar preparação')+'</button>':'')+'</article>';
 });
 const disabled=busy?' disabled':'';
 const tab=(label,value,selected)=>'<button type="button" id="kitchen-'+value+'" data-kitchen-section="'+value+
  '" aria-pressed="'+selected+'"'+disabled+'>'+label+'</button>';
 return '<main class="shop-content kitchen-content"><section class="shop-box"><h2>Cozinha</h2>'+
  '<div class="shop-form">'+(grants.length>1?'<label>Empresa<select id="kitchen-company">'+businesses+'</select></label>':
   '<p>'+esc(grants[0]?.name)+'</p>')+
  '<label>Balcão<select id="kitchen-branch"><option value="">Todos os balcões autorizados</option>'+
  options+'</select></label></div>'+
  '<div class="credit-debt-actions"><button type="button" data-kitchen-refresh'+disabled+'>Actualizar</button>'+
  '<button type="button" data-open-training aria-haspopup="dialog">Treinamento</button>'+
  '<button type="button" data-kitchen-logout>Terminar sessão</button></div>'+
  (notice?'<p role="status">'+esc(notice)+'</p>':'')+'</section>'+
  '<section class="shop-box"><nav class="kitchen-sections" aria-label="Pedidos da cozinha">'+
  tab('Fila de preparação','queue',!today)+tab('Pedidos de hoje','today',today)+'</nav>'+
  counts+(snapshot?.eta_unavailable?'<p class="shop-help" role="status">A previsão está temporariamente indisponível. A fila mantém os estados confirmados pela equipa.</p>':'')+'<div class="pronto-order-workspace">'+(entries.length?orders:'<p class="shop-help">'+
  (snapshot?.branches.length?(today?'Ainda não há pedidos enviados hoje.':'Não há pedidos por preparar nesta página.'):
   snapshot?'Nenhum balcão activo foi atribuído a esta conta.':'A consultar os balcões autorizados.')+'</p>')+'</div>'+
  '<div class="credit-debt-actions">'+(page>0?'<button type="button" data-kitchen-previous'+disabled+'>Anterior</button>':'')+
  (snapshot?.has_more?'<button type="button" data-kitchen-next'+disabled+'>Seguinte</button>':'')+
  '</div></section></main>';
}

export function mountKitchenDashboard({root,client,account,onLogout}){
 const controller=new AbortController();
 const {signal}=controller;
 const grants=account.grants.filter(g=>g.role==='kitchen');
 let businessId=grants[0].id,branchId='',snapshot=null,notice='',busy=false,today=false;
 let pageHistory=[null],loaded=0,polling=false;
 bindTraining(root,client,()=>account.grants.find(g=>g.id===businessId),signal,account.displayName||account.email);
 const render=()=>{
  if(signal.aborted)return;
  const active=root.contains(document.activeElement)?document.activeElement:null;
  const focusId=active?.id;
  root.innerHTML=renderKitchenQueue({snapshot,grants,businessId,branchId,page:pageHistory.length-1,busy,notice,today});
  if(focusId)root.querySelector('#'+CSS.escape(focusId))?.focus();
 };
 const load=async({quiet=false,report='' }={})=>{
  if(busy||(quiet&&polling)||signal.aborted||client.isScreenLocked?.())return false;
  if(quiet)polling=true;
  const sequence=++loaded,business=businessId,branch=branchId;
  if(!quiet){busy=true;notice='A consultar pedidos…';render();}
  try{
   const cursor=pageHistory.at(-1);
   const readQueue=client.kitchenEtaQueue||client.kitchenQueue;
   let result=await readQueue.call(client,business,branch||null,cursor,today);
   if(signal.aborted||sequence!==loaded||client.isScreenLocked?.())return false;
   if(today&&cursor&&snapshot?.date&&result.date!==snapshot.date){
    pageHistory=[null];
    result=await readQueue.call(client,business,branch||null,null,true);
   }
   if(signal.aborted||sequence!==loaded||client.isScreenLocked?.())return false;
   if(typeof client.restaurantEta==='function'){
    const allowed=new Set(result.branches.map(value=>value.id));
    const scopes=[...new Set(result.orders.filter(order=>['queued','preparing'].includes(order.kitchen_status)).map(order=>order.branch_id||branch).filter(id=>id&&allowed.has(id)))];
    const estimates=await Promise.allSettled(scopes.map(id=>client.restaurantEta(business,id)));
    if(signal.aborted||sequence!==loaded||client.isScreenLocked?.())return false;
    const available=estimates.filter(value=>value.status==='fulfilled').map(value=>value.value);
    const eta=available.length?{items:available.flatMap(value=>value.items),generated_at:available.map(value=>value.generated_at).sort()[0]}:null;
    result={...mergeRestaurantEtaSnapshot(result,eta),eta_unavailable:estimates.some(value=>value.status==='rejected')};
   }
   const changed=JSON.stringify(result)!==JSON.stringify(snapshot);
   snapshot=result;
   if(!quiet||changed||notice){notice=report;return true;}
   return false;
  }catch(error){
   if(signal.aborted||sequence!==loaded)return false;
   if(error.message==='supabase_unauthorized'){
    controller.abort();onLogout();return false;
   }
   snapshot=null;
   if(error.detail==='kitchen_access_denied'&&branch){
    branchId='';pageHistory=[null];
    busy=false;
    return load({report:'O acesso ao balcão seleccionado mudou.'});
   }
   notice=error.detail==='kitchen_access_denied'?
    'A fila está indisponível para esta conta. Confirme o horário e as permissões com o proprietário.':
    'Não foi possível actualizar a fila. Confira a ligação e tente novamente.';
   return true;
  }finally{
   if(quiet)polling=false;
   if(sequence===loaded)busy=false;
  }
 };
 const update=async options=>{if(await load(options))render();};
 root.addEventListener('change',event=>{
  const el=event.target;
  if(el.id==='kitchen-company'&&grants.some(g=>g.id===el.value)){
   businessId=el.value;branchId='';
  }else if(el.id==='kitchen-branch'&&(!el.value||snapshot?.branches.some(b=>b.id===el.value))){
   branchId=el.value;
  }else return;
  loaded++;busy=false;snapshot=null;pageHistory=[null];void update();
 },{signal});
 root.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.hasAttribute('data-kitchen-logout')){
   controller.abort();try{await client.signOut();}finally{onLogout();}return;
  }
  if(busy)return;
  if(button.dataset.kitchenSection){
   const selectedToday=button.dataset.kitchenSection==='today';
   if(selectedToday===today)return;
   today=selectedToday;snapshot=null;pageHistory=[null];void update();return;
  }
  if(button.hasAttribute('data-kitchen-refresh')){pageHistory=[null];void update();return;}
  if(button.hasAttribute('data-kitchen-previous')){if(pageHistory.length>1)pageHistory.pop();void update();return;}
  if(button.hasAttribute('data-kitchen-next')){
   const last=snapshot?.orders.at(-1);
   if(snapshot?.has_more&&last){pageHistory.push(snapshot.next_cursor||snapshot.nextCursor||{time:last.added_at,id:last.id});void update();}
   return;
  }
  const order=snapshot?.orders.find(i=>i.id===button.dataset.kitchenItem);
  if(!order||order.service_sector==='bar'||!['queued','preparing'].includes(order.kitchen_status)||
   isDigitalRestaurantItem(order)&&order.counter_status!=='pending'||client.isScreenLocked?.())return;
  if(globalThis.navigator?.onLine===false){notice='Ligue-se à internet e actualize a fila antes de preparar o artigo.';render();return;}
  const mutation=++loaded,business=businessId;
  busy=true;render();
  try{
   const ready=order.kitchen_status==='preparing';
   await client.kitchenUpdate(business,order.tab_id,order.id,ready?'ready':'preparing');
   if(signal.aborted||mutation!==loaded)return;
   busy=false;
   await update({report:ready?'Pedido marcado como pronto.':'Preparação iniciada.'});
  }catch{
   if(signal.aborted||mutation!==loaded)return;
   busy=false;
   await update({report:'Confira o estado do pedido antes de repetir.'});
  }
 },{signal});
 const timer=setInterval(()=>{
  if((today||pageHistory.length===1)&&!document.hidden)void update({quiet:true});
 },5000);
 signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
 startPreparationTimers(root,signal);
 void update();
 return ()=>controller.abort();
}
