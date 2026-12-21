// One browser profile per installation. The server scopes its identifier to each business.
export function installation(storage){
 try{
  const key='pronto.pos.installation.v1';
  let id=storage?.getItem(key);
  if(!id){
   id=crypto.randomUUID();
   storage?.setItem(key,id);
   id=storage?.getItem(key);
  }
  return /^[a-f0-9-]{36}$/.test(id||'')?'pronto-pos/'+id:'';
 }catch{return '';}
}

export const terminalErrors=Object.freeze({
 terminal_limit:'Limite de terminais atingido. O proprietário pode remover um dispositivo em Definições → Terminais ou pedir a alteração do plano.',
 terminal_revoked:'Este terminal foi removido. Peça ao proprietário que o reactive em Definições → Terminais.',
 terminal_id_required:'Não foi possível identificar o terminal. Actualize a aplicação e permita guardar dados neste navegador.',
 terminal_access_denied:'Sem permissão para usar este terminal. Confirme a licença e o acesso com o proprietário.'
});
export const terminalMessage=e=>Object.hasOwn(terminalErrors,e?.detail)?terminalErrors[e.detail]:'';

export function terminalPanel(){
 return '<section class="shop-box" data-terminals><div class="term-heading"><h3>Terminais de venda</h3>'+
 '<button type="button" data-terminal-action="list">Actualizar</button></div>'+
 '<p class="shop-help">Cada navegador ou instalação conta uma vez por empresa, mesmo com vários operadores. O registo é automático na abertura do caixa ou na primeira venda.</p>'+
 '<p role="status" data-terminal-note></p><div data-terminal-list></div>'+
 '<a class="term-contact" href="https://wa.me/258877893631?text=Quero%20alterar%20o%20plano%20do%20Pronto%20POS" rel="noopener noreferrer" target="_blank">Pedir alteração do plano</a></section>';
}

export function mountTerminals(root,{client,business,current,confirm}){
 const panel=root.querySelector('[data-terminals]');
 if(!panel||!client.terminalManage)return;
 const note=panel.querySelector('[data-terminal-note]'),list=panel.querySelector('[data-terminal-list]');
 const valid=()=>panel.isConnected&&current()&&!client.isScreenLocked?.();
 let busy=false;
 async function run(action,id){
  if(busy||!valid())return;
  busy=true;
  try{
   if(action!=='list'){
    const question=action==='remove'?'Remover este terminal? As próximas vendas serão bloqueadas até à reactivação.':'Reactivar este terminal e ocupar uma vaga?';
    if(!await confirm(question)||!valid())return;
   }
   note.textContent='A actualizar terminais…';
   const data=await client.terminalManage(business,action,id);
   if(!valid())return;
   const used=data.items.filter(r=>!r.removed).length;
   list.replaceChildren();
   note.textContent=data.limit?data.plan+' · '+used+' de '+data.limit+' em utilização'+(used>=data.limit?' · Limite atingido':''):
    'A sua licença actual não tem limite de terminais configurado.';
   if(!data.limit)return;
   for(const row of data.items){
    const line=document.createElement('div'),info=document.createElement('div'),title=document.createElement('strong'),time=document.createElement('small'),button=document.createElement('button');
    line.className='term-device';
    title.textContent=row.label+(row.current?' · Este dispositivo':'')+(row.removed?' · Removido':'');
    time.textContent='Última actividade · '+new Date(row.last_seen).toLocaleString('pt-PT',{timeZone:'Africa/Maputo',dateStyle:'short',timeStyle:'short'});
    button.type='button';button.textContent=row.removed?'Reactivar':'Remover';
    button.disabled=row.removed&&used>=data.limit;
    button.setAttribute('aria-label',button.textContent+' '+row.label);
    button.onclick=()=>run(row.removed?'restore':'remove',row.id);
    info.append(title,time);line.append(info,button);list.append(line);
   }
  }catch(e){
   if(valid())note.textContent=terminalMessage(e)||'Não foi possível confirmar a operação. Actualize a lista antes de repetir.';
  }finally{busy=false;}
 }
 panel.querySelector('[data-terminal-action]').onclick=()=>run('list');
 void run('list');
}
