import {renderPublicMenu,clearPublicMenu} from './restaurant-menu-public.js';
import {createRestaurantCart,normalizeRestaurantCart,addRestaurantCartItem,updateRestaurantCartItem,removeRestaurantCartItem,restaurantCartPayload,normalizeRestaurantGuestIdentity} from './restaurant-cart.js';
import {normalizeRestaurantGuestEta,restaurantEtaText} from './restaurant-guest-eta.js';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const endedSessions=new Set(['rejected','blocked','expired','revoked','closed']);
const orderStatuses=new Set(['pending','accepted','partially_accepted','rejected','cancelled']);
const serviceStatuses=new Set(['queued','preparing','ready','delivered','cancelled']);
const orderLabels={pending:'A aguardar confirmação do balcão',accepted:'Pedido aceite pelo balcão',partially_accepted:'Pedido aceite parcialmente',rejected:'Pedido rejeitado pelo balcão',cancelled:'Pedido sem efeito'};
const decisionLabels={pending:'A aguardar decisão',accepted:'Aceite pelo balcão',rejected:'Rejeitado pelo balcão'};
const serviceLabels={queued:'Na fila de preparação',preparing:'Em preparação',ready:'Pronto',delivered:'Entregue',cancelled:'Artigo cancelado'};
const timestamp=value=>new Date(value).toLocaleString('pt-MZ',{timeZone:'Africa/Maputo'});
const validDate=value=>typeof value==='string'&&value.length<=40&&Number.isFinite(Date.parse(value));
const nullableDate=value=>value===null||validDate(value);
const textValue=(value,max)=>typeof value==='string'&&Array.from(value).length<=max;
const cents=value=>Number.isSafeInteger(value)&&value>=0&&value<=999999999;
const money=value=>(value/100).toLocaleString('pt-MZ',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT';
const notice='O restaurante utiliza o nome e o WhatsApp para identificar e acompanhar este atendimento. O contacto é declarado por si e não fica automaticamente verificado. Esta autorização não inclui mensagens de marketing.';

export function createPendingRestaurantOrderStore({storage=globalThis.sessionStorage,cryptoObject=globalThis.crypto}={}){
 const storageKey=(slug,sessionId)=>{if(!uuid.test(slug||'')||!uuid.test(sessionId||''))throw Error('restaurant_order_scope');return 'pronto.restaurant.order.v1:'+slug.toLowerCase()+':'+sessionId.toLowerCase();};
 function read(slug,sessionId){try{const value=JSON.parse(storage.getItem(storageKey(slug,sessionId))||'null');if(value===null)return null;if(value.version!==1||!uuid.test(value.key||''))throw Error();return {version:1,key:value.key};}catch{throw Error('restaurant_order_storage');}}
 return {
  read,
  begin(slug,sessionId){const existing=read(slug,sessionId);if(existing)return existing;const value={version:1,key:cryptoObject.randomUUID()};try{const key=storageKey(slug,sessionId),encoded=JSON.stringify(value);storage.setItem(key,encoded);if(storage.getItem(key)!==encoded)throw Error();}catch{throw Error('restaurant_order_storage');}return value;},
  clear(slug,sessionId,key){try{if(read(slug,sessionId)?.key===key)storage.removeItem(storageKey(slug,sessionId));return read(slug,sessionId)?.key!==key;}catch{return false;}}
 };
}

export function normalizeRestaurantGuestOrder(value){
 if(!value||!uuid.test(value.id||'')||!uuid.test(value.key||'')||!orderStatuses.has(value.status)||!validDate(value.created_at)||
  !Number.isSafeInteger(value.revision)||value.revision<1||value.revision>2147483647||typeof value.actionable!=='boolean'||
  !nullableDate(value.decided_at)||(value.reason!==null&&!textValue(value.reason,180))||!cents(value.total_cents)||value.total_cents<1||
  (value.accepted_total_cents!==null&&!cents(value.accepted_total_cents))||!Array.isArray(value.items)||!value.items.length||value.items.length>20)throw Error('restaurant_order_response');
 const items=value.items.map((item,index)=>{
  if(!textValue(item?.name,200)||!textValue(item.unit,30)||!Number.isFinite(item.quantity)||item.quantity<=0||item.quantity>20||
   !cents(item.line_total_cents)||item.line_total_cents<1||!textValue(item.note,300)||item.line_index!==index||
   !['pending','accepted','rejected'].includes(item.decision_status)||(item.service_status!==null&&!serviceStatuses.has(item.service_status))||
   !['preparing_at','ready_at','delivered_at','cancelled_at'].every(key=>nullableDate(item[key]))||
   (item.cancel_reason!=null&&!textValue(item.cancel_reason,180))||!Array.isArray(item.extras)||item.extras.length>15)throw Error('restaurant_order_response');
  if(item.decision_status!=='accepted'&&(item.service_status!==null||['preparing_at','ready_at','delivered_at','cancelled_at'].some(key=>item[key]!==null)))throw Error('restaurant_order_response');
  const extras=item.extras.map(extra=>{
   if(!textValue(extra?.name,80)||!Number.isInteger(extra.quantity)||extra.quantity<1||extra.quantity>5)throw Error('restaurant_order_response');
   return {name:extra.name,quantity:extra.quantity};
  });
  return {name:item.name,quantity:item.quantity,unit:item.unit,line_total_cents:item.line_total_cents,note:item.note,extras,
   line_index:item.line_index,decision_status:item.decision_status,service_status:item.service_status,
   preparing_at:item.preparing_at,ready_at:item.ready_at,delivered_at:item.delivered_at,cancelled_at:item.cancelled_at,
   cancel_reason:item.service_status==='cancelled'?item.cancel_reason??null:null};
 });
 if(items.reduce((sum,item)=>sum+item.line_total_cents,0)!==value.total_cents)throw Error('restaurant_order_response');
 const accepted=items.filter(item=>item.decision_status==='accepted'),decided=['accepted','partially_accepted','rejected'].includes(value.status);
 if(!decided&&(value.revision!==1||value.decided_at!==null||value.reason!==null||value.accepted_total_cents!==null||items.some(item=>item.decision_status!=='pending')))throw Error('restaurant_order_response');
 if(decided&&(value.revision<2||value.decided_at===null||value.actionable||items.some(item=>item.decision_status==='pending')||
  accepted.reduce((sum,item)=>sum+item.line_total_cents,0)!==value.accepted_total_cents))throw Error('restaurant_order_response');
 if(value.status==='accepted'&&accepted.length!==items.length||value.status==='partially_accepted'&&(!accepted.length||accepted.length===items.length)||value.status==='rejected'&&accepted.length)throw Error('restaurant_order_response');
 if(['partially_accepted','rejected'].includes(value.status)&&(!value.reason||Array.from(value.reason.trim()).length<3))throw Error('restaurant_order_response');
 if(value.status==='cancelled'&&value.actionable)throw Error('restaurant_order_response');
 return {id:value.id,key:value.key,status:value.status,revision:value.revision,actionable:value.actionable,invalid_reason:value.invalid_reason||null,
  created_at:value.created_at,decided_at:value.decided_at,reason:value.reason,total_cents:value.total_cents,accepted_total_cents:value.accepted_total_cents,items};
}

export function restaurantOrderError(error){
 const code=error?.detail||error?.message||'';
 if(/storage/.test(code))return 'O navegador não consegue guardar a referência do envio. Active o armazenamento do site antes de enviar.';
 if(/menu_changed|price_changed|total_changed|stale/.test(code))return 'A ementa ou o preço mudou. Confira o resultado do envio e actualize a ementa antes de recompor o pedido.';
 if(/conflict/.test(code))return 'Esta referência já foi utilizada. Consulte o resultado para recuperar o pedido registado.';
 if(/unavailable|unauthorized|denied|premium|session|closed/.test(code))return 'O acesso ou algum artigo está indisponível. Actualize o estado e confirme o atendimento com o balcão.';
 if(/rate_limit|cooldown/.test(code))return 'Aguarde antes de enviar outro pedido. O balcão continua a receber os pedidos já registados.';
 if(/^restaurant_cart_/.test(code))return ({restaurant_cart_empty:'Adicione pelo menos um artigo ao carrinho.',restaurant_cart_menu_changed:'A ementa mudou. Actualize e confira novamente os artigos.',restaurant_cart_quantity_invalid:'Confira as quantidades e a unidade dos artigos.',restaurant_cart_note_invalid:'A observação deve ter até 300 caracteres.',restaurant_cart_total_invalid:'Cada linha deve valer pelo menos 0,01 MT e o total não pode ultrapassar 9 999 999,99 MT. Ajuste as quantidades do pedido.'})[code]||'Confira os artigos, quantidades e extras. São permitidas até 20 linhas e 50 unidades por pedido.';
 if(/identity|phone|whatsapp|name|privacy/.test(code))return 'Preencha o nome, um WhatsApp com indicativo internacional (por exemplo +258) e confirme o aviso de privacidade.';
 return 'Não foi possível confirmar a operação. Consulte o resultado antes de tentar enviar novamente.';
}

export function restaurantGuestConsumption(orders){
 return orders.reduce((total,order)=>{
  if(order.status==='pending')total.pending_cents+=order.total_cents;
  else if(['accepted','partially_accepted'].includes(order.status))total.confirmed_cents+=order.items.filter(item=>item.decision_status==='accepted'&&item.service_status!=='cancelled').reduce((sum,item)=>sum+item.line_total_cents,0);
  return total;
 },{confirmed_cents:0,pending_cents:0});
}

export function mountRestaurantOrder({root,menuRoot,slug,client,storage,cryptoObject=globalThis.crypto,windowObject=globalThis.window,documentObject=globalThis.document,pollInterval=3000}={}){
 const aborter=new AbortController(),signal=aborter.signal;
 let pendingStore;
 try{pendingStore=createPendingRestaurantOrderStore({storage:storage===undefined?windowObject.sessionStorage:storage,cryptoObject});}catch{/* Read-only menu remains available when browser storage is disabled. */}
 let access=null,scope='',generation=0,menu=null,cart=null,orders=[],identity={name:'',whatsapp:'',privacyAccepted:false},record=null,payload=null;
 let phase='idle',feedback='',recoveryChecked=false,stopped=false,loading=false,lastMenu='';
 let terminalRecovery=null,terminalBusy=false,terminalOutcome='',terminalResolved=false;
 let estimates=null,estimateSignature='',estimateStale=false,estimateSequence=0,estimateAborter=null,estimateTimer=null,estimateFailures=0,estimateBusy=false,paused=false;
 let ordersCheckedAt=null,ordersStale=true,ordersAnnouncement='',historySequence=0,historyAborter=null,historyTimer=null,historyFailures=0,historyBusy=false;
 const make=(tag,text,cls)=>{const node=documentObject.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;};
 const allowed=()=>Boolean(scope&&access?.session?.digital_enabled&&access?.session?.credential_rotated&&!access.loading&&!access.busy&&access.healthy&&windowObject.navigator?.onLine!==false);
 const editable=()=>allowed()&&!['loading','submitting','recovering','uncertain'].includes(phase);
 const current=(id,epoch)=>!stopped&&!signal.aborted&&scope===id&&generation===epoch;
 const currentTerminal=(id,epoch)=>!stopped&&!signal.aborted&&!scope&&generation===epoch&&terminalRecovery?.sessionId===id&&access?.session?.id===id&&endedSessions.has(access.session.status);
 const canReadEstimates=()=>Boolean(scope&&access?.session?.credential_rotated&&!access.loading&&!access.busy&&access.healthy&&!paused&&!documentObject.hidden&&windowObject.navigator?.onLine!==false);
 const canRefreshEstimates=()=>canReadEstimates()&&!loading&&!['loading','submitting','recovering','uncertain'].includes(phase)&&typeof client.orderEta==='function';
 const activeForecasts=()=>Boolean(cart?.items.length||orders.some(order=>order.status==='pending'||order.items.some(item=>['queued','preparing'].includes(item.service_status))));
 function action(text,name,primary=false){const button=make('button',text,primary?'primary':'');button.type='button';button.dataset.orderAction=name;return button;}
 function field(labelText,input){const label=make('label',labelText);label.append(input);return label;}
 function input(name,value,type='text'){const node=make('input');node.name=name;node.type=type;node.value=String(value??'');return node;}
 function estimatePayload(){
  if(!allowed()||!menu||!cart?.items.length)return {menu_revision:null,items:[]};
  const value=restaurantCartPayload(menu,cart);
  return {menu_revision:value.menu_revision,items:value.items.map(item=>({product_id:item.product_id,quantity:item.quantity}))};
 }
 function cartSignature(){try{return JSON.stringify(estimatePayload());}catch{return '';}}
 function stopEstimateRequest(){estimateSequence++;estimateAborter?.abort();estimateAborter=null;estimateBusy=false;}
 function scheduleEstimates(delay){
  clearTimeout(estimateTimer);estimateTimer=null;
  if(stopped||typeof client.orderEta!=='function'||!canReadEstimates()||!activeForecasts())return;
  const interval=Number.isFinite(pollInterval)?Math.max(250,pollInterval):3000;
  estimateTimer=setTimeout(()=>void refreshEstimates(),delay??Math.min(30000,interval*2**Math.min(estimateFailures,3)));
 }
 function invalidateCartEstimate(){
  stopEstimateRequest();estimateSignature='';estimateStale=false;estimateFailures=0;updateEstimateViews();scheduleEstimates(250);
 }
 function estimateBox(value,{kind,orderId=null,lineIndex=null,stale=estimateStale}={}){
  const box=make('div',null,'restaurant-order-eta');box.dataset.orderEta=kind;
  if(orderId)box.dataset.etaOrder=orderId;if(lineIndex!==null)box.dataset.etaLine=String(lineIndex);
  box.dataset.etaState=stale?'stale':value?.available?'available':value?'unavailable':'loading';
  const checkedAt=estimates?.generated_at||value?.updated_at;
  box.append(make('p',restaurantEtaText(value,{stale}),'restaurant-order-eta-label'));
  if(value?.available&&!stale){
   box.append(make('p','Actualizada em '+timestamp(checkedAt)+'. A fila pode alterar este intervalo.','guest-note'));
   if(kind==='cart')box.append(make('p','Simulação se o balcão confirmar agora. A previsão pode mudar até à confirmação.','guest-note'));
  }
  if(stale&&value&&checkedAt)box.append(make('p','Última previsão recebida em '+timestamp(checkedAt)+'.','guest-note'));
  return box;
 }
 function cartEstimate(){return estimateSignature===cartSignature()?estimates?.cart:null;}
 function orderEstimate(orderId){return estimates?.orders.find(item=>item.order_id===orderId)||null;}
 function updateEstimateViews(){
  if(!scope||stopped)return;
  for(const node of root.querySelectorAll('[data-order-eta]')){
   const kind=node.dataset.orderEta,orderId=node.dataset.etaOrder||null,lineIndex=node.dataset.etaLine===undefined?null:Number(node.dataset.etaLine);
   const group=kind==='cart'||kind==='cart-line'?cartEstimate():orderEstimate(orderId);
   const value=lineIndex===null?group:group?.items.find(item=>item.line_index===lineIndex)||null;
   node.replaceWith(estimateBox(value,{kind,orderId,lineIndex,stale:estimateStale||!canReadEstimates()||(kind==='cart'||kind==='cart-line')&&!allowed()}));
  }
  const refresh=root.querySelector('[data-order-action=estimate]');if(refresh)refresh.disabled=!canRefreshEstimates()||estimateBusy;
 }
 function updateHistoryView(){
  const previous=root.querySelector('.restaurant-order-history');if(!previous)return;
  const focused=previous.contains(documentObject.activeElement)?documentObject.activeElement?.dataset.orderAction:null;
  const next=history();previous.replaceWith(next);
  if(focused)next.querySelector('[data-order-action="'+focused+'"]')?.focus({preventScroll:true});
 }
 function orderSync(){
  const status=make('div',null,'restaurant-order-sync');status.dataset.orderSync='';
  const stale=ordersStale||!canReadEstimates();status.dataset.syncState=stale?'stale':'current';
  status.append(make('p',windowObject.navigator?.onLine===false?'Sem internet. Mostramos os últimos estados recebidos; não são enviados pedidos automaticamente.':stale?'Os estados dos pedidos precisam de actualização.':'Os estados dos pedidos estão actualizados.'));
  if(ordersCheckedAt)status.append(make('p','Última consulta: '+timestamp(ordersCheckedAt)+'.','guest-note'));
  return status;
 }
 function updateOrderSync(){
  root.querySelector('[data-order-sync]')?.replaceWith(orderSync());
  const refresh=root.querySelector('[data-order-action=history]');if(refresh)refresh.disabled=!canReadEstimates()||loading||['loading','submitting','recovering'].includes(phase);
 }
 function stopHistoryRequest(){historySequence++;historyAborter?.abort();historyAborter=null;historyBusy=false;}
 function scheduleHistory(delay){
  clearTimeout(historyTimer);historyTimer=null;
  if(stopped||typeof client.orders!=='function'||!canReadEstimates())return;
  const interval=Number.isFinite(pollInterval)?Math.max(250,pollInterval):3000;
  historyTimer=setTimeout(()=>void refreshHistory(),delay??Math.min(30000,interval*2**Math.min(historyFailures,4)));
 }
 async function refreshHistory(){
  clearTimeout(historyTimer);historyTimer=null;
  if(stopped||historyBusy||typeof client.orders!=='function'||!canReadEstimates()){scheduleHistory();return;}
  if(loading||['loading','submitting','recovering'].includes(phase)){scheduleHistory();return;}
  const id=scope,epoch=generation,sequence=++historySequence,local=new AbortController();historyAborter=local;historyBusy=true;updateOrderSync();
  const stillCurrent=()=>current(id,epoch)&&sequence===historySequence&&!local.signal.aborted&&canReadEstimates();
  const deadline=setTimeout(()=>{if(stillCurrent()){ordersStale=true;historyFailures++;stopHistoryRequest();updateOrderSync();scheduleHistory();}},15000);
  try{
   const value=await client.orders(slug,null,{signal:local.signal});if(!stillCurrent())return;
   if(!value||!Array.isArray(value.orders)||value.orders.length>20)throw Error('restaurant_order_response');
   const next=value.orders.map(normalizeRestaurantGuestOrder);ordersCheckedAt=new Date().toISOString();ordersStale=false;historyFailures=0;
   if(JSON.stringify(next)!==JSON.stringify(orders)){orders=next;ordersAnnouncement='Os estados dos seus pedidos foram actualizados.';updateHistoryView();scheduleEstimates(250);}
  }catch(error){if(!stillCurrent()||error?.name==='AbortError')return;ordersStale=true;historyFailures++;}
  finally{clearTimeout(deadline);if(sequence===historySequence){historyBusy=false;historyAborter=null;updateOrderSync();scheduleHistory();}}
 }
 async function refreshEstimates(){
  clearTimeout(estimateTimer);estimateTimer=null;
  if(stopped||estimateBusy||typeof client.orderEta!=='function'||!canReadEstimates()||!activeForecasts()){scheduleEstimates();return;}
  if(loading||['loading','submitting','recovering','uncertain'].includes(phase)){scheduleEstimates();return;}
  let request;try{request=estimatePayload();}catch{estimateStale=true;updateEstimateViews();scheduleEstimates();return;}
  const id=scope,epoch=generation,signature=JSON.stringify(request),sequence=++estimateSequence;
  const local=new AbortController();estimateAborter=local;estimateBusy=true;updateEstimateViews();
  const stillCurrent=()=>current(id,epoch)&&sequence===estimateSequence&&!local.signal.aborted&&canReadEstimates();
  const deadline=setTimeout(()=>{
   if(!stillCurrent())return;
   estimateStale=true;estimateFailures++;stopEstimateRequest();updateEstimateViews();scheduleEstimates();
  },15000);
  try{
   const forecast=await client.orderEta(slug,request,{signal:local.signal});
   if(!stillCurrent())return;
   const next=normalizeRestaurantGuestEta(forecast,{cartLines:request.items.length});
   if(signature!==cartSignature())return;
   estimates=next;estimateSignature=signature;estimateStale=false;estimateFailures=0;updateEstimateViews();
  }catch(error){
   if(!stillCurrent()||error?.name==='AbortError')return;
   estimateStale=true;estimateFailures++;updateEstimateViews();
  }finally{
   clearTimeout(deadline);
   if(sequence===estimateSequence){estimateBusy=false;estimateAborter=null;updateEstimateViews();scheduleEstimates();}
  }
 }
 function clearPrivate(){
  stopEstimateRequest();clearTimeout(estimateTimer);estimateTimer=null;estimates=null;estimateSignature='';estimateStale=false;estimateFailures=0;
  stopHistoryRequest();clearTimeout(historyTimer);historyTimer=null;historyFailures=0;
  generation++;menu=null;cart=null;orders=[];ordersCheckedAt=null;ordersStale=true;ordersAnnouncement='';identity={name:'',whatsapp:'',privacyAccepted:false};record=null;payload=null;feedback='';phase='idle';recoveryChecked=false;lastMenu='';loading=false;terminalRecovery=null;terminalBusy=false;terminalOutcome='';terminalResolved=false;root.replaceChildren();documentObject.body.classList.remove('has-restaurant-order-shortcut');
  // Remove old controls even when the QR or publication has become unavailable.
  if(access?.table?.menu)renderPublicMenu(menuRoot,access.table.menu);
  else{clearPublicMenu(menuRoot);menuRoot.append(make('p','A ementa não está disponível neste momento. Consulte o empregado.','guest-note'));}
 }
 function updateControls(){
  for(const node of menuRoot.querySelectorAll('[data-order-item] input,[data-order-item] textarea,[data-order-item] button'))node.disabled=!editable();
  for(const node of root.querySelectorAll('[data-order-edit],form[data-order-identity] input'))node.disabled=!editable();
  const submit=root.querySelector('[data-order-action=submit]');if(submit)submit.disabled=!editable()||!cart?.items.length;
  const unavailable=root.querySelector('[data-order-unavailable]');if(unavailable)unavailable.hidden=allowed();
  for(const node of root.querySelectorAll('[data-order-action=retry],[data-order-action=recompose]'))node.disabled=!allowed();
  const menuRefresh=root.querySelector('[data-order-action=refresh-menu]');if(menuRefresh)menuRefresh.disabled=menu?!editable():!allowed();
  updateOrderSync();
 }
 function itemForm(item,card){
  if(!uuid.test(item.product_id||''))return;
  const detail=make('details',null,'restaurant-order-configure'),summary=make('summary',item.available?'Escolher quantidade e extras':'Artigo indisponível');detail.append(summary);
  if(!item.available){card.append(detail);return;}
  const form=make('form');form.method='post';form.dataset.orderItem=item.product_id;
  const quantity=input('quantity','1','number');quantity.min=item.allow_fractional?'0.001':'1';quantity.max='20';quantity.step=item.allow_fractional?'0.001':'1';quantity.required=true;form.append(field('Quantidade ('+(item.unit||'un')+')',quantity));
  if(item.extras?.length){const extras=make('fieldset');extras.append(make('legend','Extras por unidade'));for(const extra of item.extras){const amount=input('extra-'+extra.index,'0','number');amount.min='0';amount.max='5';amount.step='1';amount.dataset.extraIndex=String(extra.index);extras.append(field(extra.name+' · '+money(extra.price_cents)+' cada',amount));}form.append(extras);}
  const note=make('textarea');note.name='note';note.maxLength=300;note.rows=2;note.placeholder='Observações para este artigo';form.append(field('Observações (opcional)',note));
  const add=make('button','Adicionar ao carrinho','primary');add.type='submit';form.append(add);detail.append(form);card.append(detail);
 }
 function renderMenu(){
  if(!menu)return;const signature=JSON.stringify(menu);if(signature===lastMenu){updateControls();return;}lastMenu=signature;
  renderPublicMenu(menuRoot,menu,{notice:'Escolha os artigos para esta sessão. O envio ficará a aguardar confirmação do balcão.',onItem:itemForm});updateControls();
 }
 function history(){
  const section=make('section',null,'restaurant-order-history');section.append(make('h2','Os meus pedidos'),orderSync());
  const announcement=make('p',ordersAnnouncement,'restaurant-order-announcement');announcement.setAttribute('aria-live','polite');section.append(announcement);
  const consumption=restaurantGuestConsumption(orders),totals=make('dl',null,'restaurant-order-receipt-totals');
  const confirmed=make('dd',money(consumption.confirmed_cents)),pending=make('dd',money(consumption.pending_cents));confirmed.dataset.orderConsumption='';pending.dataset.orderPendingTotal='';
  totals.append(make('dt','Consumo confirmado desta sessão'),confirmed,make('dt','Pedidos a aguardar confirmação'),pending);
  section.append(totals,make('p','Inclui apenas os seus pedidos desta sessão. Artigos cancelados são excluídos do consumo confirmado. O balcão confere a conta da mesa e confirma o pagamento.','guest-note'));
  if(!orders.length)section.append(make('p','Ainda não há pedidos registados nesta sessão.','guest-note'));
  for(const order of orders){
   const card=make('article',null,'restaurant-order-record');card.dataset.orderId=order.id;card.dataset.orderState=order.status;
   card.append(make('h3',orderLabels[order.status]),make('p','Enviado em '+timestamp(order.created_at),'guest-note'));
   if(order.decided_at)card.append(make('p','Decisão do balcão em '+timestamp(order.decided_at),'guest-note'));
   if(order.items.some(item=>['queued','preparing'].includes(item.service_status)))card.append(estimateBox(orderEstimate(order.id),{kind:'order',orderId:order.id,stale:estimateStale||!canReadEstimates()}));
   if(order.reason){const reason=make('p','Motivo comunicado pelo balcão: '+order.reason,'restaurant-order-reason');reason.dataset.orderReason='';card.append(reason);}
   for(const item of order.items){
    const line=make('section',null,'restaurant-order-receipt-line');line.dataset.orderLine=String(item.line_index);line.dataset.decisionState=item.decision_status;
    line.append(make('h4',item.quantity+' '+item.unit+' · '+item.name),make('p','Valor solicitado para esta linha: '+money(item.line_total_cents),'guest-note'));
    const decision=make('p',order.status==='cancelled'?'Pedido sem efeito':decisionLabels[item.decision_status],'restaurant-order-decision-label');line.append(decision);
    if(item.service_status){const service=make('p',serviceLabels[item.service_status],'restaurant-order-service');service.dataset.orderService=item.service_status;line.append(service);
     const timeField={preparing:'preparing_at',ready:'ready_at',delivered:'delivered_at',cancelled:'cancelled_at'}[item.service_status];
     if(timeField&&item[timeField])line.append(make('p','Registado em '+timestamp(item[timeField]),'guest-note'));
    }
    if(item.service_status==='cancelled'&&item.cancel_reason){const reason=make('p','Motivo do cancelamento: '+item.cancel_reason,'restaurant-order-reason');reason.dataset.orderCancelReason='';line.append(reason);}
    if(item.decision_status==='accepted'&&item.service_status!=='cancelled'){
     const progress=make('ol',null,'restaurant-order-progress');progress.dataset.orderProgress='';progress.setAttribute('aria-label','Evolução deste artigo');
     const currentStep=Math.max(0,['queued','preparing','ready','delivered'].indexOf(item.service_status));
     ['Confirmado','Em preparação','Pronto','Entregue'].forEach((label,index)=>{const step=make('li',label);step.dataset.progress=index<currentStep?'completed':index===currentStep?'current':'waiting';if(index===currentStep)step.setAttribute('aria-current','step');progress.append(step);});line.append(progress);
    }
    if(['queued','preparing'].includes(item.service_status))line.append(estimateBox(orderEstimate(order.id)?.items.find(value=>value.line_index===item.line_index)||null,{kind:'order-line',orderId:order.id,lineIndex:item.line_index,stale:estimateStale||!canReadEstimates()}));
    for(const extra of item.extras)line.append(make('p','Extra: '+extra.name+' × '+extra.quantity,'guest-note'));
    if(item.note)line.append(make('p','Observação: '+item.note,'guest-note'));card.append(line);
   }
   const totals=make('dl',null,'restaurant-order-receipt-totals'),requested=make('dd',money(order.total_cents)),confirmed=make('dd',order.accepted_total_cents===null?'Sem confirmação':money(order.accepted_total_cents));
   requested.dataset.orderRequested='';confirmed.dataset.orderAccepted='';totals.append(make('dt','Valor solicitado'),requested,make('dt','Valor confirmado pelo balcão'),confirmed);card.append(totals);
   if(order.items.some(item=>item.service_status==='cancelled'))card.append(make('p','O valor confirmado neste pedido corresponde à decisão inicial. Os artigos cancelados já estão excluídos do consumo confirmado desta sessão.','guest-note'));
   else if(order.accepted_total_cents!==null)card.append(make('p','O pagamento é tratado pelo balcão.','guest-note'));
   if(order.status==='pending')card.append(make('p',order.actionable?'O balcão irá conferir o pedido antes de aceitar.':'Este pedido precisa de verificação pelo balcão antes de continuar.','guest-note'));
   section.append(card);
  }
  const refresh=action('Actualizar os meus pedidos','history');refresh.disabled=!canReadEstimates()||loading||['loading','submitting','recovering'].includes(phase);section.append(refresh);return section;
 }
 function renderTerminal(){
  if(stopped||!terminalRecovery){root.replaceChildren();return;}
  const panel=make('section',null,'restaurant-order-panel');panel.dataset.orderTerminal='';panel.append(make('h2','A sessão terminou'));
  const message=terminalBusy?'A consultar o resultado do último envio…':({found:'O pedido foi registado. Confirme a situação com o balcão.',missing:'Não foi encontrado um pedido com esta referência. Pode voltar a consultar o resultado ou pedir ajuda ao balcão.',error:'Não foi possível confirmar o resultado. Verifique a ligação e tente novamente.'})[terminalOutcome]||'Um envio anterior ficou por confirmar. Pode consultar apenas o resultado desse envio.';
  const status=make('p',message);status.setAttribute('role','status');panel.append(status);
  if(!terminalResolved){const check=action('Consultar resultado do último envio','terminal-recover',true);check.disabled=terminalBusy||windowObject.navigator?.onLine===false;panel.append(check);}
  if(windowObject.navigator?.onLine===false)panel.append(make('p','Sem internet. Volte a consultar quando recuperar a ligação.','guest-note'));
  root.replaceChildren(panel);
 }
 async function recoverTerminal(){
  if(scope||!terminalRecovery||terminalBusy||windowObject.navigator?.onLine===false)return;
  const {sessionId,key}=terminalRecovery,epoch=++generation;terminalBusy=true;terminalOutcome='';renderTerminal();
  try{
   // This path deliberately never fetches a general history or retains line data.
   const response=await client.orders(slug,key,{signal});if(!currentTerminal(sessionId,epoch))return;
   if(!response||!Array.isArray(response.orders)||response.orders.length>1)throw Error('restaurant_order_response');
   const receipt=response.orders[0];
   if(!receipt){terminalOutcome='missing';return;}
   if(receipt.key!==key||!uuid.test(receipt.id||'')||!orderStatuses.has(receipt.status)||typeof receipt.actionable!=='boolean')throw Error('restaurant_order_response');
   terminalOutcome='found';
   terminalResolved=ensureStore().clear(slug,sessionId,key);
  }catch(error){if(!currentTerminal(sessionId,epoch)||error.name==='AbortError')return;terminalOutcome='error';}
  finally{if(currentTerminal(sessionId,epoch)){terminalBusy=false;renderTerminal();}}
 }
 function render(){
  if(stopped){root.replaceChildren();return;}
  if(!scope){renderTerminal();return;}
  const container=make('div',null,'restaurant-order-panel');container.append(make('h2','O seu carrinho'));
  if(feedback){const alert=make('p',feedback,'guest-feedback');alert.setAttribute('role','status');container.append(alert);}
  if(phase==='loading')container.append(make('p','A consultar a ementa e os seus pedidos…'));
  const unavailable=make('p','O envio está indisponível neste momento. Consulte o estado do acesso acima ou fale com o balcão.','guest-note');unavailable.dataset.orderUnavailable='';unavailable.hidden=allowed();container.append(unavailable);
  if(record&&['uncertain','recovering'].includes(phase)){
   container.append(make('p',phase==='recovering'?'A confirmar o resultado do envio…':'Este envio precisa de confirmação. Consulte o resultado antes de continuar.'));
   const check=action('Consultar resultado do envio','recover',true);check.disabled=phase==='recovering';container.append(check);
   if(recoveryChecked){container.append(make('p','Ainda não foi encontrado um pedido com esta referência. Uma nova tentativa irá conservar a mesma referência.','guest-note'));
    const retry=action(payload?'Tentar novamente o mesmo pedido':'Recompor o pedido','retry');retry.disabled=!allowed();container.append(retry);
    if(payload){const edit=action('Recompor com a ementa actual','recompose');edit.disabled=!allowed();container.append(edit);}
   }
  }
  let summary=null;try{if(menu&&cart)summary=normalizeRestaurantCart(menu,cart);}catch(error){container.append(make('p',restaurantOrderError(error),'guest-note'));}
  if(summary?.lines.length){
   const list=make('div',null,'restaurant-order-lines');summary.lines.forEach((line,index)=>{
    const row=make('article',null,'restaurant-order-line');row.dataset.cartLine=String(index);row.append(make('h3',line.name));
    const original=cart.items[index],item=menu.items.find(item=>item.product_id===original.product_id),quantity=input('quantity',original.quantity,'number');quantity.dataset.orderEdit='quantity';quantity.min=item?.allow_fractional?'0.001':'1';quantity.max='20';quantity.step=item?.allow_fractional?'0.001':'1';row.append(field('Quantidade ('+line.unit+')',quantity));
    for(const extra of item?.extras||[]){const selected=original.extras.find(value=>value.index===extra.index);const amount=input('extra-'+extra.index,selected?.quantity||0,'number');amount.min='0';amount.max='5';amount.step='1';amount.dataset.orderEdit='extra';amount.dataset.extraIndex=String(extra.index);row.append(field(extra.name+' · '+money(extra.price_cents)+' por unidade',amount));}
    const note=make('textarea');note.value=original.note||'';note.maxLength=300;note.rows=2;note.dataset.orderEdit='note';row.append(field('Observações',note),make('strong',money(line.subtotal_cents)));
    row.append(estimateBox(cartEstimate()?.items.find(value=>value.line_index===index)||null,{kind:'cart-line',lineIndex:index,stale:estimateStale||!canReadEstimates()||!allowed()}));
    const remove=action('Remover artigo','remove');remove.dataset.line=String(index);remove.dataset.orderEdit='remove';row.append(remove);list.append(row);
   });container.append(list,make('p','Total previsto: '+money(summary.total_cents),'restaurant-order-total'),estimateBox(cartEstimate(),{kind:'cart',stale:estimateStale||!canReadEstimates()||!allowed()}));
   const refreshEstimate=action('Actualizar previsão','estimate');refreshEstimate.disabled=!canRefreshEstimates()||estimateBusy;container.append(refreshEstimate);
  }else container.append(make('p','Escolha os artigos na ementa para preparar o seu pedido.','guest-note'));
  if(menu){
   const form=make('form');form.method='post';form.dataset.orderIdentity='';form.noValidate=true;
   const name=input('name',identity.name);name.maxLength=80;name.autocomplete='name';name.required=true;form.append(field('O seu nome',name));
   const phone=input('whatsapp',identity.whatsapp,'tel');phone.maxLength=40;phone.autocomplete='tel';phone.inputMode='tel';phone.placeholder='+258 84 123 4567';phone.required=true;form.append(field('WhatsApp com indicativo do país',phone));
   form.append(make('p',notice,'guest-note'));
   const accepted=input('privacyAccepted','yes','checkbox');accepted.checked=identity.privacyAccepted;accepted.required=true;const consent=field('Li o aviso e autorizo a utilização destes dados para este atendimento.',accepted);consent.className='restaurant-order-consent';form.append(consent);
   const send=action(phase==='submitting'?'A enviar…':'Enviar para confirmação do balcão','submit',true);send.type='submit';form.append(send);container.append(form);
   const refresh=action('Actualizar ementa e recompor carrinho','refresh-menu');refresh.disabled=!editable();container.append(refresh);
  }else if(phase!=='loading'){const refresh=action('Actualizar ementa','refresh-menu');refresh.disabled=!allowed();container.append(refresh);}
  const shortcut=summary?.lines.length?make('a','Ver carrinho · '+(summary.quantity_milli/1000).toLocaleString('pt-MZ',{maximumFractionDigits:3})+' artigo(s) · '+money(summary.total_cents),'restaurant-order-shortcut'):null;
  if(shortcut){shortcut.href='#guest-order';shortcut.dataset.orderShortcut='';shortcut.setAttribute('aria-live','polite');}
  documentObject.body.classList.toggle('has-restaurant-order-shortcut',!!shortcut);
  root.replaceChildren(container,history(),...(shortcut?[shortcut]:[]));updateControls();
  if(!estimateTimer&&!estimateBusy)scheduleEstimates();
  if(!historyTimer&&!historyBusy)scheduleHistory();
 }
 function captureIdentity(){const form=root.querySelector('[data-order-identity]');if(form)identity={name:form.elements.name.value,whatsapp:form.elements.whatsapp.value,privacyAccepted:form.elements.privacyAccepted.checked};}
 function ensureStore(){if(!pendingStore)throw Error('restaurant_order_storage');return pendingStore;}
 async function readOrders(key,epoch,id){
  const response=await client.orders(slug,key,{signal});if(!current(id,epoch))return null;
  if(!response||!Array.isArray(response.orders)||response.orders.length>20)throw Error('restaurant_order_response');
  const result=response.orders.map(normalizeRestaurantGuestOrder);ordersCheckedAt=new Date().toISOString();ordersStale=false;return result;
 }
 function completed(order){
  if(record&&order.key!==record.key)throw Error('restaurant_order_response');
  const cleared=ensureStore().clear(slug,scope,order.key);record=cleared?null:{version:1,key:order.key};payload=null;recoveryChecked=false;phase=cleared?'idle':'uncertain';cart=menu?createRestaurantCart(menu):null;
  orders=[order,...orders.filter(item=>item.id!==order.id)].slice(0,20);feedback=order.status==='pending'?'Pedido registado. Aguarda confirmação do balcão.':orderLabels[order.status]+'. Consulte a decisão nos seus pedidos.';
  invalidateCartEstimate();
  if(!cleared)feedback+=' O navegador não conseguiu concluir a recuperação. Consulte novamente o resultado antes de preparar outro envio.';
 }
 async function recover(){
  if(loading||!record||['loading','submitting','recovering'].includes(phase))return;
  stopHistoryRequest();const id=scope,epoch=++generation;phase='recovering';feedback='';render();
  try{const result=await readOrders(record.key,epoch,id);if(!result)return;if(result.length){if(result.length!==1)throw Error('restaurant_order_response');completed(result[0]);}else{phase='uncertain';recoveryChecked=true;feedback='A consulta terminou sem encontrar este pedido.';}}
  catch(error){if(!current(id,epoch)||error.name==='AbortError')return;phase='uncertain';recoveryChecked=false;feedback=restaurantOrderError(error);}
  finally{if(current(id,epoch)){render();updateControls();}}
 }
 async function loadMenu({recompose=false}={}){
  if(loading||!scope)return;stopEstimateRequest();stopHistoryRequest();estimateSignature='';const id=scope,epoch=++generation;loading=true;phase='loading';feedback='';render();
  try{
   if(allowed()){
    const next=await client.orderCatalog(slug,{signal});if(!current(id,epoch))return;
    if(!next||next.ordering_enabled!==true||!Number.isSafeInteger(next.revision)||!Array.isArray(next.items))throw Error('restaurant_order_response');
    menu=next;cart=createRestaurantCart(menu);lastMenu='';
    if(next.identity&&!identity.name&&!identity.whatsapp){identity={name:String(next.identity.name||''),whatsapp:String(next.identity.phone||''),privacyAccepted:next.identity.notice_version==='restaurant-guest-v1'};}
   }
   if(!record)record=ensureStore().read(slug,id);
   const values=await readOrders(record?.key||null,epoch,id);if(!values)return;
   if(record&&values.length){if(values.length!==1)throw Error('restaurant_order_response');completed(values[0]);}
   else if(record){phase=recompose?'idle':'uncertain';recoveryChecked=true;payload=null;feedback=recompose?'Recomponha o pedido. A próxima tentativa conservará a referência anterior.':'Há um envio por confirmar nesta sessão. Consulte ou recomponha o pedido mantendo a mesma referência.';}
   else{orders=values;phase='idle';}
  }catch(error){if(!current(id,epoch)||error.name==='AbortError')return;phase=record?'uncertain':'idle';feedback=restaurantOrderError(error);}
  finally{if(current(id,epoch)){loading=false;renderMenu();render();}}
 }
 async function submit({retry=false}={}){
  if(!allowed()||['loading','submitting','recovering'].includes(phase)||phase==='uncertain'&&!retry)return;
  captureIdentity();let normalized;
  try{normalized=normalizeRestaurantGuestIdentity(identity);if(!retry||!payload)payload=restaurantCartPayload(menu,cart);if(!payload.items.length)throw Error('restaurant_cart_empty');record=record||ensureStore().begin(slug,scope);}
  catch(error){feedback=restaurantOrderError(error);render();return;}
  stopEstimateRequest();stopHistoryRequest();estimateStale=true;
  const id=scope,epoch=++generation,key=record.key;phase='submitting';recoveryChecked=false;feedback='';render();updateControls();
  try{
   await client.orderIdentify(slug,normalized,{signal});if(!current(id,epoch))return;
   const result=await client.orderSubmit(slug,key,payload,{signal});if(!current(id,epoch))return;
   completed(normalizeRestaurantGuestOrder(result));
  }catch(error){if(!current(id,epoch)||error.name==='AbortError')return;phase='uncertain';feedback=restaurantOrderError(error);}
  finally{if(current(id,epoch)){render();updateControls();}}
 }
 async function actionClick(name,button){
  if(name==='terminal-recover'){await recoverTerminal();return;}
  if(!scope)return;
  if(name==='estimate'){await refreshEstimates();return;}
  if(name==='recover'){await recover();return;}
  if(name==='history'){
   if(!canReadEstimates()||loading||['loading','submitting','recovering'].includes(phase))return;stopHistoryRequest();await refreshHistory();return;
  }
  if(name==='retry'&&record&&recoveryChecked){if(payload)await submit({retry:true});else await loadMenu({recompose:true});return;}
  if(name==='recompose'&&record&&recoveryChecked){await loadMenu({recompose:true});return;}
  if(!editable())return;
  captureIdentity();
  if(name==='remove'){cart=removeRestaurantCartItem(cart,Number(button.dataset.line));feedback='';invalidateCartEstimate();render();return;}
  if(name==='refresh-menu'){await loadMenu({recompose:!!record});return;}
 }
 menuRoot.addEventListener('submit',event=>{
  const form=event.target;if(!form.matches('[data-order-item]'))return;event.preventDefault();if(!editable())return;
  try{const extras=[...form.querySelectorAll('[data-extra-index]')].filter(input=>Number(input.value)>0).map(input=>({index:Number(input.dataset.extraIndex),quantity:Number(input.value)}));captureIdentity();cart=addRestaurantCartItem(menu,cart,{product_id:form.dataset.orderItem,quantity:form.elements.quantity.value,extras,note:form.elements.note.value});feedback='Artigo adicionado ao carrinho.';invalidateCartEstimate();render();}
  catch(error){feedback=restaurantOrderError(error);render();}
 },{signal});
 root.addEventListener('submit',event=>{if(!event.target.matches('[data-order-identity]'))return;event.preventDefault();void submit();},{signal});
 root.addEventListener('input',event=>{if(event.target.closest('[data-order-identity]'))captureIdentity();},{signal});
 root.addEventListener('change',event=>{
  const target=event.target,line=target.closest('[data-cart-line]');if(!line||!editable())return;captureIdentity();
  const index=Number(line.dataset.cartLine),patch={quantity:line.querySelector('[data-order-edit=quantity]').value,note:line.querySelector('[data-order-edit=note]').value,extras:[...line.querySelectorAll('[data-order-edit=extra]')].filter(input=>Number(input.value)>0).map(input=>({index:Number(input.dataset.extraIndex),quantity:Number(input.value)}))};
  try{const previous=cartSignature();cart=updateRestaurantCartItem(menu,cart,index,patch);feedback='';if(cartSignature()!==previous)invalidateCartEstimate();}catch(error){feedback=restaurantOrderError(error);}render();
 },{signal});
 root.addEventListener('click',event=>{const button=event.target.closest('button[data-order-action]');if(!button||button.type==='submit')return;event.preventDefault();void actionClick(button.dataset.orderAction,button);},{signal});
 function pauseReads(){stopEstimateRequest();stopHistoryRequest();clearTimeout(estimateTimer);clearTimeout(historyTimer);estimateTimer=null;historyTimer=null;estimateStale=true;ordersStale=true;updateEstimateViews();updateOrderSync();}
 windowObject.addEventListener('offline',()=>{pauseReads();updateControls();if(terminalRecovery)renderTerminal();},{signal});
 windowObject.addEventListener('online',()=>{updateControls();if(terminalRecovery)renderTerminal();else if(record)void recover();else{void refreshHistory();void refreshEstimates();}},{signal});
 documentObject.addEventListener('visibilitychange',()=>{if(documentObject.hidden)pauseReads();else{void refreshHistory();void refreshEstimates();}},{signal});
 windowObject.addEventListener('pagehide',()=>{paused=true;pauseReads();},{signal});
 windowObject.addEventListener('pageshow',()=>{paused=false;void refreshHistory();void refreshEstimates();},{signal});
 return {
  updateSession(value){
   const previousAllowed=allowed(),previousReadable=canReadEstimates(),next=value?.session?.status==='authorized'&&value.session.credential_rotated?value.session.id:'';
   access=value;
   if(!next){
    const endedId=value?.session?.credential_rotated&&endedSessions.has(value.session.status)&&uuid.test(value.session.id||'')?value.session.id:'';
    const previousRecord=scope===endedId&&record?{version:1,key:record.key}:null;
    if(scope){clearPrivate();scope='';}
    if(!endedId){if(terminalRecovery)clearPrivate();return;}
    if(terminalRecovery?.sessionId===endedId)return;
    if(terminalRecovery)clearPrivate();
    let saved;try{saved=previousRecord||pendingStore?.read(slug,endedId);}catch{return;}
    if(saved){terminalRecovery={sessionId:endedId,key:saved.key};renderTerminal();}
    return;
   }
   if(next!==scope){clearPrivate();scope=next;void loadMenu();return;}
   if(!previousAllowed&&allowed()&&!menu&&!loading)void loadMenu();else{updateControls();if(previousAllowed!==allowed()||previousReadable!==canReadEstimates()){pauseReads();scheduleEstimates(250);scheduleHistory(250);}}
  },
  refreshEstimates,
  refreshHistory,
  stop(){stopped=true;clearPrivate();aborter.abort();}
 };
}
