// A simulator is opened on demand, outside the live shop root and its
// delegated sale, keyboard and stock handlers. Only the progress RPC crosses
// this boundary. There is no customer, catalogue or cart in the launch data.
const contexts=new WeakMap();
const installed=new WeakSet();

export function clearTraining(doc){
 contexts.delete(doc);closeTraining(doc);
}
export function closeTraining(doc){
 doc?.querySelector?.('dialog[data-training][open]')?.close?.();
}
export function bindTraining(root,client,current,signal,student){
 const doc=root.ownerDocument;
 if(!doc)return;
 const context={root,client,current,student};
 contexts.set(doc,context);
 signal.addEventListener('abort',()=>{
  if(contexts.get(doc)===context){contexts.delete(doc);closeTraining(doc);}
 },{once:true});
}
export function setupTraining(doc){
 if(installed.has(doc))return;
 installed.add(doc);
 doc.addEventListener('click',event=>{
  const control=event.target.closest?.('[data-open-training]');
  if(!control)return;
  event.preventDefault();
  openTraining(doc);
 });
}
export async function openTraining(doc){
 if(doc.querySelector('dialog[data-training][open],.pronto-pin-backdrop'))return;
 const context=contexts.get(doc);
 const active=()=>context?.root.isConnected&&!context.client.isScreenLocked?.()?context.current():null;
 const membership=active();
 const grant=membership?{...membership,student:context.student}:null;
 const dialog=doc.createElement('dialog');
 dialog.setAttribute('data-training','');
 dialog.setAttribute('aria-label','Treinamento do Pronto POS');
 dialog.className='training';
 const current=()=>{
  if(!dialog.open)return false;
  const now=active();
  if(contexts.get(doc)!==context||now?.id!==grant?.id||now?.role!==grant?.role||now?.businessType!==grant?.businessType||
   doc.querySelector('.pronto-pin-backdrop')){
   dialog.close();return false;
  }
  return true;
 };
 const controller=new AbortController();
 dialog.addEventListener('close',()=>{controller.abort();dialog.remove();},{once:true});
 doc.querySelector('#support-centre[open]')?.close();
 doc.body.append(dialog);
 dialog.innerHTML='<div class="tr-loading"><p role="status">A abrir o treinamento…</p><button type="button">Fechar</button></div>';
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.showModal();
 try{
  const {mountTraining}=await import('./training.js');
  if(!current())return;
  const progress=grant?async request=>{
   if(!current())throw Error('training_closed');
   if(doc.defaultView?.navigator.onLine===false)throw Error('training_offline');
   const operation=new AbortController();
   const cancel=()=>operation.abort();
   controller.signal.addEventListener('abort',cancel,{once:true});
   const timeout=setTimeout(cancel,10000);
   try{
    const result=await context.client.trainingProgress(grant.id,request,operation.signal);
    if(!current()||operation.signal.aborted)throw Error('training_closed');
    return result;
   }finally{
    clearTimeout(timeout);
    controller.signal.removeEventListener('abort',cancel);
   }
  }:null;
  mountTraining(dialog,{grant,progress,current});
 }catch{
  if(!current())return;
  dialog.innerHTML='<div class="tr-loading"><p role="alert">Não foi possível abrir o treinamento. Verifique a ligação e tente novamente.</p><button type="button">Fechar</button></div>';
  dialog.querySelector('button').onclick=()=>dialog.close();
 }
}
