import {renderRestaurantGuestAdmin} from './restaurant-guest-admin-ui.js';
import {restaurantGuestDecision,restaurantGuestTableLabel} from './restaurant-guest-admin-model.js';
import {downloadRestaurantQrPng,printRestaurantQrs} from './restaurant-qr.js';
import {renderRestaurantOrderQueue,restaurantOrderTableLabel,restaurantOrderDecision,
 normalizeRestaurantGuestOrderDecision,normalizeRestaurantGuestOrderLookup,createRestaurantOrderDecisionStore} from './restaurant-order-admin.js';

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
 showMessage=()=>{},confirm=async()=>false,windowImpl=globalThis.window,documentImpl=globalThis.document,
 orderDecisionStorage,cryptoObject=globalThis.crypto}){
 let scopeKey='',generation=0,qr=null,queue=null,orders=null,ordersError='',healthy=false,error='',working=false,pulling=false;
 let lastQrRead=0,failures=0,nextPoll=0,soundEnabled=false,audio=null,renderedSlot=null,renderedHTML='';
 let attempt=null,attemptLoaded=false,attemptStorageError='',readyBaseline=false;
 const announced=new Set(),selectedTables=new Set(),orderDrafts=new Map();
 const decisionStore=createRestaurantOrderDecisionStore({storage:orderDecisionStorage,cryptoObject});
 const context=()=>getContext();
 const eligible=c=>Boolean(c?.enabled&&!c.blocked&&c.businessId&&c.branchId&&
  ['owner','manager','cashier'].includes(c.role)&&typeof client.restaurantGuestQueue==='function'&&typeof client.restaurantTableQr==='function');
 const decisionsAvailable=()=>typeof client.restaurantGuestOrderDecide==='function'&&typeof client.restaurantGuestOrderLookup==='function';
 const key=c=>eligible(c)?[c.userId,c.businessId,c.branchId,c.role].join(':'):'';
 function reset(){
  generation++;scopeKey='';qr=null;queue=null;orders=null;ordersError='';healthy=false;error='';working=false;pulling=false;
  lastQrRead=0;nextPoll=0;failures=0;announced.clear();selectedTables.clear();orderDrafts.clear();
  attempt=null;attemptLoaded=false;attemptStorageError='';readyBaseline=false;renderedSlot=null;renderedHTML='';
 }
 function scoped(){
  const c=context(),k=key(c);if(k!==scopeKey){reset();scopeKey=k;}
  if(k&&!attemptLoaded&&decisionsAvailable()){
   attemptLoaded=true;
   try{const saved=decisionStore.read(k);if(saved)attempt={...saved,phase:'uncertain',decision:null};}
   catch{attemptStorageError='O navegador não consegue recuperar a referência da decisão. Active o armazenamento antes de confirmar pedidos.';}
  }
  return c;
 }
 const current=(k,g)=>!signal.aborted&&key(context())===k&&scopeKey===k&&generation===g;
 const getQueue=()=>{const c=scoped();return eligible(c)?queue:null;};
 const getOrders=()=>{const c=scoped();return eligible(c)?orders:null;};
 function keepOrderDraft(form){
  const row=orders?.orders.find(order=>order.id===form.dataset.orderId);
  if(!row||row.status!=='pending'||String(row.revision)!==form.elements.revision?.value)return;
  orderDrafts.set(row.id,{revision:row.revision,accepted:Array.from(form.querySelectorAll('[name=accepted]:checked')).map(input=>Number(input.value)),
   reason:form.elements.reason?.value||'',confirmed:form.elements.confirmed?.checked===true});
 }
 function reconcileOrderDrafts(){
  for(const [id,draft] of orderDrafts){const row=orders?.orders.find(order=>order.id===id);if(!row||row.status!=='pending'||row.revision!==draft.revision)orderDrafts.delete(id);}
 }
 function restoreOrderFocus(saved){
  if(!saved)return;
  const form=Array.from(root.querySelectorAll('[data-order-form="decide"]')).find(form=>form.dataset.orderId===saved.id&&form.elements.revision?.value===saved.revision);
  const field=form&&Array.from(form.elements).find(field=>field.name===saved.name&&(saved.name!=='accepted'||field.value===saved.value));
  if(!field||field.disabled)return;
  field.focus({preventScroll:true});
  if(saved.start!==null)try{field.setSelectionRange(saved.start,saved.end);}catch{}
 }
 function render({force=false}={}){
  const c=scoped(),slot=root.querySelector('[data-restaurant-guest-admin]');
  root.querySelectorAll('[data-restaurant-guest-counts]').forEach(node=>{
   node.textContent=[restaurantGuestTableLabel(eligible(c)?queue:null,node.dataset.restaurantGuestCounts),
    restaurantOrderTableLabel(eligible(c)?orders:null,node.dataset.restaurantGuestCounts)].filter(Boolean).join(' · ');
   node.hidden=!node.textContent;
  });
  if(!slot)return;
  if(!eligible(c)){slot.replaceChildren();return;}
  const active=documentImpl.activeElement;
  const activeForm=active?.closest?.('[data-order-form="decide"]');
  const focus=!force&&activeForm&&slot.contains(activeForm)?{id:activeForm.dataset.orderId,revision:activeForm.elements.revision?.value,
   name:active.name,value:active.value,start:active.selectionStart??null,end:active.selectionEnd??null}:null;
  const orderHTML=typeof client.restaurantGuestOrderQueue==='function'?renderRestaurantOrderQueue({queue:orders,role:c.role,
   error:[ordersError,attemptStorageError].filter(Boolean).join(' '),busy:working||!healthy||!c.online||!!attemptStorageError,
   recoveryBusy:working||!c.online,decisionsEnabled:decisionsAvailable(),drafts:orderDrafts,attempt}):'';
  if(slot!==renderedSlot||!slot.querySelector('[data-restaurant-access-panel]')){
   slot.innerHTML='<div data-restaurant-order-panel></div><div data-restaurant-access-panel></div>';
   renderedSlot=slot;renderedHTML='';
  }
  const orderPanel=slot.querySelector('[data-restaurant-order-panel]'),accessPanel=slot.querySelector('[data-restaurant-access-panel]');
  if(orderPanel.innerHTML!==orderHTML){orderPanel.innerHTML=orderHTML;restoreOrderFocus(focus);}
  // activeElement also covers a form being edited while the browser window
  // itself loses focus. Updating orders must never erase that access form.
  const editingAccess=!force&&active&&accessPanel.contains(active)&&active.closest('form');
  const html=renderRestaurantGuestAdmin({qr,queue,role:c.role,soundEnabled,
   businessName:qr?.business_name||c.businessName,branchName:qr?.branch_name||c.branchName,
   premiumActive:queue?.premium_active===true,busy:working});
  const fingerprint=html+'|'+healthy;
  if(!editingAccess&&fingerprint!==renderedHTML){
   accessPanel.innerHTML=html;renderedHTML=fingerprint;
   accessPanel.querySelectorAll('[data-guest-qr-select]').forEach(input=>{input.checked=!input.disabled&&selectedTables.has(input.value);});
  }
  let status=accessPanel.querySelector('[data-guest-connection]');
  if(!status){status=documentImpl.createElement('p');status.dataset.guestConnection='';status.className='shop-help';status.setAttribute('role','status');accessPanel.prepend(status);}
  status.textContent=error||(!healthy?'A consultar acessos da filial…':'');status.hidden=!status.textContent;
  if(!healthy){
   accessPanel.querySelectorAll('button').forEach(button=>{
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
   reconcileOrderDrafts();
   ordersError=results[2].status==='rejected'?'Não foi possível confirmar os pedidos recebidos. Actualize a fila.':'';
   const unseen=queue.sessions.filter(s=>s.status==='pending'&&!announced.has(s.id));
   const unseenOrders=(orders?.orders||[]).filter(order=>order.status==='pending'&&!announced.has('order:'+order.id));
   const readyKeys=(orders?.orders||[]).flatMap(order=>(order.items||[]).filter(item=>item.service_status==='ready').map(item=>'order:'+order.id+':'+item.line_index+':ready'));
   const newlyReady=readyBaseline&&readyKeys.some(id=>!announced.has(id));
   queue.sessions.forEach(s=>announced.add(s.id));
   (orders?.orders||[]).forEach(order=>announced.add('order:'+order.id));
   readyKeys.forEach(id=>announced.add(id));if(orders)readyBaseline=true;
   if(announced.size>15000){const keep=new Set([...queue.sessions.map(s=>s.id),...(orders?.orders||[]).map(order=>'order:'+order.id),...readyKeys]);for(const id of announced)if(!keep.has(id))announced.delete(id);}
   if(unseen.length||unseenOrders.length||newlyReady)beep();
   healthy=true;failures=0;nextPoll=Date.now()+3000;
   error=results[1].status==='rejected'?'A fila está actualizada. Não foi possível carregar os QR; actualize para imprimir.':'';
   onChange(queue);render({force:interactive});
  }catch(e){
   if(!current(k,g))return;
   healthy=false;failures++;nextPoll=Date.now()+Math.min(30000,3000*2**Math.min(failures,3));
   error='Sem confirmação actual do servidor. As decisões ficam bloqueadas até actualizar.';
   orders=null;ordersError='Não foi possível confirmar os pedidos recebidos. Actualize a fila.';
   orderDrafts.clear();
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
 function orderDecisionMessage(error){
  const code=error?.detail||error?.message||'';
  if(/reconfirmation_required/.test(code))return 'A ementa, o preço ou as condições dos artigos mudaram. Peça ao cliente para actualizar a ementa e confirmar um novo pedido. Consulte o resultado antes de decidir a rejeição deste pedido.';
  if(/storage|crypto/.test(code))return 'O navegador não consegue guardar a referência desta decisão. Active o armazenamento do site antes de confirmar pedidos.';
  if(/unavailable|stock/.test(code))return 'Um artigo está indisponível. Consulte o resultado e confira com o cliente quais as linhas que ainda pode aceitar.';
  if(/conflict|revision/.test(code))return 'O pedido pode ter sido decidido por outro colaborador. Consulte o resultado antes de continuar.';
  return errorMessage(error);
 }
 function applyOrderSnapshot(snapshot){
  const previous=orders?.orders.find(row=>row.id===snapshot.id);if(!previous)return;
  const difference=(snapshot.status==='pending'?1:0)-(previous.status==='pending'?1:0);
  orders={...orders,orders:orders.orders.map(row=>row.id===snapshot.id?{...row,...snapshot}:row),pending_count:Math.max(0,orders.pending_count+difference)};
  reconcileOrderDrafts();onChange(queue);
 }
 function clearAttempt(k){
  if(!attempt)return true;
  if(!decisionStore.clear(k,attempt.key)){
   attempt={...attempt,phase:'uncertain'};
   attemptStorageError='A decisão foi consultada, mas o navegador não conseguiu concluir a recuperação. Consulte novamente antes de decidir outro pedido.';
   return false;
  }
  attempt=null;attemptStorageError='';return true;
 }
 async function announceDecision(snapshot,{other=false}={}){
  const messages={accepted:'Pedido aceite. As linhas foram acrescentadas à comanda e encaminhadas para preparação.',
   partially_accepted:'Pedido aceite parcialmente. As linhas seleccionadas foram acrescentadas à comanda; o motivo das restantes ficou disponível ao cliente.',
   rejected:'Pedido rejeitado. O motivo ficou disponível ao cliente.',cancelled:'Este pedido ficou sem efeito. Confira o atendimento com o cliente.'};
  showMessage((other?'Outro colaborador ou uma alteração do atendimento definiu o resultado. ':'')+(messages[snapshot.status]||'O estado do pedido foi actualizado.'));
  try{await onMutation({action:'order-decision',orderId:snapshot.id,status:snapshot.status});}
  catch{showMessage('A decisão está registada. Actualize a comanda para consultar os artigos.',true);}
 }
 async function submitOrderAttempt(){
  const c=scoped();if(!eligible(c)||!decisionsAvailable()||signal.aborted||c.busy||!c.online||working||!attempt?.decision)return;
  const k=scopeKey,g=++generation,operation=attempt;
  pulling=false;working=true;attempt={...operation,phase:'submitting',lookedUp:null};render({force:true});
  try{
   const result=normalizeRestaurantGuestOrderDecision(await client.restaurantGuestOrderDecide(c.businessId,c.branchId,{...operation.decision,key:operation.key}));
   if(!current(k,g))return;
   if(result.id!==operation.orderId||result.decision_key!==operation.key||result.status==='pending'||result.revision<=operation.revision)throw Error('restaurant_order_response');
   applyOrderSnapshot(result);
   if(clearAttempt(k))await announceDecision(result);
   else showMessage(attemptStorageError,true);
  }catch(e){
   if(!current(k,g))return;
   attempt={...operation,phase:'uncertain',lookedUp:null};
   showMessage(orderDecisionMessage(e)+' A referência foi conservada para consultar o resultado.',true);
  }finally{
   if(current(k,g)){working=false;await refresh({interactive:true});render({force:true});}
  }
 }
 async function handleOrderDecision(form,action){
  const c=scoped();if(!eligible(c)||!decisionsAvailable()||signal.aborted||c.busy||working)return;
  if(attempt)return showMessage('Consulte primeiro o resultado da decisão anterior.',true);
  if(!healthy||!orders||!c.online||attemptStorageError)return showMessage(attemptStorageError||'Ligue-se à internet e actualize os pedidos antes de decidir.',true);
  keepOrderDraft(form);
  const row=orders.orders.find(order=>order.id===form.dataset.orderId);let decision;
  try{
   decision=restaurantOrderDecision(new FormData(form),action,row);
   attempt={...decisionStore.begin(scopeKey,decision.orderId,decision.revision),decision,phase:'uncertain',lookedUp:null};
  }catch(e){return showMessage(/^restaurant_/.test(e.message)?orderDecisionMessage(e):e.message,true);}
  await submitOrderAttempt();
 }
 async function recoverOrderDecision(){
  const c=scoped();if(!eligible(c)||!decisionsAvailable()||signal.aborted||c.busy||working||!attempt)return;
  if(!c.online)return showMessage('Ligue-se à internet para consultar o resultado da decisão.',true);
  const k=scopeKey,g=++generation,operation=attempt;
  pulling=false;working=true;attempt={...operation,phase:'reading',lookedUp:null};render({force:true});
  try{
   const value=normalizeRestaurantGuestOrderLookup(await client.restaurantGuestOrderLookup(c.businessId,c.branchId,{orderId:operation.orderId,key:operation.key}));
   if(!current(k,g))return;
   const result=value.order;
   if(result.id!==operation.orderId||value.matched!==(result.decision_key===operation.key))throw Error('restaurant_order_response');
   applyOrderSnapshot(result);
   if(value.matched){
    if(result.status==='pending'||result.revision<=operation.revision)throw Error('restaurant_order_response');
    if(clearAttempt(k))await announceDecision(result);else showMessage(attemptStorageError,true);
   }else if(result.status!=='pending'||result.revision!==operation.revision){
    if(clearAttempt(k))await announceDecision(result,{other:true});else showMessage(attemptStorageError,true);
   }else{
    attempt={...operation,phase:'retryable',lookedUp:{revision:result.revision,status:result.status}};
    showMessage('A consulta ainda não encontrou esta decisão. A tentativa anterior pode concluir; confirme o próximo passo no painel.');
   }
  }catch(e){
   if(!current(k,g))return;
   attempt={...operation,phase:'uncertain',lookedUp:null};showMessage(orderDecisionMessage(e),true);
  }finally{
   if(current(k,g)){working=false;await refresh({interactive:true});render({force:true});}
  }
 }
 async function handleOrderAction(action){
  const c=scoped();if(!eligible(c)||!decisionsAvailable()||signal.aborted||c.busy||working)return;
  if(action==='recover')return recoverOrderDecision();
  if(!c.online||attempt?.phase!=='retryable')return;
  if(action==='retry'&&attempt.decision)return submitOrderAttempt();
  if(action==='new-decision'&&attempt.lookedUp?.status==='pending'&&attempt.lookedUp.revision===attempt.revision){
   const id=attempt.orderId;
   if(!clearAttempt(scopeKey)){showMessage(attemptStorageError,true);render({force:true});return;}
   orderDrafts.delete(id);showMessage('Confira novamente as linhas e confirme presencialmente com o cliente. A decisão anterior ainda pode concluir antes desta.');
   await refresh({interactive:true});render({force:true});
  }
 }
 root.addEventListener('click',event=>{
  const orderButton=event.target.closest?.('button[data-order-admin-action]');
  if(orderButton){event.preventDefault();event.stopImmediatePropagation();void handleOrderAction(orderButton.dataset.orderAdminAction);return;}
  const button=event.target.closest?.('button[data-guest-action]');if(!button)return;
  event.preventDefault();event.stopImmediatePropagation();void handleClick(button);
 },{capture:true,signal});
 root.addEventListener('submit',event=>{
  const form=event.target;
  if(form.matches?.('[data-order-form="decide"]')){event.preventDefault();event.stopImmediatePropagation();void handleOrderDecision(form,event.submitter?.value);return;}
  if(!form.matches?.('[data-guest-form="decide"]'))return;
  event.preventDefault();event.stopImmediatePropagation();void handleDecision(form,event.submitter?.value);
 },{capture:true,signal});
 root.addEventListener('change',event=>{
  const orderForm=event.target.closest?.('[data-order-form="decide"]');
  if(orderForm){
   if(event.target.name==='accepted'&&orderForm.elements.confirmed)orderForm.elements.confirmed.checked=false;
   keepOrderDraft(orderForm);render();return;
  }
  if(event.target.matches?.('[data-guest-qr-select]')){
   if(event.target.checked)selectedTables.add(event.target.value);else selectedTables.delete(event.target.value);
  }
 },{signal});
 root.addEventListener('input',event=>{const form=event.target.closest?.('[data-order-form="decide"]');if(form)keepOrderDraft(form);},{signal});
 const timer=setInterval(()=>{if(Date.now()>=nextPoll)void refresh();},1000);
 documentImpl.addEventListener('visibilitychange',()=>{if(!documentImpl.hidden)void refresh({includeQrs:true});},{signal});
 windowImpl.addEventListener('online',()=>void refresh({includeQrs:true}),{signal});
 signal.addEventListener('abort',()=>{clearInterval(timer);reset();soundEnabled=false;void audio?.close().catch(()=>{});},{once:true});
 return {refresh,render,reset,getQueue,getOrders};
}
