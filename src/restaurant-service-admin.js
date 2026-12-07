import {esc} from './supabase-shop-core.js';
import {restaurantServiceKindLabels,restaurantServiceNoticeCount,restaurantServiceActiveRequests} from './restaurant-service-notices.js';

const statuses={pending:'A aguardar atendimento',acknowledged:'Em atendimento',resolved:'Atendido',cancelled:'Cancelado'};
const date=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString('pt-PT',{timeZone:'Africa/Maputo',dateStyle:'short',timeStyle:'short'}):'—';};
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const errorText=error=>{
 const code=error?.detail||error?.message||'';
 if(/conflict|changed|revision/.test(code))return 'Outro colaborador alterou esta solicitação. Actualize a fila antes de decidir.';
 if(/denied|forbidden|unauthorized|locked/.test(code))return 'O acesso a estas solicitações está indisponível. Actualize a sessão e a filial.';
 if(/reason_required/.test(code))return 'Indique o motivo do cancelamento, entre 3 e 180 caracteres.';
 if(/closed/.test(code))return 'O atendimento desta mesa foi encerrado. Actualize a fila.';
 return 'Sem confirmação do servidor. Consulte o resultado antes de repetir a operação.';
};
const wait=p=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('restaurant_service_timeout')),15000);Promise.resolve(p).then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});});

export function renderRestaurantServiceQueue({queue=null,page=0,busy=false,refreshing=false,healthy=false,online=true,error='',soundEnabled=false,attempt=null,retry=false}={}){
 const inputDisabled=busy||!healthy||!online||!!attempt,disabled=inputDisabled,rows=restaurantServiceActiveRequests(queue);
 const buttons=row=>'<div class="restaurant-guest-actions">'+
  (row.status==='pending'?'<button type="button" data-service-action="acknowledge" data-service-request="'+esc(row.id)+'" data-service-revision="'+row.revision+'"'+(disabled?' disabled':'')+'>Assumir atendimento</button>':'')+
  (row.status==='acknowledged'?'<button type="button" data-service-action="resolve" data-service-request="'+esc(row.id)+'" data-service-revision="'+row.revision+'"'+(disabled?' disabled':'')+'>'+(row.kind==='bill'?'Conta apresentada':'Marcar como atendido')+'</button>':'')+'</div>'+
  '<details data-service-cancel="'+esc(row.id)+'"><summary>Cancelar solicitação</summary><form class="shop-form" data-service-form="cancel" data-service-request="'+esc(row.id)+'" data-service-revision="'+row.revision+'">'+
  '<label>Motivo do cancelamento<input name="reason" type="text" minlength="3" maxlength="180" required'+(inputDisabled?' disabled':'')+'></label><button type="submit"'+(disabled?' disabled':'')+'>Confirmar cancelamento</button></form></details>';
 return '<section class="shop-box restaurant-guest-admin" aria-label="Chamadas e pedidos de conta"><div class="restaurant-guest-heading"><div><h3 data-service-heading tabindex="-1">Chamadas e pedidos de conta'+
  (queue?' <span class="restaurant-guest-count">'+restaurantServiceNoticeCount(queue)+'</span>':'')+'</h3><p class="shop-help">Solicitações desta filial. Confirme o atendimento presencial com o cliente.</p></div>'+
  '<div class="restaurant-guest-actions"><button type="button" data-service-action="refresh"'+(busy||refreshing||!online?' disabled':'')+'>Actualizar</button>'+
  '<button type="button" data-service-action="sound" aria-pressed="'+soundEnabled+'">'+(soundEnabled?'Desactivar som':'Activar som')+'</button></div></div>'+
  '<p class="shop-help" data-service-connection role="status">'+esc(!online?'Sem ligação. As confirmações ficam bloqueadas até actualizar.':error||(!healthy?'A consultar solicitações da filial…':queue?'Última consulta: '+date(queue.generated_at):''))+'</p>'+
  (attempt?'<div class="restaurant-guest-notice" role="status"><p>Existe uma confirmação por verificar. Consultar a fila não repete a operação.</p><div class="restaurant-guest-actions">'+
   '<button type="button" data-service-action="recover"'+(busy||!online?' disabled':'')+'>Consultar resultado</button>'+
   (retry?'<button type="button" data-service-action="retry"'+(busy||!online?' disabled':'')+'>Repetir a mesma confirmação</button>':'')+'</div></div>':'')+
  (queue?'<p class="shop-help">'+queue.pending_count+' por assumir · '+queue.acknowledged_count+' em atendimento · Página '+(page+1)+'</p>':'')+
  '<div class="restaurant-guest-queue">'+rows.map(row=>'<article class="restaurant-guest-session" data-service-row="'+esc(row.id)+'" data-service-status="'+esc(row.status)+'" tabindex="-1">'+
   '<div class="restaurant-guest-session-heading"><h4>'+esc(row.table_name)+'</h4><span class="restaurant-guest-status">'+esc(statuses[row.status])+'</span></div>'+
   '<p><strong>'+esc(restaurantServiceKindLabels[row.kind]||'Solicitação')+'</strong></p><p class="shop-help">Referência '+esc(row.id.slice(0,8).toUpperCase())+' · '+esc(date(row.created_at))+'</p>'+
   (row.kind==='bill'?'<p class="shop-help">Registe quando apresentar a conta. A cobrança e o fecho continuam no balcão.</p>':'')+buttons(row)+'</article>').join('')+'</div>'+
  (queue&&!rows.length?'<p class="shop-help">Sem solicitações activas nesta página.</p>':'')+
  '<div class="restaurant-guest-actions">'+(page>0?'<button type="button" data-service-action="previous"'+(busy||!online?' disabled':'')+'>Página anterior</button>':'')+
  (queue?.has_more?'<button type="button" data-service-action="next"'+(busy||!online?' disabled':'')+'>Próxima página</button>':'')+'</div></section>';
}

// A dedicated service controller lets table attendants receive operational
// requests without granting them QR administration or customer contact data.
export function createRestaurantServiceAdmin({root,client,getContext,signal,onChange=()=>{},onMutation=()=>{},showMessage=()=>{},
 windowImpl=globalThis.window,documentImpl=globalThis.document,cryptoObject=globalThis.crypto,storage}){
 let scopeKey='',generation=0,head=null,queue=null,cursors=[null],page=0,pulling=false,working=false,healthy=false,error='',nextPoll=0,failures=0;
 let soundEnabled=false,audio=null,attempt=null,retry=false,focusId=null,loadedAttempt=false,renderedSlot=null,renderedHTML='';
 const announced=new Set();
 const eligible=c=>Boolean(c?.enabled&&!c.blocked&&c.businessId&&c.branchId&&['owner','manager','cashier','comanda'].includes(c.role)&&
  typeof client.restaurantServiceQueue==='function'&&typeof client.restaurantServiceDecide==='function'&&typeof client.restaurantServiceLookup==='function');
 const key=c=>eligible(c)?[c.userId||'',c.businessId,c.branchId,c.role].join(':'):'';
 const storageFor=()=>{try{return storage===undefined?windowImpl.sessionStorage:storage;}catch{return null;}};
 const storageKey=()=> 'pronto.restaurant.service.operation.v1:'+scopeKey;
 function saveAttempt(){try{const target=storageFor();if(attempt)target?.setItem(storageKey(),JSON.stringify(attempt));else target?.removeItem(storageKey());}catch{/* The in-memory key remains available for explicit recovery. */}}
 function reset(){generation++;scopeKey='';head=null;queue=null;cursors=[null];page=0;pulling=false;working=false;healthy=false;error='';nextPoll=0;failures=0;attempt=null;retry=false;focusId=null;loadedAttempt=false;renderedSlot=null;renderedHTML='';announced.clear();root.querySelector('[data-restaurant-service-admin]')?.replaceChildren();}
 function context(){
  const c=getContext(),k=key(c);if(k!==scopeKey){reset();scopeKey=k;onChange(null);}
  if(k&&!loadedAttempt){loadedAttempt=true;try{
   const saved=JSON.parse(storageFor()?.getItem(storageKey())||'null');
   if(saved&&uuid(saved.requestId)&&uuid(saved.key)&&Number.isSafeInteger(saved.revision)&&saved.revision>=1&&['acknowledge','resolve','cancel'].includes(saved.action)&&typeof saved.reason==='string'&&saved.reason.length<=180)attempt=saved;
  }catch{/* Corrupt local state is never submitted. */}}
  return c;
 }
 const current=(k,g)=>!signal.aborted&&key(getContext())===k&&scopeKey===k&&generation===g;
 const getQueue=()=>{const c=context();return eligible(c)?head:null;};
 function render(){
  const c=context(),slot=root.querySelector('[data-restaurant-service-admin]');if(!slot)return;
  if(!eligible(c)){slot.replaceChildren();return;}
  const active=documentImpl.activeElement,form=active?.closest?.('[data-service-form="cancel"]');
  const focus=form&&slot.contains(form)?{id:form.dataset.serviceRequest,revision:form.dataset.serviceRevision,start:active.selectionStart,end:active.selectionEnd}:null;
  const control=active&&slot.contains(active)&&!focus?{action:active.dataset.serviceAction,request:active.dataset.serviceRequest,
   row:active.closest('[data-service-row]')?.dataset.serviceRow,summary:active.tagName==='SUMMARY',heading:active.hasAttribute('data-service-heading')}:null;
  const drafts=Array.from(slot.querySelectorAll('[data-service-form="cancel"]')).map(form=>({id:form.dataset.serviceRequest,revision:form.dataset.serviceRevision,value:form.elements.reason.value,open:form.closest('details').open}));
  const html=renderRestaurantServiceQueue({queue,page,busy:working,refreshing:pulling,healthy,online:c.online,error,soundEnabled,attempt,retry});
  if(slot!==renderedSlot||renderedHTML!==html){
   slot.innerHTML=html;renderedSlot=slot;renderedHTML=html;
   for(const saved of drafts){const row=queue?.requests.find(row=>row.id===saved.id&&String(row.revision)===saved.revision),next=Array.from(slot.querySelectorAll('[data-service-form="cancel"]')).find(form=>form.dataset.serviceRequest===saved.id);
    if(row&&next){next.elements.reason.value=saved.value;next.closest('details').open=saved.open;if(focus?.id===saved.id&&!next.elements.reason.disabled){next.elements.reason.focus({preventScroll:true});try{next.elements.reason.setSelectionRange(focus.start,focus.end);}catch{}}}
   }
   if(control){const row=Array.from(slot.querySelectorAll('[data-service-row]')).find(row=>row.dataset.serviceRow===control.row);
    const target=control.heading?slot.querySelector('[data-service-heading]'):control.summary?row?.querySelector('summary'):
     Array.from(slot.querySelectorAll('button[data-service-action]')).find(button=>button.dataset.serviceAction===control.action&&button.dataset.serviceRequest===control.request)||row;
    if(target&&!target.disabled)target.focus({preventScroll:true});
   }
  }
  if(focusId){const row=focusId==='heading'?slot.querySelector('[data-service-heading]'):Array.from(slot.querySelectorAll('[data-service-row]')).find(row=>row.dataset.serviceRow===focusId);if(row){row.focus({preventScroll:false});focusId=null;}}
 }
 function beep(){
  if(!soundEnabled||audio?.state!=='running'||documentImpl.hidden||!eligible(getContext()))return;
  try{const oscillator=audio.createOscillator(),gain=audio.createGain(),start=audio.currentTime;oscillator.type='sine';oscillator.frequency.value=740;
   gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.08,start+.015);gain.gain.exponentialRampToValueAtTime(.001,start+.22);
   oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(start);oscillator.stop(start+.24);oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
  }catch{soundEnabled=false;}
 }
 async function refresh({interactive=false,force=false}={}){
  const c=context();if(signal.aborted||!eligible(c)||!c.online||pulling||working||(!force&&c.busy)||(!interactive&&documentImpl.hidden))return;
  const k=scopeKey,g=generation,cursor=cursors[page];pulling=true;
  try{
   const values=await wait(Promise.all([client.restaurantServiceQueue(c.businessId,c.branchId,{signal}),cursor?client.restaurantServiceQueue(c.businessId,c.branchId,{cursor,signal}):Promise.resolve(null)]));
   if(!current(k,g))return;
   const previousCount=head?.total_count||0;head=values[0];queue=cursor?values[1]:head;
   const unseen=head.total_count>previousCount||head.requests.some(row=>row.status==='pending'&&!announced.has(row.id));
   head.requests.forEach(row=>announced.add(row.id));queue.requests.forEach(row=>announced.add(row.id));
   if(announced.size>15000){const live=new Set([...head.requests,...queue.requests].map(row=>row.id));for(const id of announced)if(!live.has(id))announced.delete(id);}
   if(unseen)beep();healthy=true;error='';failures=0;nextPoll=Date.now()+3000;onChange(head);
  }catch(e){
   if(!current(k,g))return;
   healthy=false;failures++;nextPoll=Date.now()+Math.min(30000,3000*2**Math.min(failures,3));error='Sem confirmação actual do servidor. Actualize antes de atender as solicitações.';
   if(/denied|forbidden|unauthorized|locked/.test(e?.detail||e?.message||'')){head=null;queue=null;onChange(null);}
   if(interactive)showMessage(error,true);
  }finally{if(current(k,g)){pulling=false;render();}}
 }
 async function toggleSound(){
  if(soundEnabled){soundEnabled=false;render();return;}
  try{const Audio=windowImpl.AudioContext||windowImpl.webkitAudioContext;if(!Audio)throw Error('unavailable');
   if(!audio||audio.state==='closed')audio=new Audio();await audio.resume();if(signal.aborted)return;
   if(audio.state!=='running')throw Error('blocked');soundEnabled=true;beep();render();
  }catch{soundEnabled=false;showMessage('O navegador não permitiu activar o som. As solicitações continuam visíveis.',true);render();}
 }
 async function finishMutation(k,g,matched){
  if(!current(k,g))return;
  if(matched){attempt=null;retry=false;saveAttempt();showMessage('Atendimento registado. A actualizar o estado actual da fila.');}
  else{retry=true;showMessage('Ainda não foi encontrada uma confirmação para esta operação. Pode consultar novamente ou repetir a mesma confirmação.',true);}
  working=false;await refresh({interactive:true,force:true});
  if(matched&&current(k,g))await onMutation();
 }
 async function mutate(saved){
  const c=context();if(!eligible(c)||!c.online||working||pulling||c.busy||signal.aborted)return;
  const k=scopeKey,g=generation;working=true;attempt=saved;retry=false;saveAttempt();render();
  try{await wait(client.restaurantServiceDecide(c.businessId,c.branchId,{...saved,signal}));if(current(k,g))await finishMutation(k,g,true);}
  catch(e){
   if(!current(k,g))return;
   error=errorText(e);showMessage(error,true);
   if(/denied|forbidden|unauthorized|locked/.test(e?.detail||e?.message||'')){head=null;queue=null;healthy=false;onChange(null);}
   if(/conflict|changed|revision|reason_required|service_invalid|closed/.test(e?.detail||e?.message||'')){attempt=null;retry=false;saveAttempt();working=false;await refresh({interactive:true,force:true});}
  }finally{if(current(k,g)){working=false;render();}}
 }
 async function recover(){
  const c=context();if(!attempt||!eligible(c)||!c.online||working||pulling||c.busy)return;
  const k=scopeKey,g=generation,saved=attempt;working=true;render();
  try{const value=await wait(client.restaurantServiceLookup(c.businessId,c.branchId,saved.requestId,saved.key,{signal}));if(current(k,g))await finishMutation(k,g,value.matched===true);}
  catch(e){if(current(k,g)){error=errorText(e);showMessage(error,true);if(/denied|forbidden|unauthorized|locked/.test(e?.detail||e?.message||'')){head=null;queue=null;healthy=false;onChange(null);}}}
  finally{if(current(k,g)){working=false;render();}}
 }
 function startDecision(id,revision,action,reason=''){
  const c=context();if(!eligible(c)||!c.online||!healthy||working||attempt||c.busy)return;
  const row=queue?.requests.find(row=>row.id===id);
  if(!row||row.revision!==revision||!['pending','acknowledged'].includes(row.status)||(action==='acknowledge'&&row.status!=='pending')||(action==='resolve'&&row.status!=='acknowledged')){
   showMessage('O estado desta solicitação mudou. Actualize a fila.',true);void refresh({interactive:true,force:true});return;
  }
  if(action==='cancel'&&(reason.trim().length<3||reason.trim().length>180)){showMessage('Indique o motivo do cancelamento, entre 3 e 180 caracteres.',true);return;}
  if(pulling){generation++;pulling=false;}
  void mutate({requestId:id,revision,action,key:cryptoObject.randomUUID(),reason:reason.trim()});
 }
 root.addEventListener('click',event=>{
  const button=event.target.closest?.('button[data-service-action]');if(!button||!root.contains(button))return;
  event.preventDefault();event.stopImmediatePropagation();const action=button.dataset.serviceAction,c=context();
  if(action==='sound'){if(eligible(c))void toggleSound();return;}
  if(!eligible(c)||!c.online||working)return;
  if(action==='refresh'){void refresh({interactive:true,force:true});return;}
  if(action==='recover'){void recover();return;}
  if(action==='retry'){if(attempt&&retry)void mutate(attempt);return;}
  if(action==='previous'||action==='next'){
   if(action==='previous'&&page>0)page--;else if(action==='next'&&queue?.has_more&&queue.next_cursor){cursors=cursors.slice(0,page+1);cursors.push(queue.next_cursor);page++;}else return;
   generation++;pulling=false;healthy=false;queue=null;render();void refresh({interactive:true,force:true});return;
  }
  if(['acknowledge','resolve'].includes(action))startDecision(button.dataset.serviceRequest,Number(button.dataset.serviceRevision),action);
 },{capture:true,signal});
 root.addEventListener('submit',event=>{
  const form=event.target;if(!form.matches?.('[data-service-form="cancel"]'))return;
  event.preventDefault();event.stopImmediatePropagation();startDecision(form.dataset.serviceRequest,Number(form.dataset.serviceRevision),'cancel',form.elements.reason.value);
 },{capture:true,signal});
 const timer=setInterval(()=>{context();if(Date.now()>=nextPoll)void refresh();render();},1000);
 documentImpl.addEventListener('visibilitychange',()=>{if(!documentImpl.hidden)void refresh({force:true});},{signal});
 windowImpl.addEventListener('online',()=>void refresh({force:true}),{signal});
 windowImpl.addEventListener('offline',()=>{healthy=false;render();},{signal});
 signal.addEventListener('abort',()=>{clearInterval(timer);reset();soundEnabled=false;void audio?.close().catch(()=>{});},{once:true});
 function openRequest(id){const c=context();if(!eligible(c))return;focusId=uuid(id)?id:'heading';if(working){render();return;}page=0;cursors=[null];generation++;pulling=false;render();void refresh({interactive:true,force:true});}
 return {refresh,render,reset,getQueue,openRequest};
}
