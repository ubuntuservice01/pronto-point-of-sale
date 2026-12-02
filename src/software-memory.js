// Plain text only: no executable markup from administrator-controlled content.
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function normalizeSoftwareMemory(r,admin=false){
 if(!r||!Number.isSafeInteger(r.revision)||r.revision<1||!Number.isSafeInteger(r.published_revision)||r.published_revision<1||r.published_revision>r.revision||!['draft','published'].includes(r.state)||(!admin&&r.state!=='published')||typeof r.title!=='string'||typeof r.body!=='string'||r.body.length>100000||typeof r.created_at!=='string'||!Number.isFinite(Date.parse(r.created_at)))throw Error('memory_response_invalid');
 return r;
}
const fmt=d=>new Date(d).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'});
export function renderMemoryEditor(memory){
 if(!memory)return '<section class="pronto-admin-panel"><h2>Memória descritiva</h2><p>Não foi possível carregar o documento. Utilize Actualizar.</p></section>';
 return '<section class="pronto-admin-panel"><h2>Memória descritiva do Pronto POS</h2><p>Revisão publicada: '+esc(memory.published_revision)+' · Revisão em edição: '+esc(memory.revision)+' · '+esc(memory.state==='draft'?'Rascunho':'Publicada')+' · '+esc(fmt(memory.created_at))+'</p><p>O documento publicado é visível aos utilizadores autenticados em Sobre o Pronto POS. Guardar rascunho não altera a publicação. Não inclua dados de clientes, palavras-passe ou segredos.</p><form data-memory-editor><label>Título<input name="title" required maxlength="200" value="'+esc(memory.title)+'"></label><label>Conteúdo da memória<textarea name="body" required maxlength="100000" rows="26" style="display:block;width:100%;box-sizing:border-box;line-height:1.55;white-space:pre-wrap">'+esc(memory.body)+'</textarea></label><div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px"><button type="submit" name="action" value="draft">Guardar rascunho</button><button type="submit" name="action" value="publish" class="primary">Publicar para os utilizadores</button></div></form></section>';
}
export function mountSoftwareAbout(client,root=document){
 const button=root.querySelector('#pronto-about-button');
 if(!button)return;
 button.hidden=false;
 let dialog=null;
 button.onclick=async()=>{
  if(dialog?.open)return;
  if(!dialog){
   dialog=root.createElement('dialog');dialog.setAttribute('aria-label','Sobre o Pronto POS');
   Object.assign(dialog.style,{width:'min(760px,92vw)',maxHeight:'85vh',border:'1px solid #bbb',borderRadius:'12px',padding:'20px',overflow:'auto',background:'#fff',color:'#1c2929'});
   root.body.append(dialog);
  }
  dialog.replaceChildren();
  const heading=root.createElement('h2');heading.textContent='Sobre o Pronto POS';
  const close=root.createElement('button');close.type='button';close.textContent='Fechar';close.onclick=()=>dialog.close();
  const status=root.createElement('p');status.setAttribute('role','status');status.textContent='A carregar a memória descritiva…';
  dialog.append(heading,close,status);dialog.showModal();
  try{
   const r=await client.softwareMemory();
   if(!dialog.open)return;
   status.textContent='Memória descritiva · Revisão '+r.revision+' · '+fmt(r.created_at);
   const title=root.createElement('h3');title.textContent=r.title;
   const print=root.createElement('button');print.type='button';print.textContent='Imprimir / Guardar PDF';
   print.onclick=()=>{
    const win=window.open('','_blank');if(!win)return;
    win.opener=null;win.document.write('<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>'+esc(r.title)+'</title><style>@page{margin:18mm}body{font:12pt Arial,sans-serif;line-height:1.5}article{white-space:pre-wrap;overflow-wrap:anywhere}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Imprimir / Guardar PDF</button><h1>'+esc(r.title)+'</h1><p>Revisão '+esc(r.revision)+' · '+esc(fmt(r.created_at))+'</p><article>'+esc(r.body)+'</article></body></html>');win.document.close();
   };
   const article=root.createElement('article');article.textContent=r.body;Object.assign(article.style,{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:'1.55',marginTop:'1rem'});
   dialog.append(title,print,article);
  }catch{if(dialog.open)status.textContent='Inicie sessão e desbloqueie o ecrã para consultar a memória descritiva. Se já iniciou sessão, verifique a ligação.';}
 };
 // Discard loaded content whenever the viewer is closed.
 button.addEventListener('click',()=>{if(dialog&&!dialog.dataset.closeBound){dialog.dataset.closeBound='1';dialog.addEventListener('close',()=>dialog.replaceChildren());}});
}
