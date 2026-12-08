import {prontoSupabaseConfig as config} from './pronto-supabase-config.js';
import {renderPublicMenu} from './restaurant-menu-public.js';
import {mountRestaurantOrder} from './restaurant-order.js';
import {mountRestaurantGuestService} from './restaurant-guest-service.js';
import {mountRestaurantGuestLoyalty} from './restaurant-guest-loyalty.js';
import {normalizeGuestServiceResponse,RESTAURANT_SERVICE_KINDS} from './restaurant-service-model.js';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const secretPattern=/^[a-f0-9]{64}$/;
const states=new Set(['pending','authorized','rejected','blocked','expired','revoked','closed']);
const terminal=new Set(['rejected','blocked','expired','revoked','closed']);
const storagePrefix='pronto.restaurant.guest.v1:';

export function tableSlug(search){
 const values=new URLSearchParams(search).getAll('mesa');
 return values.length===1&&uuid.test(values[0])?values[0].toLowerCase():null;
}

export function createGuestSecret(cryptoObject=globalThis.crypto){
 if(!cryptoObject?.getRandomValues)throw Error('guest_crypto_unavailable');
 return Array.from(cryptoObject.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
}

// Only broad labels are sent. No full user agent, fingerprint, contact or device ID.
export function guestDeviceLabel(userAgent=''){
 const text=String(userAgent).slice(0,500);
 const system=/Android/i.test(text)?'Android':/iPhone|iPad|iPod/i.test(text)?'iOS':/Windows/i.test(text)?'Windows':/Macintosh|Mac OS/i.test(text)?'macOS':/Linux/i.test(text)?'Linux':'Navegador';
 const browser=/Edg\//.test(text)?'Edge':/Firefox|FxiOS/.test(text)?'Firefox':/Chrome|CriOS/.test(text)?'Chrome':/Safari/.test(text)?'Safari':'';
 return browser?system+' · '+browser:system;
}

function safeSession(value){
 if(value==null)return null;
 if(!value||!uuid.test(value.id||'')||!states.has(value.status)||!Number.isFinite(Date.parse(value.expires_at))||! /^[a-z0-9-]{4,16}$/i.test(value.reference||''))throw Error('guest_invalid_response');
 let closure;
 if(value.closure!=null){
  const ended=value.closure,closedAt=typeof ended?.closed_at==='string'?Date.parse(ended.closed_at):NaN;
  // A terminal label alone is not evidence of a payment. This optional summary
  // belongs only to the original, rotated session closed by its own tab.
  if(value.status!=='closed'||value.credential_rotated!==true||value.digital_enabled===true||value.can_claim===true||
   !ended||!['paid','cancelled'].includes(ended.kind)||!Number.isFinite(closedAt)||closedAt>=Date.parse(value.expires_at))throw Error('guest_invalid_response');
  closure={kind:ended.kind,closed_at:ended.closed_at};
 }
 return {id:value.id,reference:value.reference,status:value.status,expires_at:value.expires_at,credential_rotated:value.credential_rotated===true,digital_enabled:value.digital_enabled===true,can_claim:value.can_claim===true,...(closure?{closure}:{})};
}

export function guestErrorMessage(error){
 switch(error?.message){
 case 'guest_storage_unavailable':return 'O navegador não consegue guardar esta sessão com segurança. Active o armazenamento do site e tente novamente, ou peça ajuda ao balcão.';
 case 'guest_crypto_unavailable':return 'Este navegador não permite criar uma sessão segura. Abra a ligação HTTPS num navegador actualizado ou fale com o balcão.';
 case 'guest_rate_limited':return 'Aguarde um pouco antes de voltar a pedir acesso. Se precisar de ajuda, fale com o balcão.';
 case 'guest_unavailable':return 'O acesso digital está indisponível. Pode continuar o atendimento com o empregado.';
 default:return 'Não foi possível actualizar o acesso. Verifique a internet e tente novamente. A mesma solicitação será conservada.';
 }
}

export function createRestaurantGuestClient({fetchImpl=globalThis.fetch,storage,cryptoObject=globalThis.crypto,baseUrl=config.url,publishableKey=config.publishableKey,deviceLabel='Navegador'}={}){
 function checkedSlug(slug){if(!uuid.test(slug||''))throw Error('guest_invalid_slug');return slug.toLowerCase();}
 function getStorage(){try{return storage===undefined?globalThis.sessionStorage:storage;}catch{throw Error('guest_storage_unavailable');}}
 function readSaved(slug){
  let value;try{const raw=getStorage()?.getItem(storagePrefix+checkedSlug(slug));if(!raw)return null;value=JSON.parse(raw);}catch{throw Error('guest_storage_unavailable');}
  if(value?.version!==1||!secretPattern.test(value.secret||'')||(value.claimSecret!=null&&!secretPattern.test(value.claimSecret)))throw Error('guest_storage_unavailable');
  return {version:1,secret:value.secret,...(value.claimSecret?{claimSecret:value.claimSecret}:{})};
 }
 function save(slug,value){
  try{const target=getStorage(),encoded=JSON.stringify(value),key=storagePrefix+checkedSlug(slug);if(!target)throw Error();target.setItem(key,encoded);if(target.getItem(key)!==encoded)throw Error();}
  catch{throw Error('guest_storage_unavailable');}
 }
 async function rpc(name,payload,signal){
  const response=await fetchImpl(baseUrl+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
  if(!response.ok){
   let detail='';try{detail=String((await response.json())?.message||'').slice(0,160);}catch{}
   const code=response.status===429||/rate_limit|too_many|cooldown/.test(detail)?'guest_rate_limited':response.status===401||response.status===403||/premium|unavailable|disabled/.test(detail)?'guest_unavailable':'guest_request_failed';
   const error=Error(code);if(/^restaurant_[a-z_]+$/.test(detail))error.detail=detail;throw error;
  }
  return response.json();
 }
 async function callGuest(slug,secret,action,{newSecret=null,signal}={}){
  if(!secretPattern.test(secret||'')||(newSecret!=null&&!secretPattern.test(newSecret)))throw Error('guest_invalid_secret');
  const value=await rpc('pronto_restaurant_guest',{p_slug:checkedSlug(slug),p_secret:secret,p_action:action,p_new_secret:newSecret,p_device:action==='request'?deviceLabel.slice(0,80):''},signal);
  return safeSession(value);
 }
 async function rotate(slug,saved,session,signal){
  if(session?.status!=='authorized'||session.credential_rotated||!session.can_claim)return session;
  const next={...saved,claimSecret:saved.claimSecret||createGuestSecret(cryptoObject)};
  // Persist the proposed replacement before the request: a lost response must not lose access.
  save(slug,next);
  let result;
  try{result=await callGuest(slug,next.secret,'claim',{newSecret:next.claimSecret,signal});}
  catch(error){
   // A suspension can race an approval. Preserve the server's read-only state.
   if(error?.message==='guest_unavailable')return callGuest(slug,next.secret,'status',{signal});
   throw error;
  }
  if(!result)throw Error('guest_request_failed');
  if(!result.credential_rotated){
   if(result.status!=='authorized'||!result.can_claim)return result;
   throw Error('guest_request_failed');
  }
  save(slug,{version:1,secret:next.claimSecret});return result;
 }
 async function resume(slug,{signal}={}){
  const saved=readSaved(slug);if(!saved)return null;
  if(saved.claimSecret){
   const claimed=await callGuest(slug,saved.claimSecret,'status',{signal});
   if(claimed){save(slug,{version:1,secret:saved.claimSecret});return claimed;}
  }
  const session=await callGuest(slug,saved.secret,'status',{signal});
  return rotate(slug,saved,session,signal);
 }
 async function capability(name,slug,payload,{signal}={}){
  const saved=readSaved(slug);
  if(!saved||saved.claimSecret)throw Error('guest_unavailable');
  return rpc(name,{p_slug:checkedSlug(slug),p_secret:saved.secret,...payload},signal);
 }
 return {
  hasSession(slug){return !!readSaved(slug);},
  async table(slug,{signal}={}){
   const value=await rpc('pronto_public_restaurant_table',{p_slug:checkedSlug(slug)},signal);
   if(value==null)return null;
   if(typeof value.table_name!=='string'||typeof value.business_name!=='string'||typeof value.available!=='boolean')throw Error('guest_invalid_response');
   return {table_name:value.table_name.slice(0,120),business_name:value.business_name.slice(0,180),available:value.available,menu:value.menu&&Array.isArray(value.menu.items)?value.menu:null};
  },
  resume,
  orderCatalog(slug,options={}){return capability('pronto_restaurant_guest_catalog',slug,{},options);},
  rewardRequests(slug,action='list',data={},options={}){
   if(!['list','request','cancel'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))
    throw Error('loyalty_request_invalid');
   if(action!=='list'&&(!uuid.test(data.request_key||'')||
      action==='request'&&!uuid.test(data.reward_id||'')))throw Error('loyalty_request_invalid');
   const payload=action==='list'?{}:action==='cancel'?{request_key:data.request_key}:
    {request_key:data.request_key,reward_id:data.reward_id};
   return capability('pronto_restaurant_guest_reward_request',slug,
    {p_action:action,p_data:payload},options);
  },
  birthday(slug,action='snapshot',data={},options={}){
   if(!['snapshot','consent'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('loyalty_birthday_invalid');
   if(action==='consent'&&(typeof data.enabled!=='boolean'||
     (data.enabled&&(!Number.isInteger(data.month)||!Number.isInteger(data.day)||
      data.month<1||data.month>12||data.day<1||data.day>31))))
    throw Error('loyalty_birthday_invalid');
   return capability('pronto_restaurant_guest_birthday',slug,
    {p_action:action,p_data:data},options);
  },
  loyalty(slug,action='snapshot',data={},options={}){
   if(!['snapshot','consent'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('loyalty_invalid');
   return capability('pronto_restaurant_guest_loyalty',slug,{p_action:action,p_data:data},options);
  },
  orderIdentify(slug,identity,options={}){return capability('pronto_restaurant_guest_identify',slug,{p_name:identity.name,p_phone:identity.phone_normalized,p_notice_version:identity.notice_version,p_accepted:identity.privacy_accepted===true},options);},
  orderSubmit(slug,key,payload,options={}){return capability('pronto_restaurant_guest_submit',slug,{p_key:key,p_menu_revision:payload.menu_revision,p_expected_total_cents:payload.expected_total_cents,p_items:payload.items},options);},
  orders(slug,key=null,options={}){return capability('pronto_restaurant_guest_orders',slug,{p_key:key},options);},
  async service(slug,action='snapshot',data={},options={}){
   if(!['snapshot','request','lookup'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('restaurant_service_invalid');
   let payload={};
   if(action==='request'||action==='lookup'){
    if(typeof data.key!=='string'||!uuid.test(data.key))throw Error('restaurant_service_invalid');
    payload.key=data.key.toLowerCase();
   }
   if(action==='request'){
    if(!RESTAURANT_SERVICE_KINDS.includes(data.kind)||(data.confirmed!==undefined&&typeof data.confirmed!=='boolean')||
     data.kind==='bill'&&data.confirmed!==true)throw Error('restaurant_service_invalid');
    payload.kind=data.kind;payload.confirmed=data.confirmed===true;
   }
   return normalizeGuestServiceResponse(action,await capability('pronto_restaurant_guest_service',slug,
    {p_action:action,p_data:payload},options),{key:payload.key??null,kind:payload.kind??null});
  },
  orderEta(slug,{menu_revision=null,items=[]}={},options={}){
   if(!Array.isArray(items)||items.length>20||items.length&&(!Number.isSafeInteger(menu_revision)||menu_revision<1))throw Error('restaurant_eta_request');
   const lines=items.map(item=>{
    if(!uuid.test(item?.product_id||'')||!/^\d{1,2}(?:\.\d{1,3})?$/.test(String(item.quantity))||Number(item.quantity)<=0||Number(item.quantity)>20)throw Error('restaurant_eta_request');
    return {product_id:item.product_id,quantity:String(item.quantity)};
   });
   return capability('pronto_restaurant_guest_eta',slug,{p_menu_revision:lines.length?menu_revision:null,p_items:lines},options);
  },
  async request(slug,{newSession=false,signal}={}){
   let saved=newSession?null:readSaved(slug);
   if(!saved){saved={version:1,secret:createGuestSecret(cryptoObject)};save(slug,saved);}
   if(saved.claimSecret)return resume(slug,{signal});
   const session=await callGuest(slug,saved.secret,'request',{signal});
   return rotate(slug,saved,session,signal);
  },
  async leave(slug,{signal}={}){
   const saved=readSaved(slug);if(!saved)return null;
   // Resolve a possibly completed credential exchange before choosing the credential.
   if(saved.claimSecret)await resume(slug,{signal});
   return callGuest(slug,readSaved(slug).secret,'leave',{signal});
  }
 };
}

const labels={pending:'A aguardar autorização',authorized:'Acesso autorizado',rejected:'Solicitação rejeitada',blocked:'Acesso bloqueado',expired:'Sessão expirada',revoked:'Acesso terminado',closed:'Sessão encerrada'};
const messages={
 pending:'Mostre esta referência ao balcão. O colaborador irá confirmar presencialmente o seu acesso a esta mesa.',
 authorized:'O balcão confirmou a sua presença. Pode preparar o seu pedido na ementa abaixo; cada envio aguarda confirmação do balcão.',
 rejected:'O balcão não autorizou esta solicitação. Fale com um colaborador antes de voltar a pedir acesso.',
 blocked:'Esta sessão foi bloqueada pelo balcão. Peça ajuda a um colaborador para continuar o atendimento.',
 expired:'O prazo desta sessão terminou. Para voltar a entrar, peça uma nova autorização presencial.',
 revoked:'Esta sessão deixou de ter acesso. Para voltar a entrar, peça uma nova autorização presencial.',
 closed:'Esta sessão já terminou. Uma nova visita necessita de nova confirmação no balcão.'
};
const closureLabels={paid:'Pagamento confirmado',cancelled:'Atendimento cancelado'};
const closureMessages={
 paid:'O balcão confirmou o pagamento da comanda desta visita. A sessão está encerrada. Pode pedir o recibo ao balcão. Uma nova visita necessita de nova autorização presencial.',
 cancelled:'O balcão cancelou o atendimento desta visita. A sessão está encerrada. Fale com um colaborador se precisar de esclarecimentos.'
};

export function mountRestaurantGuest({root,menuRoot,slug,client,onState=()=>{},windowObject=globalThis.window,documentObject=globalThis.document,pollInterval=3000}={}){
 if(!root||!menuRoot)throw Error('guest_missing_root');
 const controller=new AbortController(),signal=controller.signal;
 let table=null,session=null,loading=true,busy=false,refreshing=false,refreshDone=null,feedback='',timer=null,stopped=false,paused=false,failures=0,loadSequence=0,lastMenuSignature='',hasSaved=false;
 const make=(tag,text,cls)=>{const node=documentObject.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;};
 function button(text,action,primary=false){const node=make('button',text,primary?'primary':'');node.type='button';node.dataset.guestAction=action;node.disabled=busy;return node;}
 function render(){
  if(stopped)return;
  onState({table,session,loading,busy,healthy:!feedback});
  const nodes=[];
  if(table?.business_name)nodes.push(make('p',table.business_name,'guest-restaurant'));
  const heading=make('h1',table?.table_name||'Acesso à mesa');heading.id='guest-heading';nodes.push(heading);
  const content=make('div');content.setAttribute('role','status');content.setAttribute('aria-live','polite');
  if(loading){content.append(make('p','A consultar a mesa e a sessão…'));nodes.push(content);root.replaceChildren(...nodes);return;}
  if(!slug){content.append(make('p','Esta ligação de mesa é inválida. Leia novamente o QR ou peça ajuda ao empregado.'));nodes.push(content);root.replaceChildren(...nodes);return;}
  if(session){
   const closure=session.closure;
   const badge=make('span',closure?closureLabels[closure.kind]:labels[session.status],'guest-state');badge.dataset.state=session.status;if(closure)badge.dataset.closure=closure.kind;content.append(badge);
   content.append(make('p',closure?closureMessages[closure.kind]:messages[session.status],'guest-status-text'));
   if(closure){
    const closed=make('p',null,'guest-note');closed.dataset.guestClosedAt='';
    const time=make('time',new Intl.DateTimeFormat('pt-MZ',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Maputo'}).format(new Date(closure.closed_at)));time.dateTime=closure.closed_at;
    closed.append(documentObject.createTextNode('Visita encerrada em '),time);content.append(closed);
   }
   if(session.status==='pending'||session.status==='authorized'){
    const reference=make('div',null,'guest-reference');reference.append(make('span','Referência desta sessão'),make('strong',session.reference));content.append(reference);
   }
   if(session.status==='pending')content.append(make('p','A autorização ainda não está activa. Mantenha esta página aberta; o estado será actualizado automaticamente.','guest-note'));
   if(session.status==='authorized'&&!session.digital_enabled)content.append(make('p','O acesso digital está temporariamente indisponível. Continue o atendimento com o balcão.','guest-note'));
  }else if(table){content.append(make('p','Consulte a ementa. Para identificar esta sessão no balcão, peça acesso e mostre a referência no seu telemóvel.'));
  }else{content.append(make('p','Esta mesa não está disponível através desta ligação. Peça ajuda ao empregado.'));}
  nodes.push(content);
  if(feedback){const message=make('p',feedback,'guest-feedback');message.setAttribute('role','alert');nodes.push(message);}
  const actions=make('div',null,'guest-actions');
  if(table?.available&&(!session||terminal.has(session.status)&&session.status!=='blocked'))actions.append(button(busy?'A enviar…':session?'Pedir novo acesso':hasSaved?'Repetir solicitação':'Pedir acesso','request',true));
  if(session&&!terminal.has(session.status))actions.append(button(busy?'A actualizar…':'Actualizar estado','refresh'),button(session.status==='pending'?'Cancelar solicitação':'Terminar esta sessão','leave'));
  if(!actions.children.length&&feedback)actions.append(button('Tentar novamente','reload'));
  if(actions.children.length)nodes.push(actions);
  if(table&&!table.available&&!session)nodes.push(make('p','O acesso digital está indisponível. Faça o seu pedido junto do empregado.','guest-note'));
  nodes.push(make('p','Cada telemóvel precisa da sua própria confirmação. Ler ou partilhar o QR não autoriza acesso à conta.','guest-note'));
  root.replaceChildren(...nodes);
 }
 function renderMenu(){
  const signature=JSON.stringify(table?.menu||null);if(signature===lastMenuSignature)return;lastMenuSignature=signature;
  if(table?.menu)renderPublicMenu(menuRoot,table.menu);
  else menuRoot.replaceChildren(make('p','A ementa desta mesa não está disponível neste momento. Consulte o empregado.','guest-note'));
 }
 function schedule(){
  clearTimeout(timer);timer=null;
  if(stopped||paused||busy||!hasSaved||terminal.has(session?.status)||documentObject.hidden)return;
  timer=setTimeout(()=>void refresh(),Math.min(30000,pollInterval*Math.pow(2,Math.min(failures,4))));
 }
 async function refresh(){
  if(stopped||paused||loading||busy||refreshing||!hasSaved)return;
  if(windowObject?.navigator?.onLine===false){feedback='Está sem internet. A confirmação será actualizada quando a ligação regressar.';failures++;render();schedule();return;}
  refreshing=true;const before=JSON.stringify([session,feedback]);let resolveRefresh;
  refreshDone=new Promise(resolve=>{resolveRefresh=resolve;});
  try{const value=await client.resume(slug,{signal});if(stopped)return;session=value;feedback='';failures=0;}
  catch(error){if(stopped||error?.name==='AbortError')return;feedback=guestErrorMessage(error);failures++;}
  finally{refreshing=false;resolveRefresh();refreshDone=null;if(!stopped){if(before!==JSON.stringify([session,feedback]))render();schedule();}}
 }
 async function load(){
  if(stopped)return;clearTimeout(timer);timer=null;const sequence=++loadSequence;loading=true;feedback='';render();
  try{
   const value=await client.table(slug,{signal});if(stopped||sequence!==loadSequence)return;table=value;
   hasSaved=client.hasSession(slug);
   if(hasSaved)session=await client.resume(slug,{signal});
   if(stopped||sequence!==loadSequence)return;
   if(table?.business_name)documentObject.title=table.table_name+' · '+table.business_name;
   failures=0;
  }catch(error){if(stopped||error?.name==='AbortError')return;feedback=guestErrorMessage(error);failures++;}
  finally{if(!stopped&&sequence===loadSequence){loading=false;render();renderMenu();schedule();}}
 }
 async function act(action){
  if(stopped||busy||loading)return;
  // A decision must not race the pending status/credential exchange.
  if(refreshDone)await refreshDone;
  if(stopped||busy||loading)return;
  if(action==='reload'){await load();return;}
  if(action==='refresh'){await refresh();return;}
  if(action==='request'&&(!table?.available||session?.status==='blocked'))return;
  if(action==='leave'&&(!session||terminal.has(session.status)))return;
  const newSession=action==='request'&&terminal.has(session?.status);
  // Once renewal starts, retries and polling belong to the staged new credential.
  // Retaining the old terminal display would create another credential after a lost response.
  if(newSession)session=null;
  busy=true;clearTimeout(timer);feedback='';render();
  try{
   const value=action==='request'?await client.request(slug,{newSession,signal}):await client.leave(slug,{signal});
   if(stopped)return;session=value;hasSaved=client.hasSession(slug);failures=0;
  }catch(error){if(stopped||error?.name==='AbortError')return;feedback=guestErrorMessage(error);failures++;try{hasSaved=client.hasSession(slug);}catch{}}
  finally{busy=false;if(!stopped){render();schedule();}}
 }
 root.addEventListener('click',event=>{const target=event.target.closest('button[data-guest-action]');if(target&&root.contains(target))void act(target.dataset.guestAction);},{signal});
 const visible=()=>{if(documentObject.hidden){clearTimeout(timer);timer=null;}else if(hasSaved)void refresh();};
 documentObject.addEventListener('visibilitychange',visible,{signal});
 windowObject?.addEventListener('online',()=>{if(hasSaved)void refresh();},{signal});
 // A bfcache restore keeps this document: pause rather than destroy its controller.
 windowObject?.addEventListener('pagehide',()=>{paused=true;clearTimeout(timer);timer=null;},{signal});
 windowObject?.addEventListener('pageshow',()=>{paused=false;if(hasSaved)void refresh();},{signal});
 if(slug)void load();else{loading=false;render();menuRoot.replaceChildren();}
 return {refresh,stop(){stopped=true;clearTimeout(timer);controller.abort();},getState(){return {table,session,busy,feedback};}};
}

if(typeof document!=='undefined'&&document.querySelector('#guest-access')){
 const client=createRestaurantGuestClient({deviceLabel:guestDeviceLabel(navigator.userAgent)});
 const slug=tableSlug(location.search),menuRoot=document.querySelector('#table-menu'),orderRoot=document.querySelector('#guest-order'),serviceRoot=document.querySelector('#guest-service'),loyaltyRoot=document.querySelector('#guest-loyalty');
 const order=orderRoot?mountRestaurantOrder({root:orderRoot,menuRoot,slug,client}):null;
 let guest;
 const service=serviceRoot?mountRestaurantGuestService({root:serviceRoot,slug,client,onChange:()=>void guest?.refresh()}):null;
 const loyalty=loyaltyRoot?mountRestaurantGuestLoyalty({root:loyaltyRoot,slug,client}):null;
 guest=mountRestaurantGuest({root:document.querySelector('#guest-access'),menuRoot,slug,client,onState:state=>{
  order?.updateSession(state);service?.updateSession(state);loyalty?.updateSession(state);
 }});
}
