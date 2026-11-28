import {esc} from './supabase-shop-core.js';

const clock=new Intl.DateTimeFormat('pt-MZ',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Maputo'});

export function renderKitchenQueue({snapshot,grants,businessId,branchId,page,busy,notice}){
 const businesses=grants.map(g=>'<option value="'+esc(g.id)+'"'+(g.id===businessId?' selected':'')+'>'+esc(g.name)+'</option>').join('');
 const options=(snapshot?.branches||[]).map(b=>'<option value="'+esc(b.id)+'"'+
  (b.id===branchId?' selected':'')+'>'+esc(b.name)+'</option>').join('');
 const orders=(snapshot?.orders||[]).map(order=>{
  const preparing=order.kitchen_status==='preparing';
  return '<article class="cash-session-card"><div class="cash-session-heading"><strong>'+
   esc(order.branch_name)+' · '+esc(order.order_label)+'</strong><span class="credit-tag">'+
   (preparing?'Em preparação':'Na fila')+'</span></div>'+
   '<h3>'+esc(order.quantity)+' '+esc(order.unit)+' · '+esc(order.product_name)+'</h3>'+
   (order.kitchen_note?'<p>'+esc(order.kitchen_note)+'</p>':'')+
   '<p class="shop-help">Enviado às '+esc(clock.format(new Date(order.added_at)))+'</p>'+
   '<button type="button" data-kitchen-item="'+esc(order.id)+'"'+(busy?' disabled':'')+'>'+
   (preparing?'Marcar como pronto':'Começar preparação')+'</button></article>';
 }).join('');
 return '<main class="shop-content"><section class="shop-box"><h2>Cozinha</h2>'+
  '<div class="shop-form">'+(grants.length>1?'<label>Empresa<select id="kitchen-company">'+businesses+'</select></label>':
   '<p>'+esc(grants[0]?.name)+'</p>')+
  '<label>Balcão<select id="kitchen-branch"><option value="">Todos os balcões autorizados</option>'+
  options+'</select></label></div>'+
  '<div class="credit-debt-actions"><button type="button" data-kitchen-refresh'+(busy?' disabled':'')+'>Actualizar</button>'+
  '<button type="button" data-kitchen-logout>Terminar sessão</button></div>'+
  '<p role="status">'+esc(notice)+'</p></section>'+
  '<section class="shop-box"><h3>Pedidos a preparar</h3>'+
  (orders||'<p class="shop-help">'+(snapshot?.branches.length?'Não há pedidos nesta página.':
   snapshot?'Nenhum balcão activo foi atribuído a esta conta.':'A consultar os balcões autorizados.')+'</p>')+
  '<div class="credit-debt-actions">'+(page>0?'<button type="button" data-kitchen-previous'+(busy?' disabled':'')+'>Anterior</button>':'')+
  (snapshot?.has_more?'<button type="button" data-kitchen-next'+(busy?' disabled':'')+'>Seguinte</button>':'')+
  '</div></section></main>';
}

export function mountKitchenDashboard({root,client,account,onLogout}){
 const controller=new AbortController();
 const {signal}=controller;
 const grants=account.grants.filter(g=>g.role==='kitchen');
 let businessId=grants[0].id,branchId='',snapshot=null,notice='',busy=false;
 let pageHistory=[null],loaded=0,polling=false;
 const render=()=>{
  if(signal.aborted)return;
  const active=root.querySelector(':focus');
  const focusId=active?.id;
  root.innerHTML=renderKitchenQueue({snapshot,grants,businessId,branchId,page:pageHistory.length-1,busy,notice});
  if(focusId)root.querySelector('#'+CSS.escape(focusId))?.focus();
 };
 const load=async({quiet=false,report='' }={})=>{
  if(busy||(quiet&&polling)||signal.aborted||client.isScreenLocked?.())return false;
  if(quiet)polling=true;
  const sequence=++loaded,business=businessId,branch=branchId;
  if(!quiet){busy=true;notice='A consultar pedidos…';render();}
  try{
   const cursor=pageHistory.at(-1);
   const result=await client.kitchenQueue(business,branch||null,cursor);
   if(signal.aborted||sequence!==loaded||client.isScreenLocked?.())return false;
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
  if(button.hasAttribute('data-kitchen-refresh')){pageHistory=[null];void update();return;}
  if(button.hasAttribute('data-kitchen-previous')){if(pageHistory.length>1)pageHistory.pop();void update();return;}
  if(button.hasAttribute('data-kitchen-next')){
   const last=snapshot?.orders.at(-1);
   if(snapshot?.has_more&&last){pageHistory.push({time:last.added_at,id:last.id});void update();}
   return;
  }
  const order=snapshot?.orders.find(i=>i.id===button.dataset.kitchenItem);
  if(!order)return;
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
  if(pageHistory.length===1&&!document.hidden)void update({quiet:true});
 },5000);
 signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
 void update();
 return ()=>controller.abort();
}
