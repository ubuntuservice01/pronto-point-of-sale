import {answerSupport,starterTopics,supportTopic} from '../support-assistant.js';

const sessions=new WeakMap();

export function setSupportChatIdentity(doc,name=''){
 sessions.get(doc)?.(typeof name==='string'?name.trim().split(/\s+/)[0].slice(0,40):'');
}

export function mountSupportChat(support,doc=document){
 const opener=support.querySelector('[data-support-chat-open]');
 if(!opener)return;
 let firstName='',previousId='';
 const dialog=doc.createElement('dialog');
 dialog.className='pronto-support-chat';
 dialog.setAttribute('aria-labelledby','pronto-chat-title');
 dialog.innerHTML='<header><div><h2 id="pronto-chat-title">Assistente Pronto POS</h2><p>Ubuntu Service</p></div>'+
  '<button type="button" data-chat-close aria-label="Fechar conversa">×</button></header>'+
  '<div class="pronto-chat-messages" role="log" aria-live="polite" aria-relevant="additions"></div>'+
  '<div class="pronto-chat-topics" aria-label="Temas de ajuda"></div>'+
  '<form class="pronto-chat-form"><label for="pronto-chat-question">A sua pergunta</label>'+
  '<div><input id="pronto-chat-question" name="question" required maxlength="350" autocomplete="off" placeholder="Ex.: Como peço reposição?">'+
  '<button type="submit">Enviar</button></div></form>'+
  '<footer><p>Escreva apenas a sua dúvida. Guarde as senhas e códigos de acesso para os ecrãs de entrada.</p>'+
  '<div></div></footer>';
 doc.body.append(dialog);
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
  append((personalized?'Olá, '+firstName+'!':'Olá!')+' Sou o assistente virtual da Ubuntu Service para o Pronto POS. Em que posso ajudar?','assistant');
  suggest(starterTopics);
 }
 opener.addEventListener('click',()=>{
  if(dialog.open)return;
  support.open=false;
  reset();
  dialog.showModal();
  input.focus();
 });
 dialog.querySelector('[data-chat-close]').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  log.replaceChildren();choices.replaceChildren();input.value='';
  support.querySelector('summary')?.focus({preventScroll:true});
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
 });
}
