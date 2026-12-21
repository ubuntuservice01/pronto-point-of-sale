import {SOFTWARE_BUILD} from './software-version.js';
import {formalDocumentHTML} from './pronto-formal-html.js';
// Published manual is plain text. Never execute administrator-supplied markup.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const date=s=>new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'});
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function normalizeManualChapter(c,admin=false){
 if(!c||typeof c.chapter_key!=='string'||!/^[a-z][a-z0-9_]{1,39}$/.test(c.chapter_key)||!Number.isSafeInteger(c.position)||c.position<1||c.position>100||!Number.isSafeInteger(c.revision)||c.revision<1||!Number.isSafeInteger(c.published_revision)||c.published_revision<1||c.published_revision>c.revision||!['draft','published'].includes(c.state)||(!admin&&c.state!=='published')||(c.state==='published'&&c.published_revision!==c.revision)||typeof c.title!=='string'||c.title.length>200||typeof c.audience!=='string'||c.audience.length>200||typeof c.body!=='string'||c.body.length>30000||typeof c.created_at!=='string'||!Number.isFinite(Date.parse(c.created_at)))throw Error('manual_response_invalid');
 return c;
}
export function normalizeManualList(rows,admin=false){
 if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Error('manual_response_invalid');
 const chapters=rows.map(c=>normalizeManualChapter(c,admin));
 if(new Set(chapters.map(c=>c.chapter_key)).size!==chapters.length||new Set(chapters.map(c=>c.position)).size!==chapters.length)throw Error('manual_response_invalid');
 return chapters.sort((a,b)=>a.position-b.position);
}
export function filterManual(chapters,query){
 const words=fold(query).trim().split(/\s+/).filter(Boolean);
 return chapters.filter(c=>{const hay=fold([c.title,c.audience,c.body].join(' '));return words.every(w=>hay.includes(w));});
}
export function manualCollection(chapters,kind='general'){
 if(!['general','fiscal'].includes(kind))throw Error('manual_collection_invalid');
 return chapters.filter(c=>c.chapter_key.startsWith('pf_')===(kind==='fiscal'));
}
const collectionTitle=kind=>kind==='fiscal'?'Manual de procedimentos fiscais e contabilísticos':'Manual técnico e funcional';
const chapterNumber=(c,kind)=>kind==='fiscal'?c.position-20:c.position;
export function manualDocument(chapters,kind='general'){
 const collection=manualCollection(normalizeManualList(chapters),kind);
 if(!collection.length)throw Error('manual_unavailable');
 const title=collectionTitle(kind);
 const paragraphs=[{text:'ÍNDICE GERAL',bold:true},...collection.map(c=>chapterNumber(c,kind)+'. '+c.title),{pageBreak:true}];
 collection.forEach((c,index)=>{
  paragraphs.push({text:chapterNumber(c,kind)+'. '+c.title,bold:true},{text:c.audience+'   ·   Revisão '+c.revision,meta:true},c.body);
  if(index<collection.length-1)paragraphs.push({pageBreak:true});
 });
 return {title,subtitle:'Pronto POS · Ubuntu Service, Lda.',paragraphs,
  cover:{manual:true,organisation:'Ubuntu Service, Lda.',product:'Pronto POS',title,
   subtitle:kind==='fiscal'?'Facturação, reconciliação e arquivo':'Operação, administração e suporte',
   running:kind==='fiscal'?'PROCEDIMENTOS FISCAIS E CONTABILÍSTICOS':'MANUAL TÉCNICO E FUNCIONAL DO PRONTO POS',
   version:SOFTWARE_BUILD.version,reference:kind==='fiscal'?'MPFC-PPOS-001':'',
   revision:collection.length+' capítulos',date:new Date(Math.max(...collection.map(c=>Date.parse(c.created_at)))).toLocaleDateString('pt-PT',{timeZone:'Africa/Maputo'})}};
}
export function renderManualEditor(chapters=[],key='',kind='general'){
 chapters=manualCollection(chapters,kind);
 const heading=collectionTitle(kind);
 if(!chapters.length)return '<section class="pronto-admin-panel"><h2>'+esc(heading)+'</h2><p>Manual indisponível. Utilize Actualizar.</p></section>';
 const c=chapters.find(x=>x.chapter_key===key)||chapters[0];
 const options=chapters.map(x=>'<option value="'+esc(x.chapter_key)+'"'+(x.chapter_key===c.chapter_key?' selected':'')+'>'+esc(chapterNumber(x,kind)+'. '+x.title+(x.state==='draft'?' (rascunho)':''))+'</option>').join('');
 return '<section class="pronto-admin-panel"><h2>'+esc(heading)+'</h2><p>'+chapters.length+' capítulos · Edite e publique cada capítulo separadamente. Os rascunhos não são visíveis aos utilizadores. Guarde antes de mudar de capítulo.</p><label>Capítulo<select data-manual-chapter>'+options+'</select></label><p>Revisão actual: '+esc(c.revision)+' · Publicada: '+esc(c.published_revision)+' · '+esc(c.state==='draft'?'Rascunho':'Publicada')+' · '+esc(date(c.created_at))+'</p><form data-manual-editor data-chapter="'+esc(c.chapter_key)+'" data-revision="'+esc(c.revision)+'"><label>Título<input name="title" maxlength="200" required value="'+esc(c.title)+'"></label><label>Público-alvo<input name="audience" maxlength="200" required value="'+esc(c.audience)+'"></label><label>Instruções<textarea name="body" maxlength="30000" required rows="19" style="display:block;width:100%;box-sizing:border-box;line-height:1.55">'+esc(c.body)+'</textarea></label><p>Não inclua credenciais, dados de clientes ou segredos. A publicação não altera a autorização fiscal.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button name="action" value="draft" type="submit">Guardar rascunho</button><button name="action" value="publish" type="submit" class="primary">Publicar capítulo</button></div></form></section>';
}
export function mountSoftwareManual(client,root=document,kind='general'){
 const headingText=collectionTitle(kind);
 const button=root.querySelector(kind==='fiscal'?'#pronto-fiscal-manual-button':'#pronto-manual-button');if(!button)return;
 button.hidden=false;
 let dialog=null,request=0;
 function closeViewer(){request++;dialog?.replaceChildren();}
 const element=(tag,text)=>{const el=root.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 button.onclick=async()=>{
  if(dialog?.open)return;
  if(!dialog){dialog=element('dialog');dialog.setAttribute('aria-label',headingText);dialog.className='support-reader';root.body.append(dialog);dialog.addEventListener('close',closeViewer);}
  dialog.replaceChildren();
  const seq=++request,heading=element('h2',headingText+' — Pronto POS'),close=element('button','Fechar'),status=element('p','A carregar os capítulos…');
  close.type='button';close.onclick=()=>dialog.close();status.setAttribute('role','status');dialog.append(heading,close,status);dialog.showModal();
  try{
   const chapters=manualCollection(await client.softwareManual(),kind);if(seq!==request||!dialog.open)return;
   if(!chapters.length){status.textContent='Ainda não existem capítulos publicados nesta secção.';return;}
   status.textContent=chapters.length+' capítulos publicados · Consulte apenas os módulos autorizados para o seu perfil.';
   const search=element('input');search.type='search';search.placeholder='Pesquisar vendas, caixa, stock, IVA…';search.setAttribute('aria-label','Pesquisar no manual');Object.assign(search.style,{display:'block',width:'100%',boxSizing:'border-box',margin:'12px 0'});
   const list=element('div'),article=element('article');
   const print=element('button','Imprimir manual / Guardar PDF');print.type='button';
   print.onclick=()=>{if(client.isScreenLocked?.())return;const win=window.open('','_blank');if(!win)return;win.opener=null;win.document.write(formalDocumentHTML(manualDocument(chapters,kind)));win.document.close();};
   function show(c){
    article.replaceChildren(element('h3',chapterNumber(c,kind)+'. '+c.title),element('p',c.audience+' · Revisão '+c.revision+' · '+date(c.created_at)));
    const body=element('div',c.body);Object.assign(body.style,{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:'1.6'});article.append(body);
    for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.chapter===c.chapter_key?'true':'false');
   }
   function results(){
    const found=filterManual(chapters,search.value);list.replaceChildren();article.replaceChildren();
    if(!found.length){list.append(element('p','Nenhum capítulo corresponde à pesquisa.'));return;}
    for(const c of found){const b=element('button',chapterNumber(c,kind)+'. '+c.title);b.type='button';b.dataset.chapter=c.chapter_key;Object.assign(b.style,{display:'block',width:'100%',textAlign:'left',margin:'4px 0'});b.onclick=()=>show(c);list.append(b);}
    show(found[0]);
   }
   search.addEventListener('input',results);dialog.append(print,search,list,article);results();
  }catch{if(seq===request&&dialog.open)status.textContent='Inicie sessão, desbloqueie o ecrã e verifique a ligação para consultar o manual.';}
 };
}
