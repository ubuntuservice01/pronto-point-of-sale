// Consistent, accessible non-blocking feedback for Pronto POS actions.
// This intentionally complements existing confirmation and sale receipt dialogs.
// Never insert server/user-supplied text as HTML.
let current=null;
let dismissTimer=null;
const symbol={loading:'⟳',success:'✓',error:'!',info:'i'};
export function clearProntoFeedback(){
 if(dismissTimer!==null){clearTimeout(dismissTimer);dismissTimer=null;}
 if(current){current.remove();current=null;}
}
// Remove temporary progress banners after an operation completes, but preserve results.
export function clearProntoLoadingFeedback(){
 if(current?.className==='pronto-feedback pronto-feedback-loading')clearProntoFeedback();
}
export function showProntoFeedback(message,{kind='info',duration}={}){
 if(typeof document==='undefined'||!document.body)return;
 clearProntoFeedback();
 const allowed=['loading','success','error','info'];
 const state=allowed.includes(kind)?kind:'info';
 const text=String(message||'').trim();
 if(!text)return;
 const wrap=document.createElement('div');
 wrap.className='pronto-feedback pronto-feedback-'+state;
 wrap.setAttribute('role',state==='error'?'alert':'status');
 wrap.setAttribute('aria-live',state==='error'?'assertive':'polite');
 wrap.setAttribute('aria-atomic','true');
 const emblem=document.createElement('span');
 emblem.className='pronto-feedback-icon';
 emblem.textContent=symbol[state];
 emblem.setAttribute('aria-hidden','true');
 const content=document.createElement('span');
 content.className='pronto-feedback-text';
 content.textContent=text;
 wrap.append(emblem,content);
 if(state!=='loading'){
  const close=document.createElement('button');
  close.type='button';
  close.className='pronto-feedback-dismiss';
  close.textContent='×';
  close.setAttribute('aria-label','Fechar notificação');
  close.addEventListener('click',()=>{if(current===wrap)clearProntoFeedback();});
  wrap.append(close);
 }
 document.body.append(wrap);
 current=wrap;
 if(state!=='loading'){
  const wait=Number.isFinite(duration)?Math.max(2000,Math.min(15000,duration)):state==='error'?7500:4500;
  dismissTimer=setTimeout(()=>{if(current===wrap)clearProntoFeedback();},wait);
 }
 return wrap;
}
// Explicitly detect ongoing progress; never treat a completed operation as loading
// merely because the submit handler still holds its busy lock.
export function prontoFeedbackKind(message,warning=false){
 if(warning)return 'error';
 const text=String(message||'').trim();
 if(!text)return 'loading';
 if(/^(A (guardar|enviar|actualizar|confirmar|preparar|importar|carregar|processar|sincronizar|consultar|recolher|registar|registrar|receber|verificar|buscar|reconciliar|executar|validar)|Aguarde|A efectuar)\b/i.test(text))return 'loading';
 if(/\b(guardad[oa]s?|criad[oa]s?|registad[oa]s?|confirmad[oa]s?|conclu[ií]d[oa]s?|recebid[oa]s?|actualizad[oa]s?|activad[oa]s?|encerrad[oa]s?|eliminad[oa]s?|efectuad[oa]s?|reconciliad[oa]s?|abert[oa]s?|expedid[oa]s?|preparad[oa]s?)\b/i.test(text))return 'success';
 return 'info';
}

/** Connection indication only. The existing checkout authorization and
 * encrypted draft rules remain unchanged. Never confuse a licence error
 * or a failed server request with a browser-confirmed offline event. */
export function mountProntoOfflineNotice({doc=document,win=window,nav=navigator}={}){
 const card=doc.createElement('aside');
 card.className='pronto-offline-notice';card.hidden=true;
 card.setAttribute('aria-label','Estado da ligação à Internet');
 const heading=doc.createElement('div');heading.className='pronto-offline-heading';
 const title=doc.createElement('strong');title.textContent='Está offline';title.setAttribute('role','status');
 const toggle=doc.createElement('button');toggle.type='button';toggle.className='pronto-offline-toggle';
 toggle.setAttribute('aria-controls','pronto-offline-detail');
 heading.append(title,toggle);
 const detail=doc.createElement('div');detail.id='pronto-offline-detail';
 const image=doc.createElement('img');image.className='pronto-offline-art';image.alt='Ilustração do Pronto POS sem ligação à Internet';image.hidden=true;
 const fallback=doc.createElement('div');fallback.className='pronto-offline-fallback';fallback.setAttribute('aria-hidden','true');
 // Trusted, local vector fallback; works even on the first offline load.
 fallback.innerHTML='<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke="#bf333d" stroke-width="6" stroke-linecap="round"><path d="M10 24a46 46 0 0 1 60 0M20 36a31 31 0 0 1 40 0M30 48a15 15 0 0 1 20 0"/><circle cx="40" cy="60" r="3" fill="#bf333d"/></g><circle cx="62" cy="57" r="14" fill="#bf333d" stroke="#fff" stroke-width="3"/><path d="m57 52 10 10m0-10L57 62" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';
 const message=doc.createElement('p');message.textContent='Sem ligação à Internet. As operações que exigem o servidor só podem ser concluídas depois de restabelecer a ligação.';
 detail.append(fallback,image,message);card.append(heading,detail);doc.body.append(card);
 const expand=value=>{detail.hidden=!value;card.dataset.collapsed=String(!value);toggle.textContent=value?'Minimizar':'Ver aviso';toggle.setAttribute('aria-expanded',String(value));};
 toggle.addEventListener('click',()=>expand(detail.hidden));
 image.addEventListener('load',()=>{image.hidden=false;fallback.hidden=true;});
 image.addEventListener('error',()=>{image.hidden=true;fallback.hidden=false;});
 const reduced=win.matchMedia?.('(prefers-reduced-motion: reduce)');
 // Preload supplied local GIF while connected, and cache successful responses.
 // The asset is optional: missing media must never prevent startup or SW install.
 if(!reduced?.matches)image.src='/pronto_pos_offline.gif';
 const offline=()=>{if(card.hidden){expand(true);card.hidden=false;}};
 const online=()=>{card.hidden=true;expand(true);};
 win.addEventListener('offline',offline);win.addEventListener('online',online);
 expand(true);if(nav.onLine===false)offline();
 return ()=>{win.removeEventListener('offline',offline);win.removeEventListener('online',online);card.remove();};
}
