import {icon} from '../icons.js';
import {answerSupport,starterTopics,supportTopic} from '../support-assistant.js';

const sessions=new WeakMap();

export function setSupportChatIdentity(doc,name=''){
 sessions.get(doc)?.(typeof name==='string'?name.trim().split(/\s+/)[0].slice(0,40):'');
}

export function mountSupportChat(support,doc=document){
 const opener=support.querySelector('[data-support-chat-open]');
 const panel=support.querySelector('#support-centre');
 if(!opener||!panel)return;
 const addIcon=(element,name)=>element.insertAdjacentHTML('afterbegin',icon(name));
 addIcon(support.querySelector('[data-open-support]'),'headset');
 const close=panel.querySelector('[data-help-close]');
 addIcon(close,'close');
 close.onclick=()=>panel.close();
 addIcon(opener,'chat');
 const training=panel.querySelector('[data-open-training]');
 if(training)addIcon(training,'training');
 opener.insertAdjacentHTML('beforeend',icon('forward'));
 for(const phone of panel.querySelectorAll('a[href^="tel:"]'))addIcon(phone,'phone');
 for(const button of panel.querySelectorAll('.support-docs button')){
  addIcon(button,button.id==='pronto-about-button'?'info':'book');
  button.insertAdjacentHTML('beforeend',icon('forward'));
 }
 doc.addEventListener('click',e=>{
  if(!e.target.closest('[data-open-support]')||panel.open)return;
  panel.showModal();
  opener.focus({preventScroll:true});
 });
 const dismissBackdrop=el=>el.addEventListener('click',e=>{
  if(e.target!==el)return;
  const r=el.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)el.close();
 });
 dismissBackdrop(panel);
 let firstName='',previousId='';
 const dialog=doc.createElement('dialog');
 dialog.className='pronto-support-chat';
 dialog.setAttribute('aria-labelledby','pronto-chat-title');
 dialog.innerHTML='<header><div><h2 id="pronto-chat-title">Assistente virtual</h2><p>Pronto POS · Respostas automáticas</p></div>'+
  '<button type="button" data-chat-close aria-label="Fechar conversa">'+icon('close')+' </button></header>'+
  '<div class="pronto-chat-messages" role="log" aria-live="polite" aria-relevant="additions"></div>'+
  '<div class="pronto-chat-topics" aria-label="Temas de ajuda"></div>'+
  '<form class="pronto-chat-form"><label for="pronto-chat-question">A sua pergunta</label>'+
  '<div><input id="pronto-chat-question" name="question" required maxlength="350" autocomplete="off" placeholder="Como imprimo um recibo?">'+
  '<button type="submit">Enviar</button></div></form>'+
  '<footer><p>Não partilhe o PIN, a palavra-passe ou dados de clientes.</p>'+
  '<div></div></footer>';
 doc.body.append(dialog);
 dismissBackdrop(dialog);
 const contacts=dialog.querySelector('footer div');
 for(const phone of support.querySelectorAll('a[href^="tel:"]'))contacts.append(phone.cloneNode(true));
 const log=dialog.querySelector('[role="log"]');
 const choices=dialog.querySelector('.pronto-chat-topics');
 const input=dialog.querySelector('input');
 function append(text,author){
  const row=doc.createElement('p');
  row.className='pronto-chat-message '+author;
  row.setAttribute('aria-label',author==='operator'?'A sua pergunta':'Assistente');
  row.textContent=text;
  log.append(row);
  while(log.children.length>24)log.firstElementChild.remove();
  log.scrollTop=log.scrollHeight;
 }
 function suggest(items){
  choices.replaceChildren(...items.map(topic=>{
   const button=doc.createElement('button');
   button.type='button';
   button.dataset.supportTopic=topic.id;
   button.textContent=topic.title;
   return button;
  }));
 }
 function reset(){
  log.replaceChildren();
  input.value='';previousId='';
  const personalized=firstName&&!support.closest('.pronto-pin-backdrop')&&
   !doc.querySelector('#app .login-shell');
  append((personalized?firstName+', em que posso ajudar?':'Em que posso ajudar?')+' Escolha um tema ou escreva a sua pergunta.','assistant');
  suggest(starterTopics);
 }
 opener.addEventListener('click',()=>{
  if(dialog.open)return;
  reset();
  dialog.showModal();
  if(doc.defaultView?.matchMedia('(pointer:fine)').matches)input.focus();
 });
 dialog.querySelector('[data-chat-close]').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  log.replaceChildren();choices.replaceChildren();input.value='';
  if(panel.open)opener.focus({preventScroll:true});
 });
 dialog.querySelector('form').addEventListener('submit',event=>{
  event.preventDefault();
  const question=input.value.trim();
  if(!question)return;
  input.value='';
  const result=answerSupport(question,previousId);
  append(question,'operator');
  append(result.text,'assistant');
  if(result.topic)previousId=result.topic.id;
  suggest(result.suggestions);
 });
 choices.addEventListener('click',event=>{
  const button=event.target.closest('[data-support-topic]');
  const topic=supportTopic(button?.dataset.supportTopic);
  if(!topic)return;
  previousId=topic.id;
  append(topic.title,'operator');
  append(topic.text,'assistant');
  suggest(topic.related.map(supportTopic));
  input.focus();
 });
 sessions.set(doc,name=>{
  firstName=name;
  if(dialog.open)dialog.close();
  if(panel.open)panel.close();
  for(const viewer of doc.querySelectorAll('dialog.support-reader[open]'))viewer.close();
 });
}
