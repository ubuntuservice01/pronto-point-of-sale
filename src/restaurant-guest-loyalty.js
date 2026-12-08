const allowedKinds=new Set(['grant','refund_reversal']);
const requestStatuses=new Set(['pending','reserved','fulfilled','rejected','cancelled','consumed','released','reversed']);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validDate=v=>typeof v==='string'&&!Number.isNaN(Date.parse(v));
export function normalizeGuestLoyalty(value){
 if(!value||typeof value!=='object'||typeof value.enabled!=='boolean'||typeof value.verified!=='boolean')throw Error('loyalty_response');
 if(!value.enabled||!value.verified)return {enabled:value.enabled,verified:false};
 if(!Number.isSafeInteger(value.points)||value.points<0||!Number.isSafeInteger(value.points_debt)||value.points_debt<0||
  !Number.isSafeInteger(value.reserved)||value.reserved<0||typeof value.marketing_consent!=='boolean'||!validDate(value.generated_at)||
  !Array.isArray(value.history)||value.history.length>20||!Array.isArray(value.rewards)||value.rewards.length>100)throw Error('loyalty_response');
 const history=value.history.map(x=>{
  if(!allowedKinds.has(x?.kind)||!Number.isSafeInteger(x.points)||x.points===0||
   !validDate(x.at))throw Error('loyalty_response');
  return {kind:x.kind,points:x.points,at:x.at};
 });
 const rewards=value.rewards.map(x=>{
  if(!uuid.test(x?.id||'')||typeof x.name!=='string'||x.name.length>120||
   typeof x.description!=='string'||x.description.length>1000||
   !Number.isSafeInteger(x.points_cost)||x.points_cost<1||
   !['fixed_discount','percent_discount','free_product','benefit'].includes(x.kind))throw Error('loyalty_response');
  return {id:x.id,name:x.name,description:x.description,pointsCost:x.points_cost,kind:x.kind};
 });
 return {enabled:true,verified:true,points:value.points,pointsDebt:value.points_debt,
  reserved:value.reserved,marketingConsent:value.marketing_consent,history,rewards,generatedAt:value.generated_at};
}
export function normalizeLoyaltyRequests(result){
 if(!result||!Array.isArray(result.requests)||result.requests.length>12)throw Error('loyalty_requests_invalid');
 const keys=new Set();
 return result.requests.map(r=>{
  if(!uuid.test(r?.key||'')||!uuid.test(r?.reward_id||'')||keys.has(r.key)||
   !requestStatuses.has(r.status)||typeof r.reward_name!=='string'||r.reward_name.length>120||
   !Number.isSafeInteger(r.points_cost)||r.points_cost<=0||!validDate(r.created_at))
    throw Error('loyalty_requests_invalid');
  keys.add(r.key);
  return {key:r.key,rewardId:r.reward_id,name:r.reward_name,pointsCost:r.points_cost,
   status:r.status,createdAt:r.created_at};
 });
}
export function mountRestaurantGuestLoyalty({root,slug,client,windowObject=window,documentObject=document}={}){
 let sessionId='',stopped=false,seq=0,loading=false,snapshot=null,error='',authorized=false,allowConsent=false,requests=null,birthdayStatus=null;
 const requestKeys=new Map();
 const controller=new AbortController(),signal=controller.signal;
 const make=(tag,value)=>{const el=documentObject.createElement(tag);if(value!=null)el.textContent=String(value);return el;};
 const online=()=>windowObject.navigator?.onLine!==false&&!documentObject.hidden;
 const invalidate=()=>{seq++;snapshot=null;requests=null;birthdayStatus=null;requestKeys.clear();error='';};
 const render=()=>{
  root.replaceChildren();root.hidden=!authorized;
  if(!authorized)return;
  const heading=make('h2','Pronto Rewards · Os meus pontos');root.append(heading);
  const text=make('p',loading?'A consultar pontos…':error||!snapshot?'Escolha actualizar para consultar os seus pontos.':
   !snapshot.enabled?'Programa de fidelização indisponível nesta visita.':
   !snapshot.verified?'Peça ao balcão para confirmar presencialmente a sua identidade.':
   'Saldo: '+snapshot.points+' ponto(s) disponível(is).');
  text.setAttribute('role','status');root.append(text);
  if(snapshot?.verified){
   if(snapshot.reserved>0)root.append(make('p',snapshot.reserved+' ponto(s) reservado(s) para uma recompensa desta visita; só serão consumidos após pagamento confirmado.'));
   if(snapshot.pointsDebt>0)root.append(make('p','Existem '+snapshot.pointsDebt+' pontos de compensação pendentes. Não é possível resgatar benefícios até regularização.'));
   if(allowConsent){const marketing=make('label');const check=make('input');check.type='checkbox';check.checked=snapshot.marketingConsent;check.dataset.loyaltyConsent='';marketing.append(check,documentObject.createTextNode(' Aceito receber comunicações promocionais deste restaurante (opcional).'));root.append(marketing);
   root.append(make('p','Pode retirar o consentimento a qualquer momento. A fidelização continua a funcionar sem marketing.'));}
   if(allowConsent&&birthdayStatus){
    const section=make('div');section.append(make('h3','Campanha de aniversário'));
    section.append(make('p','O dia e mês são opcionais; não recolhemos o ano de nascimento. Só utilizamos esta informação mediante consentimento separado.'));
    if(birthdayStatus.enabled){
     const revoke=make('button','Retirar consentimento de aniversário');
     revoke.type='button';revoke.dataset.loyaltyBirthdayRevoke='';revoke.disabled=loading||!online();
     section.append(revoke);
    }else{
     const month=make('input');month.type='number';month.min='1';month.max='12';
     month.placeholder='Mês';month.dataset.loyaltyBirthdayMonth='';month.setAttribute('aria-label','Mês do aniversário');
     const day=make('input');day.type='number';day.min='1';day.max='31';
     day.placeholder='Dia';day.dataset.loyaltyBirthdayDay='';day.setAttribute('aria-label','Dia do aniversário');
     const save=make('button','Aceito guardar dia e mês para ofertas de aniversário');
     save.type='button';save.dataset.loyaltyBirthdaySave='';save.disabled=loading||!online();
     section.append(month,day,save);
    }
    root.append(section);
   }
   if(snapshot.rewards.length){const heading=make('h3','Benefícios disponíveis no catálogo');root.append(heading);
    const ul=make('ul');for(const r of snapshot.rewards){
     const li=make('li',r.name+' · '+r.pointsCost+' pontos');
     if(r.kind==='benefit'&&allowConsent){
      const active=Array.isArray(requests)?requests.find(q=>q.rewardId===r.id&&q.status==='pending'):null;
      const held=Array.isArray(requests)?requests.find(q=>q.rewardId===r.id&&['reserved','fulfilled','consumed'].includes(q.status)):null;
      const btn=make('button',active?'Pedido enviado ao balcão':held?'Benefício confirmado':'Pedir benefício ao balcão');
      btn.type='button';btn.dataset.loyaltyReward=r.id;
      btn.disabled=loading||!online()||Boolean(active||held)||snapshot.points<r.pointsCost||snapshot.pointsDebt>0;
      li.append(btn);
     }ul.append(li);}root.append(ul);
    root.append(make('p','O balcão precisa de confirmar cada pedido. Os pontos só são debitados depois do pagamento confirmado.'));}
   if(Array.isArray(requests)&&requests.length){
    const h=make('h3','Pedidos de recompensa');root.append(h);const list=make('ul');
    const labels={pending:'Pendente de autorização',reserved:'A aguardar a entrega do benefício',fulfilled:'Benefício entregue',rejected:'Recusado',cancelled:'Cancelado',consumed:'Pontos utilizados',released:'Reserva libertada',reversed:'Revertido'};
    for(const req of requests){const item=make('li',req.name+' · '+(labels[req.status]||req.status));
     if(req.status==='pending'&&allowConsent){const btn=make('button','Cancelar pedido');btn.type='button';btn.dataset.loyaltyCancel=req.key;btn.disabled=loading||!online();item.append(btn);}
     list.append(item);}root.append(list);
   }
   const entries=make('ul');for(const h of snapshot.history){entries.append(make('li',(h.points>0?'+':'')+h.points+' pontos · '+new Date(h.at).toLocaleDateString('pt-MZ',{timeZone:'Africa/Maputo'})));}root.append(make('h3','Histórico recente'),entries);
  }
  const button=make('button',loading?'A consultar…':'Actualizar pontos');button.type='button';button.disabled=loading||!online();button.dataset.loyaltyRefresh='';root.append(button);
 };
 const current=token=>!stopped&&authorized&&sessionId&&seq===token;
 const refresh=async()=>{
  if(!authorized||loading||!online())return;
  loading=true;error='';const token=++seq;render();
  try{
   const result=normalizeGuestLoyalty(await client.loyalty(slug,'snapshot',{}, {signal}));
   const queued=result.verified&&allowConsent?normalizeLoyaltyRequests(await client.rewardRequests(slug,'list',{}, {signal})):[];
   const bday=result.verified&&allowConsent&&typeof client.birthday==='function'?
    await client.birthday(slug,'snapshot',{}, {signal}):null;
   if(current(token)){snapshot=result;requests=queued;birthdayStatus=bday&&typeof bday.enabled==='boolean'?bday:null;error='';}
  }
  catch{if(current(token)){snapshot=null;error='Não foi possível confirmar o saldo. Actualize com ligação à internet.';}}
  finally{if(current(token)){loading=false;render();}}
 };
 root.addEventListener('click',event=>{
  if(event.target.closest?.('[data-loyalty-refresh]')){void refresh();return;}
  const birthdaySave=event.target.closest?.('[data-loyalty-birthday-save]');
  const birthdayRevoke=event.target.closest?.('[data-loyalty-birthday-revoke]');
  if(birthdaySave||birthdayRevoke){
   if(!authorized||!allowConsent||loading||!online()||!snapshot?.verified)return;
   const month=Number(root.querySelector('[data-loyalty-birthday-month]')?.value);
   const day=Number(root.querySelector('[data-loyalty-birthday-day]')?.value);
   if(birthdaySave&&(month<1||month>12||day<1||day>31||
      new Date(Date.UTC(2000,month-1,day)).getUTCMonth()!==month-1||
      new Date(Date.UTC(2000,month-1,day)).getUTCDate()!==day)){
    error='Indique um dia e mês válidos.';render();return;
   }
   loading=true;const token=++seq;render();
   void(async()=>{
    try{
     const result=await client.birthday(slug,'consent',birthdayRevoke?{enabled:false}:{enabled:true,month,day},{signal});
     if(current(token)){birthdayStatus=result;error='';}
    }catch{if(current(token))error='Não foi possível guardar a preferência de aniversário.';}
    finally{if(current(token)){loading=false;render();}}
   })();
   return;
  }

  const rewardId=event.target.closest?.('[data-loyalty-reward]')?.dataset.loyaltyReward;
  const cancelKey=event.target.closest?.('[data-loyalty-cancel]')?.dataset.loyaltyCancel;
  if(!authorized||!allowConsent||loading||!online()||!snapshot?.verified)return;
  let action,data;
  if(rewardId&&uuid.test(rewardId)){
   const reward=snapshot.rewards.find(x=>x.id===rewardId&&x.kind==='benefit');
   if(!reward||snapshot.points<reward.pointsCost||snapshot.pointsDebt>0||
     requests?.some(q=>q.rewardId===rewardId&&['pending','reserved','fulfilled','consumed'].includes(q.status)))return;
   if(!requestKeys.has(rewardId))requestKeys.set(rewardId,windowObject.crypto.randomUUID());
   action='request';data={request_key:requestKeys.get(rewardId),reward_id:rewardId};
  }else if(cancelKey&&uuid.test(cancelKey)){action='cancel';data={request_key:cancelKey};}
  else return;
  loading=true;const token=++seq;render();
  void (async()=>{
   try{
    const response=normalizeLoyaltyRequests(await client.rewardRequests(slug,action,data,{signal}));
    if(current(token)){requests=response;error='';if(rewardId)requestKeys.delete(rewardId);}
   }catch{if(current(token)){error='Não foi possível confirmar o pedido. Actualize o estado antes de repetir.';}}
   finally{if(current(token)){loading=false;render();}}
  })();
 },{signal});
 root.addEventListener('change',async event=>{
  if(!event.target.matches?.('[data-loyalty-consent]')||!authorized||loading||!online())return;
  const enabled=event.target.checked;loading=true;const token=++seq;render();
  try{
   const result=normalizeGuestLoyalty(await client.loyalty(slug,'consent',{marketing:enabled},{signal}));
   if(current(token)){snapshot=result;error='';}
  }catch{if(current(token)){snapshot=null;error='Não foi possível confirmar a preferência. Actualize antes de tentar novamente.';}}
  finally{if(current(token)){loading=false;render();}}
 },{signal});
 const leave=()=>{invalidate();authorized=false;loading=false;render();};
 windowObject.addEventListener('offline',()=>{error='Sem ligação. O saldo não será actualizado.';render();},{signal});
 windowObject.addEventListener('online',()=>{if(authorized)void refresh();},{signal});
 documentObject.addEventListener('visibilitychange',()=>{if(documentObject.hidden){invalidate();loading=false;render();}else if(authorized)void refresh();},{signal});
 return {updateSession(state){
  const s=state?.session,ready=!!((s?.status==='authorized'||(s?.status==='closed'&&s?.closure?.kind==='paid'))&&s.credential_rotated===true&&uuid.test(s.id||''));
  if(!ready){leave();sessionId='';allowConsent=false;return;}
  allowConsent=s.status==='authorized';
  if(sessionId!==s.id||!authorized){invalidate();sessionId=s.id;authorized=true;loading=false;render();void refresh();}
  else render();
 },stop(){stopped=true;leave();controller.abort();root.replaceChildren();}};
}
