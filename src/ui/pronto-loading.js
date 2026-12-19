let current=null;
export function startProntoLoading({title,mode='shop',target}={}){
 if(typeof document==='undefined'||!document.body)return {finish:async()=>{},cancel:()=>{},setTitle:()=>{}};
 if(current?.node.isConnected){
  if(title)current.api.setTitle(title);
  current.node.dataset.mode=mode;
  return current.api;
 }
 const node=document.createElement('div');
 node.className='pronto-load-overlay';node.dataset.mode=mode;
 node.innerHTML='<div class="pronto-load-panel">'+
  '<strong><img src="/icon.svg" width="40" height="40" alt="">Pronto POS</strong>'+
  '<div class="ui-loading" role="status" aria-live="polite" aria-atomic="true">'+
  '<span></span><progress aria-hidden="true"></progress><small></small></div></div>';
 const setTitle=value=>{node.querySelector('.ui-loading span').textContent=String(value);};
 const hint=node.querySelector('.ui-loading small');
 let delayed=false;
 const connection=()=>{
  hint.textContent=globalThis.navigator?.onLine===false?'Sem ligação à Internet. Verifique a rede.':
   delayed?'Está a demorar mais do que o habitual. Verifique a ligação à Internet.':'';
 };
 const timer=setTimeout(()=>{delayed=true;connection();},5000);
 globalThis.addEventListener?.('offline',connection);
 globalThis.addEventListener?.('online',connection);
 const cancel=()=>{
  clearTimeout(timer);
  globalThis.removeEventListener?.('offline',connection);
  globalThis.removeEventListener?.('online',connection);
  node.remove();if(current?.node===node)current=null;
 };
 const api={setTitle,cancel,finish:async()=>cancel()};
 setTitle(title||'A preparar a sua loja');connection();
 current={node,api};(target||document.body).append(node);
 return api;
}
export function updateProntoLoading(title){current?.api.setTitle(title);}
export function stopProntoLoading(){current?.api.cancel();}
