import {renderRestaurantGuestAdmin} from './restaurant-guest-admin-ui.js';
import {restaurantGuestDecision,restaurantGuestTableLabel} from './restaurant-guest-admin-model.js';
import {downloadRestaurantQrPng,printRestaurantQrs} from './restaurant-qr.js';
import {renderRestaurantOrderQueue,restaurantOrderTableLabel} from './restaurant-order-admin.js';

const errorMessage=error=>{
 const code=error?.detail||error?.message||'';
 if(/revision|conflict|stale|changed/.test(code))return 'Este registo foi alterado. Actualize a fila e confirme novamente.';
 if(/premium|entitlement/.test(code))return 'O Restaurante Premium não está activo. Pode terminar ou revogar os acessos existentes.';
 if(/closed|bill|payment/.test(code))return 'A comanda está em fecho. Confira o atendimento antes de autorizar.';
 if(/scope|denied|forbidden|unauthorized|locked/.test(code))return 'O seu acesso a esta operação não está disponível. Actualize os dados.';
 return 'Não foi possível confirmar a operação. Actualize a fila antes de tentar novamente.';
};
const printErrorMessage=error=>({
 restaurant_qr_popup_blocked:'Permita janelas de impressão neste navegador e tente novamente.',
 restaurant_qr_origin_invalid:'O QR precisa de um endereço público HTTPS válido. Contacte o responsável pelo site.',
 restaurant_qr_scope_changed:'A filial ou a sessão mudou. Seleccione novamente a mesa.'
})[error?.message]||'Não foi possível preparar os códigos QR. Actualize os dados e tente novamente.';

// This controller owns only the Premium panel. Conventional sales and table
// operations remain in the existing dashboard and are never replayed here.
export function createRestaurantGuestAdmin({root,client,getContext,signal,onChange=()=>{},onMutation=()=>{},
 showMessage=()=>{},confirm=async()=>false,windowImpl=globalThis.window,documentImpl=globalThis.document}){
 let scopeKey='',generation=0,qr=null,queue=null,orders=null,ordersError='',healthy=false,error='',working=false,pulling=false;
 let lastQrRead=0,failures=0,nextPoll=0,soundEnabled=false,audio=null,renderedSlot=null,renderedHTML='';
 const announced=new Set(),selectedTables=new Set();
 const context=()=>getContext();
 const eligible=c=>Boolean(c?.enabled&&!c.blocked&&c.businessId&&c.branchId&&
  ['owner','manager','cashier'].includes(c.role)&&typeof client.restaurantGuestQueue==='function'&&typeof client.restaurantTableQr==='function');
 const key=c=>eligible(c)?[c.userId,c.businessId,c.branchId,c.role].join(':'):'';
 function reset(){
  generation++;scopeKey='';qr=null;queue=null;orders=null;ordersError='';healthy=false;error='';working=false;pulling=false;
  lastQrRead=0;nextPoll=0;failures=0;announced.clear();selectedTables.clear();renderedSlot=null;renderedHTML='';
 }
 function scoped(){const c=context(),k=key(c);if(k!==scopeKey){reset();scopeKey=k;}return c;}
 const current=(k,g)=>!signal.aborted&&key(context())===k&&scopeKey===k&&generation===g;
 const getQueue=()=>{const c=scoped();return eligible(c)?queue:null;};
 const getOrders=()=>{const c=scoped();return eligible(c)?orders:null;};
 function render({force=false}={}){
  const c=scoped(),slot=root.querySelector('[data-restaurant-guest-admin]');
  root.querySelectorAll('[data-restaurant-guest-counts]').forEach(node=>{
   node.textContent=[restaurantGuestTableLabel(eligible(c)?queue:null,node.dataset.restaurantGuestCounts),
    restaurantOrderTableLabel(eligible(c)?orders:null,node.dataset.restaurantGuestCounts)].filter(Boolean).join(' · ');
   node.hidden=!node.textContent;
  });
  if(!slot)return;
  if(!eligible(c)){slot.replaceChildren();return;}
  const orderHTML=typeof client.restaurantGuestOrderQueue==='function'?renderRestaurantOrderQueue({queue:orders,role:c.role,error:ordersError}):'';
  // Polls must not erase a physical-confirmation checkbox or a reason being typed.
  // Order reads have their own region so a failed/stale order list is still
  // cleared while the cashier is completing an access-confirmation form.
  // activeElement remains the editing control when the browser window loses
  // focus; the CSS :focus pseudo-class is not consistent in that situation.
  const active=documentImpl.activeElement;
  if(!force&&slot===renderedSlot&&active&&slot.contains(active)&&active.closest('form')){
   const panel=slot.querySelector('[data-restaurant-order-panel]');
   if(panel&&panel.innerHTML!==orderHTML){panel.innerHTML=orderHTML;renderedHTML='';}
   return;
  }
  const html='<div data-restaurant-order-panel>'+orderHTML+'</div>'+renderRestaurantGuestAdmin({qr,queue,role:c.role,soundEnabled,
   businessName:qr?.business_name||c.businessName,branchName:qr?.branch_name||c.branchName,
   premiumActive:queue?.premium_active===true,busy:working});
  const fingerprint=html+'|'+healthy;
  if(slot!==renderedSlot||fingerprint!==renderedHTML){
   slot.innerHTML=html;renderedSlot=slot;renderedHTML=fingerprint;
   slot.querySelectorAll('[data-guest-qr-select]').forEach(input=>{input.checked=!input.disabled&&selectedTables.has(input.value);});
  }
  let status=slot.querySelector('[data-guest-connection]');
  if(!status){status=documentImpl.createElement('p');status.dataset.guestConnection='';status.className='shop-help';status.setAttribute('role','status');slot.prepend(status);}
  status.textContent=error||(!healthy?'A consultar acessos da filial…':'');status.hidden=!status.textContent;
  if(!healthy){
   slot.querySelectorAll('button').forEach(button=>{
    if(!['refresh','sound'].includes(button.dataset.guestAction))button.disabled=true;
   });
  }
 }
 function beep(){
  if(!soundEnabled||audio?.state!=='running'||documentImpl.hidden||!eligible(context()))return;
  try{
   const oscillator=audio.createOscillator(),gain=audio.createGain(),start=audio.currentTime;
   oscillator.type='sine';oscillator.frequency.value=740;
   gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.08,start+.015);
   gain.gain.exponentialRampToValueAtTime(.001,start+.22);
   oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(start);oscillator.stop(start+.24);
   oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
  }catch{soundEnabled=false;render();}
 }
 async function refresh({includeQrs=false,interactive=false,force=false}={}){
  const c=scoped();
  if(signal.aborted||!eligible(c)||!c.online||pulling||working||(!force&&c.busy)||(!interactive&&documentImpl.hidden))return;
  const k=scopeKey,g=generation;pulling=true;
  const readQrs=includeQrs||!qr||Date.now()-lastQrRead>30000;
  try{
   const results=await Promise.allSettled([client.restaurantGuestQueue(c.businessId,c.branchId),
    readQrs?client.restaurantTableQr(c.businessId,c.branchId):Promise.resolve(qr),
    typeof client.restaurantGuestOrderQueue==='function'?client.restaurantGuestOrderQueue(c.businessId,c.branchId):Promise.resolve(null)]);
   if(!current(k,g))return;
   if(results[0].status==='rejected')throw results[0].reason;
   queue=results[0].value;
   if(results[1].status==='fulfilled'){qr=results[1].value;if(readQrs)lastQrRead=Date.now();}
   else{qr=null;lastQrRead=0;}
   orders=results[2].status==='fulfilled'?results[2].value:null;
   ordersError=results[2].status==='rejected'?'Não foi possível confirmar os pedidos recebidos. Actualize a fila.':'';
   const unseen=queue.sessions.filter(s=>s.status==='pending'&&!announced.has(s.id));
   const unseenOrders=(orders?.orders||[]).filter(order=>order.status==='pending'&&!announced.has('order:'+order.id));
   queue.sessions.forEach(s=>announced.add(s.id));
   (orders?.orders||[]).forEach(order=>announced.add('order:'+order.id));
   if(announced.size>3000){const keep=new Set([...queue.sessions.map(s=>s.id),...(orders?.orders||[]).map(order=>'order:'+order.id)]);for(const id of announced)if(!keep.has(id))announced.delete(id);}
   if(unseen.length||unseenOrders.length)beep();
   healthy=true;failures=0;nextPoll=Date.now()+3000;
   error=results[1].status==='rejected'?'A fila está actualizada. Não foi possível carregar os QR; actualize para imprimir.':'';
   onChange(queue);render({force:interactive});
  }catch(e){
   if(!current(k,g))return;
   healthy=false;failures++;nextPoll=Date.now()+Math.min(30000,3000*2**Math.min(failures,3));
   error='Sem confirmação actual do servidor. As decisões ficam bloqueadas até actualizar.';
   orders=null;ordersError='Não foi possível confirmar os pedidos recebidos. Actualize a fila.';
   if(/forbidden|denied|unauthorized|locked/.test(e?.detail||e?.message||'')){queue=null;qr=null;onChange(null);}
   else onChange(queue);
   render({force:true});if(interactive)showMessage(error,true);
  }finally{if(current(k,g))pulling=false;}
 }
 async function toggleSound(){
  if(soundEnabled){soundEnabled=false;render({force:true});return;}
  try{
   const Audio=windowImpl.AudioContext||windowImpl.webkitAudioContext;
   if(!Audio)throw Error('unavailable');
   if(!audio||audio.state==='closed')audio=new Audio();
   await audio.resume();if(signal.aborted)return;
   if(audio.state!=='running')throw Error('blocked');
   soundEnabled=true;beep();render({force:true});
  }catch{soundEnabled=false;showMessage('O navegador bloqueou o som. Os alertas visuais continuam disponíveis; tente activar o som novamente.',true);render({force:true});}
 }
 async function handleClick(button){
  const c=scoped(),action=button.dataset.guestAction;
  if(!eligible(c)||signal.aborted||c.busy||working)return;
  if(action==='sound')return toggleSound();
  if(action==='refresh')return refresh({includeQrs:true,interactive:true});
  if(!healthy||!c.online)return showMessage('Ligue-se à internet e actualize os acessos antes de continuar.',true);
  const table=qr?.tables.find(row=>row.table_id===button.dataset.tableId),k=scopeKey;let g=generation;
  const isCurrent=()=>current(k,g)&&!context().busy&&context().online;
  if(['print','print-all','print-selected','png'].includes(action)){
   const chosen=new Set(Array.from(root.querySelectorAll('[data-guest-qr-select]:checked')).map(input=>input.value));
   const tables=action==='print'||action==='png'?[table]:qr?.tables.filter(row=>row.active&&row.slug&&(action==='print-all'||chosen.has(row.table_id)));
   if(!tables?.length||tables.some(row=>!row?.active||!row.slug))return showMessage('Seleccione pelo menos uma mesa com QR activo.',true);
   const options={businessName:qr.business_name,branchName:qr.branch_name,isCurrent};
   try{
    if(action==='png')await downloadRestaurantQrPng({...options,table});
    else await printRestaurantQrs({...options,tables});
   }catch(e){if(current(k,g))showMessage(printErrorMessage(e),true);}
   return;
  }
  if(!['ensure','enable','disable','rotate'].includes(action)||!['owner','manager'].includes(c.role))return;
  if(action!=='ensure'&&!table)return;
  const confirmation=action==='rotate'?'Substituir o QR desta mesa? O QR impresso anterior deixa de funcionar e os acessos desta mesa serão revogados.':
   action==='disable'?'Desactivar o QR desta mesa e revogar os acessos associados?':null;
  // A response started before this decision may describe an old QR/status.
  // Invalidate that read, including its finally handler, before any await.
  g=++generation;pulling=false;working=true;render({force:true});
  try{
   if(confirmation&&!await confirm(confirmation))return;
   if(!current(k,g)||context().busy||!context().online)return;
   const nextQr=await client.restaurantTableQr(c.businessId,c.branchId,action,table?.table_id||null,table?.revision??null);
   if(!current(k,g))return;
   qr=nextQr;
   showMessage(action==='ensure'?'QR permanentes preparados. Já pode descarregar ou imprimir.':'QR da mesa actualizado.');
  }catch(e){if(current(k,g))showMessage(errorMessage(e),true);}
  finally{if(current(k,g)){working=false;await refresh({includeQrs:true,interactive:true});render({force:true});}}
 }
 async function handleDecision(form,action){
  const c=scoped();if(!eligible(c)||signal.aborted||c.busy||working)return;
  if(!healthy||!c.online)return showMessage('Ligue-se à internet e actualize a fila antes de decidir.',true);
  let decision;
  try{decision=restaurantGuestDecision(new FormData(form),action);}catch(e){return showMessage(e.message,true);}
  const row=queue?.sessions.find(s=>s.id===decision.sessionId);
  if(!row||row.revision!==decision.revision)return showMessage('A sessão mudou. Actualize a fila antes de decidir.',true);
  const k=scopeKey,g=++generation;pulling=false;working=true;render({force:true});
  try{
   await client.restaurantGuestDecide(c.businessId,c.branchId,decision);
   if(!current(k,g))return;
   showMessage(({approve:'Cliente autorizado presencialmente.',reject:'Solicitação rejeitada.',revoke:'Acesso revogado.',block:'Sessão bloqueada.'})[action]);
   await onMutation({action,sessionId:row.id});
  }catch(e){if(current(k,g))showMessage(errorMessage(e),true);}
  finally{if(current(k,g)){working=false;await refresh({interactive:true});render({force:true});}}
 }
 root.addEventListener('click',event=>{
  const button=event.target.closest?.('button[data-guest-action]');if(!button)return;
  event.preventDefault();event.stopImmediatePropagation();void handleClick(button);
 },{capture:true,signal});
 root.addEventListener('submit',event=>{
  const form=event.target;if(!form.matches?.('[data-guest-form="decide"]'))return;
  event.preventDefault();event.stopImmediatePropagation();void handleDecision(form,event.submitter?.value);
 },{capture:true,signal});
 root.addEventListener('change',event=>{
  if(event.target.matches?.('[data-guest-qr-select]')){
   if(event.target.checked)selectedTables.add(event.target.value);else selectedTables.delete(event.target.value);
  }
 },{signal});
 const timer=setInterval(()=>{if(Date.now()>=nextPoll)void refresh();},1000);
 documentImpl.addEventListener('visibilitychange',()=>{if(!documentImpl.hidden)void refresh({includeQrs:true});},{signal});
 windowImpl.addEventListener('online',()=>void refresh({includeQrs:true}),{signal});
 signal.addEventListener('abort',()=>{clearInterval(timer);reset();soundEnabled=false;void audio?.close().catch(()=>{});},{once:true});
 return {refresh,render,reset,getQueue,getOrders};
}
