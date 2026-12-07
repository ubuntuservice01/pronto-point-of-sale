import {normalizeGuestServiceResponse} from './restaurant-service-model.js';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const kinds=['waiter','cutlery','napkins','assistance','bill'];
const ended=new Set(['rejected','blocked','expired','revoked','closed']);
const labels={waiter:'Chamar empregado',cutlery:'Pedir talheres',napkins:'Pedir guardanapos',assistance:'Pedir ajuda',bill:'Solicitar conta da mesa'};
const names={waiter:'Chamada ao empregado',cutlery:'Pedido de talheres',napkins:'Pedido de guardanapos',assistance:'Pedido de ajuda',bill:'Pedido de conta da mesa'};
const states={pending:'A aguardar atendimento',acknowledged:'A equipa recebeu o pedido',resolved:'Atendido',cancelled:'Encerrado'};
const timestamp=value=>new Date(value).toLocaleString('pt-MZ',{timeZone:'Africa/Maputo'});

// Keep only a random operation reference. Contacts, order lines and service data stay in memory.
export function createPendingGuestServiceStore({storage=globalThis.sessionStorage,cryptoObject=globalThis.crypto}={}){
 const storageKey=(slug,session,kind)=>{
  if(!uuid.test(slug||'')||!uuid.test(session||'')||!kinds.includes(kind))throw Error('restaurant_service_scope');
  return 'pronto.restaurant.service.v1:'+slug.toLowerCase()+':'+session.toLowerCase()+':'+kind;
 };
 function read(slug,session,kind){
  try{const value=JSON.parse(storage.getItem(storageKey(slug,session,kind))||'null');if(value===null)return null;
   if(value.version!==1||!uuid.test(value.key||'')||value.kind!==kind)throw Error();return {version:1,key:value.key,kind};
  }catch{throw Error('restaurant_service_storage');}
 }
 return {
  read,
  begin(slug,session,kind){
   const previous=read(slug,session,kind);if(previous)return previous;
   const value={version:1,key:cryptoObject.randomUUID(),kind};
   try{const key=storageKey(slug,session,kind),encoded=JSON.stringify(value);storage.setItem(key,encoded);if(storage.getItem(key)!==encoded)throw Error();}
   catch{throw Error('restaurant_service_storage');}return value;
  },
  clear(slug,session,kind,key){try{if(read(slug,session,kind)?.key===key)storage.removeItem(storageKey(slug,session,kind));return read(slug,session,kind)?.key!==key;}catch{return false;}}
 };
}

export function restaurantGuestServiceError(error){
 const code=error?.detail||error?.message||'';
 if(/storage/.test(code))return 'O navegador não consegue guardar a referência com segurança. Active o armazenamento do site ou peça ajuda ao empregado.';
 if(/cooldown|rate_limit|too_many/.test(code))return 'Aguarde antes de fazer outra chamada. Consulte o resultado desta tentativa antes de repetir.';
 if(/bill.*(pending|orders)|pending.*(bill|order)/.test(code))return 'Existem pedidos que precisam de confirmação do balcão. Peça ao empregado para os conferir antes da conta.';
 if(/unavailable|denied|unauthorized|session|closed|premium/.test(code))return 'Esta acção está indisponível. Actualize o atendimento ou fale com o empregado.';
 return 'Não foi possível confirmar a operação. Consulte o resultado antes de tentar novamente.';
}

export function mountRestaurantGuestService({root,slug,client,storage,cryptoObject=globalThis.crypto,windowObject=globalThis.window,documentObject=globalThis.document,pollInterval=3000,onChange}={}){
 const aborter=new AbortController(),signal=aborter.signal;
 const make=(tag,text,cls)=>{const node=documentObject.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;};
 let store;try{store=createPendingGuestServiceStore({storage:storage===undefined?windowObject.sessionStorage:storage,cryptoObject});}catch{}
 let access=null,sessionId='',authorized=false,generation=0,sequence=0,network=null,timer=null,stopped=false,paused=false,reading=false,busy=false;
 let snapshot=null,stale=true,checkedAt=null,failures=0,feedback='',storageFailed=false,pending=new Map(),listSignature='',dialogKind=null,confirmingKind=null,terminalReceipt=false;
 const panel=make('section',null,'restaurant-guest-service');panel.append(make('h2','Atendimento da mesa'));
 const sync=make('p',null,'guest-note'),status=make('p',null,'guest-feedback');sync.dataset.serviceSync='';status.dataset.serviceFeedback='';status.setAttribute('role','status');
 const explanation=make('p','Pode pedir apoio à equipa e solicitar a conta da mesa. As chamadas não acrescentam artigos nem valores à comanda.','guest-note');
 const actions=make('div',null,'restaurant-guest-service-actions'),buttons=new Map();
 for(const kind of kinds){const button=make('button',labels[kind],kind==='bill'?'primary':'');button.type='button';button.dataset.serviceAction='request';button.dataset.serviceKind=kind;buttons.set(kind,button);actions.append(button);}
 const billNote=make('p',null,'restaurant-guest-service-bill');billNote.dataset.serviceBill='';
 const references=make('div');references.dataset.serviceRecoveries='';
 const history=make('section',null,'restaurant-guest-service-history');history.dataset.serviceHistory='';history.setAttribute('aria-label','As minhas chamadas');
 const refresh=make('button','Actualizar atendimento');refresh.type='button';refresh.dataset.serviceAction='refresh';
 const dialog=make('dialog',null,'restaurant-guest-service-dialog');dialog.setAttribute('aria-labelledby','restaurant-service-confirm-title');
 const dialogTitle=make('h2','Solicitar conta da mesa');dialogTitle.id='restaurant-service-confirm-title';
 dialog.append(dialogTitle,make('p','Este pedido é para a conta partilhada da mesa. Novos pedidos digitais da mesa ficam suspensos enquanto o balcão prepara a conta.'),make('p','O balcão confirma os valores e o pagamento. Solicitar a conta não significa que foi paga.','guest-note'));
 const back=make('button','Voltar');back.type='button';back.dataset.serviceAction='dismiss';
 const confirm=make('button','Confirmar pedido da conta','primary');confirm.type='button';confirm.dataset.serviceAction='confirm';dialog.append(back,confirm);
 panel.append(sync,status,explanation,actions,billNote,references,history,refresh);root.replaceChildren(panel,dialog);root.hidden=true;
 const available=()=>!stopped&&!paused&&!documentObject.hidden&&windowObject.navigator?.onLine!==false;
 const canRead=()=>Boolean(sessionId&&authorized&&available()&&!access?.loading&&!access?.busy&&access?.healthy);
 const canLookup=()=>Boolean(sessionId&&available()&&!access?.loading&&!access?.busy&&(authorized?access?.healthy:true));
 const canWrite=kind=>Boolean(canRead()&&snapshot&&!stale&&!storageFailed&&!busy&&snapshot.allowed_kinds.includes(kind)&&(kind!=='bill'||snapshot.bill.can_request&&!snapshot.bill.requested));
 const active=kind=>snapshot?.requests.some(request=>request.kind===kind&&['pending','acknowledged'].includes(request.status));
 const current=op=>!stopped&&sessionId===op.session&&generation===op.generation&&sequence===op.sequence;
 function schedule(delay){
  clearTimeout(timer);timer=null;if(!canRead()||busy)return;
  const interval=Number.isFinite(pollInterval)?Math.max(250,pollInterval):3000;
  timer=setTimeout(()=>void refreshSnapshot(),delay??Math.min(30000,interval*2**Math.min(failures,4)));
 }
 function closeDialog(){dialogKind=null;if(dialog.open)dialog.close();}
 function stopNetwork({uncertain=false}={}){
  if(uncertain&&network?.kind&&pending.has(network.kind))pending.get(network.kind).phase='uncertain';
  sequence++;network?.controller.abort();network=null;reading=false;busy=false;
 }
 function operation(type,kind=null){
  stopNetwork();const controller=new AbortController(),op={session:sessionId,generation,sequence:++sequence,controller,type,kind};network=op;return op;
 }
 async function call(op,action,data){
  let timeout,abortListener;
  const interrupted=new Promise((_,reject)=>{abortListener=()=>reject(Object.assign(Error('aborted'),{name:'AbortError'}));op.controller.signal.addEventListener('abort',abortListener,{once:true});});
  const deadline=new Promise((_,reject)=>{timeout=setTimeout(()=>{reject(Error('restaurant_service_timeout'));op.controller.abort();},15000);});
  try{return normalizeGuestServiceResponse(action,await Promise.race([client.service(slug,action,data,{signal:op.controller.signal}),deadline,interrupted]),{key:data.key});}
  finally{clearTimeout(timeout);op.controller.signal.removeEventListener('abort',abortListener);}
 }
 function renderReferences(){
  const focused=references.contains(documentObject.activeElement)?{action:documentObject.activeElement.dataset.serviceAction,kind:documentObject.activeElement.dataset.serviceKind}:null;
  references.replaceChildren();
  for(const [kind,entry] of pending){
   const card=make('section',null,'restaurant-guest-service-recovery');card.dataset.servicePending=kind;
   card.append(make('h3',names[kind]));
   const text=entry.phase==='submitting'?'A enviar…':entry.phase==='recovering'?'A consultar o resultado…':entry.phase==='missing'?'A última consulta não encontrou esta referência. Pode consultar novamente ou repetir com a mesma referência.':'Esta tentativa precisa de confirmação. Consulte o resultado antes de repetir.';
   card.append(make('p',text));
   const lookup=make('button','Consultar resultado');lookup.type='button';lookup.dataset.serviceAction='lookup';lookup.dataset.serviceKind=kind;lookup.disabled=!canLookup()||busy;card.append(lookup);
   if(authorized&&entry.phase==='missing'){
    const retry=make('button','Tentar novamente');retry.type='button';retry.dataset.serviceAction='retry';retry.dataset.serviceKind=kind;retry.disabled=!canWrite(kind);card.append(retry);
   }
   references.append(card);
  }
  if(focused)references.querySelector('[data-service-action="'+focused.action+'"][data-service-kind="'+focused.kind+'"]')?.focus({preventScroll:true});
 }
 function render(){
  if(stopped)return;root.hidden=!sessionId||!authorized&&!pending.size&&!terminalReceipt;
  panel.querySelector('h2').textContent=authorized?'Atendimento da mesa':'Resultado do atendimento';
  actions.hidden=!authorized;history.hidden=!authorized;billNote.hidden=!authorized;refresh.hidden=!authorized;explanation.hidden=!authorized;
  sync.dataset.serviceState=stale?'stale':reading?'loading':'current';
  sync.textContent=!authorized?'A sessão terminou. Apenas pode consultar o resultado de uma tentativa anterior.':windowObject.navigator?.onLine===false?'Sem internet. As chamadas não são enviadas automaticamente.':stale?'O atendimento precisa de actualização. Os últimos estados podem ter mudado.':'Atendimento actualizado.';
  if(authorized&&checkedAt)sync.textContent+=' Última consulta: '+timestamp(checkedAt)+'.';
  status.textContent=feedback;status.hidden=!feedback;
  for(const [kind,button] of buttons){button.disabled=!canWrite(kind)||pending.has(kind)||active(kind);button.textContent=active(kind)?names[kind]+' · em atendimento':labels[kind];}
  billNote.textContent=snapshot?.bill.requested?'A conta da mesa já foi solicitada'+(snapshot.bill.requested_at?' em '+timestamp(snapshot.bill.requested_at):'')+'. Aguarde o balcão; o pagamento ainda precisa de confirmação.':'A conta é partilhada pela mesa. Os valores dos outros clientes não são apresentados aqui.';
  refresh.disabled=!canRead()||reading||busy;
  renderReferences();
  const signature=JSON.stringify(snapshot?.requests||[]);
  if(signature!==listSignature){
   listSignature=signature;history.replaceChildren(make('h3','As minhas chamadas'));
   if(!snapshot?.requests.length)history.append(make('p','Ainda não tem chamadas registadas nesta sessão.','guest-note'));
   for(const request of snapshot?.requests||[]){
    const card=make('article',null,'restaurant-guest-service-record');card.dataset.serviceRequest=request.id;card.dataset.serviceRequestState=request.status;
    card.append(make('h4',names[request.kind]),make('p',states[request.status],'restaurant-guest-service-state'),make('p','Registado em '+timestamp(request.created_at)+'. Última alteração: '+timestamp(request.updated_at)+'.','guest-note'));history.append(card);
   }
  }
 }
 function loadReferences(){
  pending=new Map();storageFailed=false;
  try{if(!store)throw Error('restaurant_service_storage');for(const kind of kinds){const saved=store.read(slug,sessionId,kind);if(saved)pending.set(kind,{...saved,phase:'uncertain'});}}
  catch(error){storageFailed=true;feedback=restaurantGuestServiceError(error);}
 }
 async function refreshSnapshot(){
  clearTimeout(timer);timer=null;if(!canRead()||reading||busy){schedule();return;}
  const op=operation('snapshot');reading=true;render();
  try{
   const value=await call(op,'snapshot',{});if(!current(op)||!canRead())return;
   if(value.session_id!==sessionId)throw Error('restaurant_service_response');
   snapshot=value;checkedAt=value.generated_at;stale=false;failures=0;
  }catch(error){if(!current(op))return;stale=true;failures++;}
  finally{if(current(op)){reading=false;network=null;render();schedule();}}
 }
 function rememberResult(kind,result){
  const entry=pending.get(kind);if(!entry||!result.request||result.request.key!==entry.key||result.request.kind!==kind)throw Error('restaurant_service_response');
  const removed=store?.clear(slug,sessionId,kind,entry.key);
  if(removed)pending.delete(kind);else entry.phase='uncertain';
  feedback=authorized?names[kind]+' registado. O estado actual será confirmado na próxima consulta.':'A tentativa foi registada. Confirme a situação com o balcão.';
  if(!authorized)terminalReceipt=true;
  if(!removed)feedback+=' Não foi possível limpar a referência no navegador; consulte novamente antes de repetir.';
  if(authorized&&kind==='bill'&&result.bill?.requested){snapshot=snapshot?{...snapshot,bill:{...result.bill,can_request:false}}:null;}
  if(authorized)onChange?.({kind,request:result.request});
 }
 async function request(kind,{retry=false}={}){
  if(!kinds.includes(kind)||!canWrite(kind)||active(kind)||pending.has(kind)&&(!retry||pending.get(kind).phase!=='missing'))return;
  try{if(!store)throw Error('restaurant_service_storage');const record=store.begin(slug,sessionId,kind);pending.set(kind,{...record,phase:'submitting'});}
  catch(error){storageFailed=true;feedback=restaurantGuestServiceError(error);render();return;}
  const op=operation('request',kind),key=pending.get(kind).key;busy=true;feedback='';render();
  try{const result=await call(op,'request',{key,kind,confirmed:kind==='bill'});if(!current(op))return;rememberResult(kind,result);stale=true;}
  catch(error){if(!current(op))return;pending.get(kind).phase='uncertain';feedback=restaurantGuestServiceError(error);}
  finally{if(current(op)){busy=false;network=null;render();void refreshSnapshot();}}
 }
 async function lookup(kind){
  if(!pending.has(kind)||!canLookup()||busy)return;
  const op=operation('lookup',kind),key=pending.get(kind).key;pending.get(kind).phase='recovering';busy=true;feedback='';render();
  try{
   const result=await call(op,'lookup',{key});if(!current(op))return;
   if(result.matched){rememberResult(kind,result);if(authorized)stale=true;}else pending.get(kind).phase='missing';
  }catch(error){if(!current(op))return;pending.get(kind).phase='uncertain';feedback=restaurantGuestServiceError(error);}
  finally{if(current(op)){busy=false;network=null;render();if(authorized)void refreshSnapshot();}}
 }
 async function reconnect(){
  if(!authorized){render();return;}
  await refreshSnapshot();
  for(const [kind,entry] of pending){if(!canLookup()||busy)break;if(entry.phase==='uncertain')await lookup(kind);}
 }
 function pause(){clearTimeout(timer);timer=null;stopNetwork({uncertain:true});stale=true;closeDialog();render();}
 root.addEventListener('click',event=>{
  const button=event.target.closest('button[data-service-action]');if(!button||button.disabled)return;
  const action=button.dataset.serviceAction,kind=button.dataset.serviceKind;
  if(action==='dismiss'){closeDialog();return;}
  if(action==='confirm'){
   const next=dialogKind;closeDialog();if(next&&canWrite('bill'))void request('bill',{retry:next==='retry'});return;
  }
  if(action==='refresh'){void refreshSnapshot();return;}
  if(action==='lookup'){void lookup(kind);return;}
  if(!['request','retry'].includes(action)||!canWrite(kind))return;
  if(kind==='bill'){
   dialogKind=action;confirmingKind=kind;confirm.disabled=false;
   if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');back.focus();return;
  }
  void request(kind,{retry:action==='retry'});
 },{signal});
 dialog.addEventListener('cancel',()=>{dialogKind=null;},{signal});
 dialog.addEventListener('close',()=>{if(confirmingKind){buttons.get(confirmingKind)?.focus({preventScroll:true});confirmingKind=null;}},{signal});
 windowObject.addEventListener('offline',pause,{signal});windowObject.addEventListener('online',()=>void reconnect(),{signal});
 documentObject.addEventListener('visibilitychange',()=>{if(documentObject.hidden)pause();else void reconnect();},{signal});
 windowObject.addEventListener('pagehide',()=>{paused=true;pause();},{signal});windowObject.addEventListener('pageshow',()=>{paused=false;void reconnect();},{signal});
 return {
  refresh:refreshSnapshot,
  updateSession(value){
   const previousReadable=canRead(),nextAuthorized=value?.session?.status==='authorized'&&value.session.credential_rotated===true;
   const nextId=value?.session?.credential_rotated&&(nextAuthorized||ended.has(value.session.status))&&uuid.test(value.session.id||'')?value.session.id:'';
   access=value;
   if(nextId!==sessionId||nextAuthorized!==authorized){
    pause();generation++;sessionId=nextId;authorized=Boolean(nextAuthorized&&nextId);snapshot=null;stale=true;checkedAt=null;failures=0;feedback='';listSignature='';pending=new Map();terminalReceipt=false;
    if(sessionId)loadReferences();render();if(authorized)void reconnect();return;
   }
   if(previousReadable&&!canRead())pause();else render();
   if(!previousReadable&&canRead())void reconnect();
  },
  stop(){stopped=true;generation++;closeDialog();clearTimeout(timer);stopNetwork();aborter.abort();pending.clear();snapshot=null;root.replaceChildren();root.hidden=true;}
 };
}
