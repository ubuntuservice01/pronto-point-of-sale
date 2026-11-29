import {refreshKitchenStatuses,startPreparationTimers} from './kitchen-timing.js';
import {esc} from './supabase-shop-core.js';
import {renderRestaurantTabs,restaurantServicePayload} from './restaurant-tabs-ui.js';

const messages={
 tab_open:'Atendimento aberto.',item_add:'Pedido registado.',bill_request:'O caixa foi avisado.',
 bill_resume:'Atendimento retomado.',counter_cancel:'Pedido de cancelamento registado.',tab_cancel:'Atendimento encerrado.'
};

export function mountComandaDashboard({root,client,account,onLogout}){
 const controller=new AbortController();
 const {signal}=controller;
 let businessId=account.grants[0].id,branchId='',branches=[],activeTabId='',snapshot=null;
 let notice='',busy=false,polling=false,sequence=0,pending=null;
 const render=()=>{
  if(signal.aborted)return;
  const focused=root.querySelector(':focus')?.id;
  const options=(list,selected)=>list.map(i=>'<option value="'+esc(i.id)+'"'+
   (i.id===selected?' selected':'')+'>'+esc(i.name)+'</option>').join('');
  root.innerHTML='<main class="shop-content"><section class="shop-box"><h2>Atendimento de mesas</h2>'+
   '<div class="shop-form">'+(account.grants.length>1?'<label>Empresa<select id="comanda-company">'+
   options(account.grants,businessId)+'</select></label>':'<p>'+esc(account.grants[0].name)+'</p>')+
   '<label>Balcão<select id="comanda-branch">'+options(branches,branchId)+'</select></label>'+
   '<button type="button" data-comanda-logout>Terminar sessão</button>'+
   '<p role="status">'+esc(notice)+'</p></div></section>'+
   renderRestaurantTabs({snapshot,products:snapshot?.products||[],role:'comanda',view:'restaurant',activeTabId})+'</main>';
  if(focused)root.querySelector('#'+CSS.escape(focused))?.focus();
 };
 const refresh=async(quiet=false,confirmed='')=>{
  if(signal.aborted||client.isScreenLocked?.()||busy||(quiet&&polling))return;
  const request=++sequence;
  if(quiet)polling=true;else busy=true;
  try{
   const allowed=await client.comandaBranches(businessId);
   if(signal.aborted||sequence!==request)return;
   const nextBranch=allowed.some(b=>b.id===branchId)?branchId:allowed[0]?.id||'';
   const next=nextBranch?await client.restaurantSnapshot(businessId,nextBranch):null;
   if(signal.aborted||sequence!==request||client.isScreenLocked?.())return;
   const changed=nextBranch!==branchId||JSON.stringify(next)!==JSON.stringify(snapshot)||
    JSON.stringify(allowed)!==JSON.stringify(branches);
   if(quiet&&nextBranch===branchId&&root.querySelector('form :focus, details[open]')){
    refreshKitchenStatuses(root,next?.tabs||[]);
    return;
   }
   if(nextBranch!==branchId)activeTabId='';
   branches=allowed;branchId=nextBranch;snapshot=next;
   if(!next?.tabs.some(t=>t.id===activeTabId&&t.state==='open'))activeTabId='';
   if(!quiet||changed){notice=confirmed||(!branches.length?'Nenhum balcão activo está atribuído a esta conta.':'');render();}
  }catch(error){
   if(signal.aborted||sequence!==request)return;
   if(error.message==='supabase_unauthorized'){controller.abort();onLogout();return;}
   snapshot=null;
   notice=error.detail==='restaurant_access_denied'?'Acesso indisponível. Confira o horário e as filiais atribuídas.':
    (confirmed?confirmed+' ':'')+'Não foi possível actualizar as comandas.';
   render();
  }finally{
   if(quiet)polling=false;else if(sequence===request)busy=false;
  }
 };
 root.addEventListener('change',event=>{
  const {id,value}=event.target;
  if(id==='comanda-tab'){activeTabId=value;render();return;}
  if(busy)return render();
  if(id==='comanda-company'&&account.grants.some(g=>g.id===value)){
   businessId=value;branchId='';branches=[];
  }else if(id==='comanda-branch'&&branches.some(b=>b.id===value)){
   branchId=value;
  }else return;
  activeTabId='';snapshot=null;render();void refresh();
 },{signal});
 root.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(button?.hasAttribute('data-comanda-logout')){
   controller.abort();try{await client.signOut();}finally{onLogout();}
  }else if(button?.hasAttribute('data-restaurant-refresh'))void refresh();
 },{signal});
 root.addEventListener('submit',async event=>{
  const form=event.target;
  const command=form.dataset.shopForm?.slice('restaurant_'.length);
  if(!Object.hasOwn(messages,command))return;
  event.preventDefault();
  if(busy||!snapshot||!branchId||client.isScreenLocked?.())return;
  let fields;
  try{fields=restaurantServicePayload(command,new FormData(form),snapshot,snapshot.products);}
  catch(error){notice=error.message;root.querySelector('[role="status"]').textContent=notice;return;}
  const payload={business_id:businessId,branch_id:branchId,...fields};
  const key=JSON.stringify([command,payload]);
  if(pending?.key!==key)pending={key,id:crypto.randomUUID()};
  sequence++;busy=true;
  try{
   const result=await client.restaurantAction(command,{...payload,operation_id:pending.id});
   if(signal.aborted)return;
   if(command==='tab_open')activeTabId=result.id;
   pending=null;form.reset();busy=false;
   await refresh(false,messages[command]);
  }catch(error){
   if(signal.aborted)return;
   const details={restaurant_bill_pending:'A conta já foi pedida. Retome o atendimento para adicionar pedidos.',
    restaurant_counter_invalid:'O estado da entrega mudou. Actualize a comanda antes de repetir.'};
   notice=details[error.detail]||'Não foi possível confirmar a operação. Actualize e verifique a comanda.';
   root.querySelector('[role="status"]').textContent=notice;
  }finally{busy=false;}
 },{signal});
 const timer=setInterval(()=>{if(!document.hidden)void refresh(true);},5000);
 signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
 startPreparationTimers(root,signal);
 render();void refresh();
 return ()=>controller.abort();
}
