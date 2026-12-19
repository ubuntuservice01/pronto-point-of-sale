import {mountProntoOfflineNotice} from './ui/pronto-feedback.js';
import {mountSoftwareVersion} from './software-version.js';
import {mountScreenView} from './ui/pronto-screen-view.js';
import {mountNumberPad} from './ui/pronto-number-pad.js';
import {mountSupportChat} from './ui/pronto-support-chat.js';
import {startProntoLoading} from './ui/pronto-loading.js';
import {selectProntoEntry} from './entry-mode.js';
import {mountWorkspaceTools} from './ui/workspace.js';
mountWorkspaceTools(document);
mountSoftwareVersion();
mountNumberPad();
mountScreenView();
const support=document.querySelector('#pronto-support');
if(support){
 mountSupportChat(support);
 document.addEventListener('click',event=>{
  if(support.open&&!support.contains(event.target))support.open=false;
 });
 support.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||!support.open)return;
  support.open=false;
  support.querySelector('summary').focus();
 });
}

// Public hosting opens the real Supabase sign-in, never the fictitious demo.
const entry=selectProntoEntry({
 hostname:location.hostname,search:location.search,
 siteMode:document.querySelector('meta[name="pronto-mode"]')?.content||''
});
if(entry==='supabase')mountProntoOfflineNotice();
const startupLoader=startProntoLoading();
const loading=entry==='supabase'?
 import('./supabase-auth-check-ui.js').then(mod=>mod.startSupabaseIdentityCheck()):
 import('./app.js').then(()=>startupLoader.finish());
loading.catch(error=>{
 startupLoader.cancel();
 console.error('Pronto POS could not start:',error);
 const root=document.querySelector('#app');root.replaceChildren();
 const section=document.createElement('section');section.className='error-screen';
 const title=document.createElement('h1');title.textContent='Pronto POS';
 const text=document.createElement('p');text.textContent='Não foi possível abrir a aplicação. Verifique a ligação e tente novamente.';
 const retry=document.createElement('button');retry.className='primary';retry.textContent='Tentar novamente';retry.onclick=()=>location.reload();
 section.append(title,text,retry);root.append(section);
});
