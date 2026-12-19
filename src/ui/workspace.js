import {icon} from '../icons.js';
import {esc} from '../supabase-shop-core.js';

const preference='pronto.appearance';
const normalise=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const displayDay=value=>String(value||'').slice(0,10).replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1');
export const skeleton=(text='A carregar dados…')=>'<div class="ui-loading" role="status"><span>'+esc(text)+'</span><i></i><i></i><i></i></div>';
export const appearanceButton=(label=false)=>'<button type="button" data-theme-toggle class="ui-theme" aria-label="Modo escuro" aria-pressed="false"><span>'+icon('moon')+'</span><span>'+icon('sun')+'</span>'+(label?'Modo escuro':'')+'</button>';
export const supportButton=()=>'<button type="button" class="ui-help" data-open-support aria-haspopup="dialog" aria-controls="support-centre" aria-label="Suporte" title="Suporte">'+icon('headset')+'<span>Suporte</span></button>';
export const searchButton=()=>'<button type="button" class="ui-search-launch" data-ui-search aria-keyshortcuts="Control+k Meta+k" title="Pesquisar">'+icon('search')+'<span>Pesquisar</span><kbd>Ctrl K</kbd></button>';

const sources=new WeakMap();
export function bindSearch(root,provider,signal){
 sources.set(root,provider);
 signal.addEventListener('abort',()=>{if(sources.get(root)===provider)sources.delete(root);},{once:true});
}
export function searchResults(items,query){
 const terms=normalise(query).split(/\s+/);
 const result=[];
 for(const item of items){
  const haystack=normalise([item.name,item.hint,item.keywords].join(' '));
  if(terms.every(word=>haystack.includes(word)))result.push(item);
  if(result.length===12)break;
 }
 return result;
}
function openSearch(doc){
 if(doc.querySelector('dialog[open],.pronto-pin-backdrop,.pronto-load-overlay,[aria-modal="true"]:not([hidden])'))return;
 const shell=doc.querySelector('.shop-layout,.pronto-admin-shell,.workspace');
 if(!shell)return;
 let root=shell;
 while(root&&!sources.has(root))root=root.parentElement;
 const provider=sources.get(root);
 const items=provider?provider():Array.from(shell.querySelectorAll('[data-admin-tab],.sidebar [data-page]'))
 .filter(el=>!el.disabled).map(el=>({name:el.textContent.trim(),hint:'Área',open:()=>el.click()}));
 if(!items?.length)return;
 const dialog=doc.createElement('dialog');
 dialog.className='ui-palette';dialog.setAttribute('aria-label','Pesquisa global');
 dialog.innerHTML='<div class="ui-find">'+icon('search')+'<input type="search" aria-label="Pesquisar" role="combobox" aria-controls="ui-hits" aria-expanded="true" aria-autocomplete="list" placeholder="Pesquisar…" autocomplete="off"><button type="button" aria-label="Fechar pesquisa">'+icon('close')+'</button></div><div id="ui-hits" role="listbox" aria-label="Resultados"></div><p role="status"></p>';
 const input=dialog.querySelector('input'),list=dialog.querySelector('[role=listbox]');
 let results=[],index=0;
 const select=next=>{
  if(!results.length)return;
  index=(next+results.length)%results.length;
  Array.from(list.children).forEach((node,i)=>node.setAttribute('aria-selected',String(i===index)));
  input.setAttribute('aria-activedescendant',list.children[index].id);
  list.children[index].scrollIntoView({block:'nearest'});
 };
 const choose=item=>{
  dialog.close();
  if(!shell.isConnected||provider&&sources.get(root)!==provider)return;
  item?.open();
 };
 const refresh=()=>{
  results=searchResults(items,input.value);index=0;
  list.replaceChildren();input.removeAttribute('aria-activedescendant');
  dialog.querySelector('p').textContent=results.length?'':'Sem resultados. Experimente outro nome ou código.';
  results.forEach((item,i)=>{
   const option=doc.createElement('div');option.id='ui-hit-'+i;option.setAttribute('role','option');
   const title=doc.createElement('span'),hint=doc.createElement('small');
   title.textContent=item.name;hint.textContent=item.hint;
   option.append(title,hint);option.onclick=()=>choose(item);list.append(option);
  });
  select(0);
 };
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 input.addEventListener('input',refresh);
 input.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();select(index+(e.key==='ArrowDown'?1:-1));}
  if(e.key==='Enter'&&results[index]){e.preventDefault();choose(results[index]);}
 };
 doc.body.append(dialog);dialog.showModal();refresh();input.focus();
}

function annotate(table){
 if(!table.tHead||!table.tBodies.length||table.closest('.ui-catalog,.fiscal-document,.shop-receipt-preview,#pronto-sale-print'))return;
 const headings=Array.from(table.tHead.rows[0]?.cells||[],th=>th.textContent.trim());
 if(!headings.length)return;
 table.classList.add('ui-responsive');
 for(const body of table.tBodies)for(const row of body.rows){
  if(row.cells.length!==headings.length)continue;
  Array.from(row.cells).forEach((cell,i)=>{cell.dataset.label=headings[i];});
 }
}
export function mountWorkspaceTools(doc){
 const html=doc.documentElement;
 try{if(localStorage.getItem(preference)==='dark')html.dataset.theme='dark';}catch{}
 html.dataset.theme||='light';
 const configure=el=>{
  if(el.matches('[data-theme-toggle]'))el.setAttribute('aria-pressed',String(html.dataset.theme==='dark'));
  if(el.matches('kbd')&&/Mac|iPhone|iPad/.test(navigator.platform))el.textContent='⌘ K';
  if(el.matches('table'))annotate(el);
 };
 const selector='[data-theme-toggle],.ui-search-launch kbd,table';
 doc.querySelectorAll(selector).forEach(configure);
 const observer=new MutationObserver(records=>{
  const tables=new Set();
  for(const record of records){
   const table=record.target.closest?.('table');
   if(table)tables.add(table);
   for(const node of record.addedNodes){
    if(node.nodeType!==1)continue;
    if(node.matches(selector))configure(node);
    node.querySelectorAll(selector).forEach(configure);
   }
  }
  tables.forEach(annotate);
  if(doc.querySelector('.pronto-pin-backdrop'))doc.querySelector('.ui-palette[open]')?.close();
 });
 observer.observe(doc.body,{childList:true,subtree:true});
 doc.addEventListener('click',e=>{
  if(e.target.closest('[data-ui-search]'))openSearch(doc);
  if(!e.target.closest('[data-theme-toggle]'))return;
  html.dataset.theme=html.dataset.theme==='dark'?'light':'dark';
  try{localStorage.setItem(preference,html.dataset.theme);}catch{}
  doc.querySelectorAll('[data-theme-toggle]').forEach(configure);
  doc.dispatchEvent(new Event('pronto-theme'));
 });
 doc.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key?.toLowerCase()==='k'){
   e.preventDefault();if(!e.repeat)openSearch(doc);
  }
 });
}
