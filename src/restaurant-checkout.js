import {terminalErrors} from './pos-terminals.js';
import {esc,MONEY,toCents} from './supabase-shop-core.js';
import {showConfirmModal,closeModal} from './ui/pronto-modal.js';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const methods={cash:'Dinheiro',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência'};
const blockers={restaurant_empty:'A comanda não tem artigos para cobrar.',restaurant_kitchen_pending:'Ainda há artigos em preparação.',
 restaurant_counter_pending:'Ainda há entregas ou decisões de cancelamento por concluir.',restaurant_guest_orders_pending:'Existem pedidos digitais por confirmar ou rejeitar. Resolva-os antes de cobrar.'};
const errors={...blockers,...terminalErrors,restaurant_quote_changed:'A composição ou os valores da conta mudaram. Confira novamente antes de cobrar.',
 restaurant_total_changed:'O total mudou. Confira novamente a conta.',restaurant_fiscal_changed:'A configuração fiscal mudou. Peça ao responsável para a verificar.',
 restaurant_product_changed:'A configuração de um artigo mudou. Peça ao responsável para a verificar.',insufficient_stock:'O stock disponível não permite fechar esta comanda.',
 cash_session_unavailable:'A sessão de caixa já não está disponível. Abra ou confirme a sua sessão em Caixa antes de conferir novamente a conta.',
 restaurant_payment_required:'Confirme o meio e o recebimento do pagamento antes de fechar.',invalid_payment:'Confira o meio de pagamento e os valores recebidos.',
 payment_mismatch:'O pagamento não corresponde ao total. Confira novamente a conta.',cash_short:'O dinheiro recebido é inferior ao total.',
 restaurant_quote_required:'Actualize a aplicação antes de confirmar o pagamento.',idempotency_conflict:'Esta referência já foi usada. Consulte o resultado antes de continuar.',
 restaurant_tab_closed:'A comanda já foi encerrada. Consulte o resultado do pagamento.',restaurant_payment_unavailable:'Não foi possível confirmar o pagamento guardado. Consulte o balcão e as vendas recentes.'};
const definitive=new Set([...Object.keys(terminalErrors),'restaurant_quote_changed','restaurant_total_changed','restaurant_fiscal_changed','restaurant_product_changed','insufficient_stock',
 'cash_session_unavailable','restaurant_payment_required','invalid_payment','payment_mismatch','cash_short',...Object.keys(blockers)]);
export const restaurantCheckoutStorageKey=({userId,businessId,branchId})=>{
 if(![userId,businessId,branchId].every(uuid))throw Error('restaurant_payment_scope');
 return 'pronto.restaurant.payment.references.v1:'+userId+':'+businessId+':'+branchId;
};
export function restaurantCheckoutReferences(raw){
 if(raw===null||raw===undefined||raw==='')return [];
 const values=typeof raw==='string'?JSON.parse(raw):raw;
 if(!Array.isArray(values)||values.length>20)throw Error('restaurant_payment_references');
 const tabs=new Set(),keys=new Set();
 return values.map(value=>{
  if(!value||!uuid(value.tabId)||!uuid(value.key)||typeof value.createdAt!=='string'||!Number.isFinite(Date.parse(value.createdAt))||tabs.has(value.tabId)||keys.has(value.key))throw Error('restaurant_payment_references');
  tabs.add(value.tabId);keys.add(value.key);
  return {tabId:value.tabId,key:value.key,createdAt:value.createdAt};
 });
}
export function restaurantCheckoutInput(fields,{total,sessionId=null,openingRequired=true}={}){
 const method=String(fields.get('method')||''),reference=String(fields.get('reference')||'').trim(),confirmed=fields.has('confirmed');
 if(!Object.hasOwn(methods,method)||!Number.isSafeInteger(total)||total<=0)throw Error('Seleccione um meio de pagamento e confira o total.');
 if(!sessionId&&openingRequired)throw Error('Abra o caixa antes de cobrar.');
 if(method!=='cash'&&!confirmed)throw Error('Confirme o recebimento digital antes de fechar.');
 if(Array.from(reference).length>128)throw Error('A referência do pagamento é demasiado longa.');
 let received=0;
 if(method==='cash'){
  try{received=toCents(String(fields.get('cash_received')||''));}catch{throw Error('Indique um valor recebido válido.');}
  if(received<total)throw Error('O dinheiro recebido é inferior ao total.');
 }
 return {method,confirmed:method==='cash'?false:confirmed,session_id:sessionId,cash_received_cents:received,expected_total_cents:total,reference:method==='cash'?'':reference};
}
export function restaurantCheckoutSummary(quote,input,label='Comanda'){
 const lines=quote.items.map(item=>item.quantity+' × '+item.snapshot_name+' · '+MONEY(item.line_total_cents));
 return label+'\n\n'+lines.join('\n')+'\n\nTotal: '+MONEY(quote.total_cents)+'\nMeio: '+methods[input.method]+
  (input.method==='cash'?'\nRecebido: '+MONEY(input.cash_received_cents)+'\nTroco: '+MONEY(input.cash_received_cents-quote.total_cents):'\nRecebimento digital confirmado pelo operador.')+
  '\n\nConfirmar o pagamento e encerrar esta comanda?';
}
const explain=error=>errors[error?.detail||error?.message]||(/denied|forbidden|unauthorized|locked/.test(error?.detail||error?.message||'')?
 'O acesso ao pagamento está indisponível. Actualize a sessão e a filial.':'Sem confirmação do servidor. Consulte o resultado antes de repetir o pagamento.');
export function renderRestaurantPaymentRecovery({references=[],tabs=[],working=false,online=true,storageError=''}={}){
 if(!references.length&&!storageError)return '';
 return '<section class="shop-box restaurant-payment-recovery" aria-label="Recuperação de pagamentos"><h3>Pagamentos e recibos por verificar</h3>'+
  (storageError?'<p class="shop-error" role="alert">'+esc(storageError)+'</p>':'')+
  '<div class="restaurant-guest-queue">'+references.map(ref=>{
   const tab=tabs.find(tab=>tab.id===ref.tabId),title=tab?.label||'Comanda '+ref.tabId.slice(0,8).toUpperCase(),disabled=working||!online;
   const state=ref.status||'unknown',paid=state==='paid',terminal=paid||state==='paid_elsewhere'||state==='closed';
   const text=paid?'Pagamento confirmado. O recibo pode ser recuperado.':state==='paid_elsewhere'?'Esta comanda foi paga por outra operação. Confira a venda nas Vendas recentes.':
    state==='closed'?'A comanda foi encerrada sem um pagamento associado a esta referência.':state==='not_found'?'O servidor ainda não encontrou este pagamento. Confira antes de uma nova confirmação.':'O resultado deste pagamento ainda precisa de confirmação.';
   return '<article class="restaurant-guest-session" data-restaurant-payment-record="'+esc(ref.tabId)+'"><h4>'+esc(title)+'</h4><p role="status">'+esc(text)+'</p>'+
    (paid?'<p><strong>'+MONEY(ref.result.total_cents)+'</strong> · '+esc(methods[ref.result.method]||'Pagamento')+'</p>':'')+
    '<div class="restaurant-guest-actions">'+(!terminal?'<button type="button" data-restaurant-payment-action="lookup" data-payment-tab="'+esc(ref.tabId)+'"'+(disabled?' disabled':'')+'>Consultar resultado</button>':'')+
    (state==='not_found'&&ref.payload?'<button type="button" data-restaurant-payment-action="retry" data-payment-tab="'+esc(ref.tabId)+'"'+(disabled?' disabled':'')+'>Repetir a mesma confirmação</button>':'')+
    (state==='not_found'&&!ref.payload?'<p class="shop-help">Volte a conferir a conta no formulário da comanda. A referência desta tentativa será conservada.</p>':'')+
    (paid?'<button type="button" data-restaurant-payment-action="receipt" data-payment-tab="'+esc(ref.tabId)+'"'+(disabled?' disabled':'')+'>Abrir recibo</button>':'')+
    (terminal?'<button type="button" data-restaurant-payment-action="done" data-payment-tab="'+esc(ref.tabId)+'"'+(working?' disabled':'')+'>Concluir verificação</button>':'')+'</div></article>';
  }).join('')+'</div></section>';
}

// Only UUID references survive a reload. The immutable payment details and all
// financial results remain in memory. Reading a reference never repeats a sale.
export function createRestaurantCheckout({root,client,getContext,signal,onBusy=()=>{},showMessage=()=>{},onConfirmed=async()=>{},onReceipt=async()=>{},
 confirm=message=>showConfirmModal({title:'Conferir conta e recebimento',message,confirmText:'Confirmar pagamento e fechar',cancelText:'Voltar'}),
 windowImpl=globalThis.window,documentImpl=globalThis.document,cryptoObject=globalThis.crypto,storage,timeoutMs=15000}){
 let scopeKey='',generation=0,receiptSerial=0,working=false,confirming=false,references=[],storageError='',renderedSlot=null,renderedHTML='';
 let drafts=new Map(),restored=new WeakSet();
 const callbackRequests=new Set();
 const available=()=>['restaurantCheckoutQuote','restaurantCheckoutLookup','restaurantCheckoutPay'].every(name=>typeof client[name]==='function');
 const eligible=c=>Boolean(c?.enabled&&!c.blocked&&['owner','manager','cashier'].includes(c.role)&&[c.userId,c.businessId,c.branchId].every(uuid));
 const identity=c=>eligible(c)?restaurantCheckoutStorageKey(c)+':'+c.role:'';
 const store=()=>{try{return storage===undefined?windowImpl.sessionStorage:storage;}catch{return null;}};
 function persist(){
  try{const target=store();if(!target)throw Error('storage');const key=restaurantCheckoutStorageKey(getContext()),raw=JSON.stringify(restaurantCheckoutReferences(references));
   if(references.length){target.setItem(key,raw);if(target.getItem(key)!==raw)throw Error('storage');}else target.removeItem(key);
   storageError='';return true;
  }catch{storageError='Não foi possível guardar a referência neste dispositivo. O envio fica bloqueado; mantenha esta página aberta e consulte o resultado das tentativas existentes.';return false;}
 }
 function reset(){
  generation++;receiptSerial++;scopeKey='';references=[];drafts=new Map();restored=new WeakSet();storageError='';renderedSlot=null;renderedHTML='';
  if(confirming){confirming=false;closeModal();}if(working){working=false;onBusy(false);}
  for(const request of callbackRequests)request.abort();callbackRequests.clear();
  root.querySelector('[data-restaurant-payment-recovery]')?.replaceChildren();
 }
 function context(){
  const c=getContext(),next=identity(c);if(next!==scopeKey){reset();scopeKey=next;
   if(next)try{references=restaurantCheckoutReferences(store()?.getItem(restaurantCheckoutStorageKey(c))).map(ref=>({...ref,status:'unknown'}));}
   catch{storageError='As referências guardadas não puderam ser lidas. Confira os pagamentos nas Vendas recentes antes de continuar neste dispositivo.';}
  }return c;
 }
 const current=(key,epoch)=>{
  if(generation===epoch&&identity(getContext())!==scopeKey)context();
  return !signal.aborted&&scopeKey===key&&generation===epoch&&identity(getContext())===key;
 };
 const begin=()=>{working=true;onBusy(true);render();};
 const finish=(key,epoch)=>{if(current(key,epoch)){working=false;onBusy(false);render();}else context();};
 const network=async(task)=>{
  let timer;try{return await Promise.race([task,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('restaurant_payment_timeout')),timeoutMs);})]);}finally{clearTimeout(timer);}
 };
 const callback=async(fn,args,isCurrent)=>{
  const request=new AbortController(),abort=()=>request.abort();callbackRequests.add(request);signal.addEventListener('abort',abort,{once:true});
  try{return await network(Promise.resolve().then(()=>fn(...args,isCurrent,{signal:request.signal})));}
  finally{request.abort();callbackRequests.delete(request);signal.removeEventListener('abort',abort);}
 };
 function capture(){
  const c=context();if(c.ownsPayment===false||!eligible(c))return;
  const active=documentImpl.activeElement;
  for(const form of root.querySelectorAll('[data-shop-form="restaurant_tab_pay"]')){
   const id=form.elements.tab_id?.value;if(!uuid(id))continue;
   const focus=form.contains(active)?{name:active.name,start:active.selectionStart,end:active.selectionEnd}:null;
   drafts.set(id,{method:form.elements.method.value,cash:form.elements.cash_received.value,reference:form.elements.reference.value,
    confirmed:form.elements.confirmed.checked,total:form.dataset.restaurantTotal,open:form.closest('details')?.open,focus});
  }
 }
 function render(){
  const c=context(),slot=root.querySelector('[data-restaurant-payment-recovery]');
  if(slot){const html=eligible(c)?renderRestaurantPaymentRecovery({references,tabs:c.tabs||[],working,online:c.online,storageError}):'';
   if(slot!==renderedSlot||html!==renderedHTML){slot.innerHTML=html;renderedSlot=slot;renderedHTML=html;}}
  if(c.ownsPayment===false)return;
  for(const form of root.querySelectorAll('[data-shop-form="restaurant_tab_pay"]')){
   const id=form.elements.tab_id?.value,draft=drafts.get(id),ref=references.find(ref=>ref.tabId===id);
   if(!restored.has(form)){
    restored.add(form);
    if(draft&&eligible(c)){
     form.elements.method.value=draft.method;form.elements.cash_received.value=draft.cash;form.elements.reference.value=draft.reference;
     form.elements.confirmed.checked=draft.confirmed&&draft.total===form.dataset.restaurantTotal;
     if(form.closest('details'))form.closest('details').open=draft.open;
     const dialog=form.closest("dialog");
     if(draft.open&&dialog&&!dialog.open)dialog.showModal();
     form.elements.method.dispatchEvent(new windowImpl.Event('input',{bubbles:true}));
     if(draft.focus){const field=form.elements.namedItem(draft.focus.name);field?.focus({preventScroll:true});try{field?.setSelectionRange(draft.focus.start,draft.focus.end);}catch{}}
    }
   }
   const blocked=working||!eligible(c)||!available()||!c.online||!!storageError||!!ref&&(ref.status!=='not_found'||!!ref.payload);
   const submit=form.querySelector('button[type="submit"]');if(submit)submit.textContent='Conferir conta e cobrar';
   for(const control of form.querySelectorAll('button,input:not([type="hidden"]),select'))control.disabled=blocked;
   const feedback=form.querySelector('[data-restaurant-payment-status]');
   if(feedback)feedback.textContent=!available()?'A cobrança está indisponível nesta versão. Actualize a aplicação.':
    !c.online?'Sem ligação. A cobrança fica bloqueada.':ref&&blocked?'Consulte o pagamento por verificar acima antes de continuar.':'';
  }
 }
 async function displayReceipt(ref,key,epoch){
  if(!current(key,epoch)||ref.status!=='paid')return;
  const lease=++receiptSerial;let active=true;
  try{await callback(onReceipt,[ref.result,{...getContext()}],()=>active&&lease===receiptSerial&&current(key,epoch));}
  catch{active=false;if(current(key,epoch))showMessage('Pagamento confirmado. O recibo continua disponível em «Abrir recibo» ou nas Vendas recentes.',true);}
 }
 async function confirmed(ref,result,key,epoch,payload=null,{openReceipt=false}={}){
  if(!current(key,epoch))return;
  if(result.operation_id!==ref.key||result.tab_id!==ref.tabId)throw Error('restaurant_payment_response');
  ref.status='paid';ref.result=result;ref.payload=null;persist();render();
  showMessage('Pagamento confirmado. A comanda foi encerrada.');
  let refreshActive=true;
  const refresh=callback(onConfirmed,[result,payload],()=>refreshActive&&current(key,epoch)).catch(()=>{
   if(current(key,epoch))showMessage('Pagamento confirmado. Actualize as mesas; o recibo continua disponível.',true);
  }).finally(()=>{refreshActive=false;});
  await Promise.all([refresh,current(key,epoch)&&openReceipt?displayReceipt(ref,key,epoch):Promise.resolve()]);
 }
 async function send(ref,payload,c,key,epoch){
  ref.payload=Object.freeze({...payload});ref.status='unknown';
  if(!persist())return;
  render();
  try{const result=await network(client.restaurantCheckoutPay(c.businessId,c.branchId,ref.tabId,ref.payload,{signal}));
   if(current(key,epoch))await confirmed(ref,result,key,epoch,payload,{openReceipt:true});
  }catch(error){if(current(key,epoch)){
   const code=error?.detail||error?.message;
   if(definitive.has(code)){ref.status='not_found';ref.payload=null;}
   showMessage(explain(error),true);
  }}
 }
 async function submit(form){
  const c=context();if(signal.aborted||!eligible(c)||!available()||!c.online||working||c.busy||storageError||!root.contains(form))return;
  const fields=new windowImpl.FormData(form),tabId=String(fields.get('tab_id')||''),tab=(c.tabs||[]).find(tab=>tab.id===tabId&&tab.state==='open');
  if(!tab||!uuid(tabId))return;
  let ref=references.find(ref=>ref.tabId===tabId);
  if(ref&&(ref.status!=='not_found'||ref.payload)){showMessage('Consulte o resultado do pagamento por verificar antes de continuar.',true);return;}
  if(!ref&&references.length>=20){showMessage('Conclua a verificação dos pagamentos guardados antes de iniciar outro.',true);return;}
  try{restaurantCheckoutInput(fields,{total:Number(form.dataset.restaurantTotal),sessionId:c.sessionId,openingRequired:c.openingRequired});}catch(error){showMessage(error.message,true);return;}
  const key=scopeKey,epoch=generation;begin();
  try{
   const quote=await network(client.restaurantCheckoutQuote(c.businessId,c.branchId,tabId,{signal}));
   if(!current(key,epoch)||!getContext().online||!root.contains(form))return;
   if(quote.state!=='open'||!quote.can_pay){showMessage(quote.blockers.map(item=>blockers[item.code]).filter(Boolean).join(' ')||'A comanda já não está disponível para cobrança. Actualize as mesas.',true);return;}
   const live=getContext();
   let input;try{input=restaurantCheckoutInput(fields,{total:quote.total_cents,sessionId:live.sessionId,openingRequired:live.openingRequired});}
   catch(error){showMessage(error.message,true);return;}
   confirming=true;const accepted=await confirm(restaurantCheckoutSummary(quote,input,tab.label));confirming=false;
   if(!accepted||!current(key,epoch)||!getContext().online||!root.contains(form)||getContext().sessionId!==live.sessionId)return;
   if(!ref){ref={tabId,key:cryptoObject.randomUUID(),createdAt:new Date().toISOString(),status:'unknown'};references.push(ref);}
   await send(ref,{...input,operation_id:ref.key,quote_fingerprint:quote.fingerprint},c,key,epoch);
  }catch(error){if(current(key,epoch))showMessage(explain(error),true);}
  finally{confirming=false;finish(key,epoch);}
 }
 async function lookup(tabId){
  const c=context(),ref=references.find(ref=>ref.tabId===tabId);if(!ref||!eligible(c)||!available()||!c.online||working||c.busy||signal.aborted)return;
  const key=scopeKey,epoch=generation;begin();
  try{const response=await network(client.restaurantCheckoutLookup(c.businessId,c.branchId,ref.tabId,ref.key,{signal}));
   if(!current(key,epoch))return;
   if(response.status==='paid'&&response.result)await confirmed(ref,response.result,key,epoch);
   else{ref.status=response.status;ref.result=null;if(response.status!=='not_found')ref.payload=null;
    if(response.status==='not_found')showMessage(ref.payload?'Ainda não há pagamento confirmado. Pode repetir apenas a mesma confirmação.':'Ainda não há pagamento confirmado. Confira novamente a conta; a mesma referência será utilizada.',true);
    else{showMessage(response.status==='paid_elsewhere'?'Esta comanda foi paga por outra operação. Confira as Vendas recentes.':'Esta comanda já foi encerrada. Actualize as mesas.',true);
     let active=true;try{await callback(onConfirmed,[null,null],()=>active&&current(key,epoch));}catch{}finally{active=false;}}
   }
  }catch(error){if(current(key,epoch))showMessage(explain(error),true);}finally{confirming=false;finish(key,epoch);}
 }
 async function retry(tabId){
  const c=context(),ref=references.find(ref=>ref.tabId===tabId);if(!ref?.payload||ref.status!=='not_found'||!eligible(c)||!c.online||working||c.busy||signal.aborted)return;
  const key=scopeKey,epoch=generation,payload=ref.payload;begin();
  try{confirming=true;const accepted=await confirm('Repetir a mesma confirmação de '+MONEY(payload.expected_total_cents)+'? A referência e os dados originais serão conservados.');confirming=false;
   if(accepted&&current(key,epoch)&&getContext().online)await send(ref,payload,c,key,epoch);
  }catch(error){if(current(key,epoch))showMessage(explain(error),true);}finally{confirming=false;finish(key,epoch);}
 }
 root.addEventListener('submit',event=>{const form=event.target;if(!form.matches?.('[data-shop-form="restaurant_tab_pay"]')||getContext()?.ownsPayment===false)return;
  event.preventDefault();event.stopImmediatePropagation();void submit(form);
 },{capture:true,signal});
 root.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-restaurant-payment-action]');if(!button||!root.contains(button))return;
  event.preventDefault();event.stopImmediatePropagation();const c=context(),id=button.dataset.paymentTab,ref=references.find(ref=>ref.tabId===id);
  if(!eligible(c)||working||c.busy||!ref)return;
  const action=button.dataset.restaurantPaymentAction;
  if(action==='lookup')void lookup(id);else if(action==='retry')void retry(id);
  else if(action==='receipt'&&c.online&&ref.status==='paid'){
   const key=scopeKey,epoch=generation;begin();void displayReceipt(ref,key,epoch).finally(()=>finish(key,epoch));
  }else if(action==='done'&&['paid','paid_elsewhere','closed'].includes(ref.status)){references=references.filter(value=>value!==ref);persist();render();}
 },{capture:true,signal});
 const refreshReferences=async()=>{const c=context();if(!eligible(c)||!c.online)return;for(const ref of [...references]){if(!['paid','paid_elsewhere','closed'].includes(ref.status))await lookup(ref.tabId);}};
 const timer=setInterval(()=>{render();},1000);
 windowImpl.addEventListener('online',()=>{render();void refreshReferences();},{signal});
 windowImpl.addEventListener('offline',render,{signal});
 windowImpl.addEventListener('pronto-screen-locked',reset,{signal});
 signal.addEventListener('abort',()=>{clearInterval(timer);reset();},{once:true});
 return {render,capture,reset,submit,lookup};
}
