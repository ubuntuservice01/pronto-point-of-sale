// Administrative evidence only; never an authorization to issue fiscal documents.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const uint=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const TAX_PROCESS_MAX_BYTES=2097152;
export const TAX_EVIDENCE=Object.freeze({signed_request:'Requerimento assinado e carimbado',submission_receipt:'Comprovativo de submissão à AT',at_authorization:'Resposta/autorização recebida da AT'});
const decisions=Object.freeze({under_review:'Em avaliação administrativa',reviewed:'Documentação conferida pelo Super Admin',corrections_required:'Correcções solicitadas'});
const stages={preparation:'Em preparação',signed:'Requerimento anexado',submitted:'Aguarda resposta da AT · Comprovativo de submissão anexado',response_received:'Resposta recebida — por verificar',...decisions};
const txt=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max;
export function normalizeTaxProcess(r,business){
 if(!uuid(business)||r?.business_id!==business||!uint(r.revision)||!Object.hasOwn(stages,r.stage)||
  !['signed','submitted','response'].every(k=>typeof r[k]==='boolean')||r.submitted&&!r.signed||r.response&&!r.submitted||
  typeof r.archive_enabled!=='boolean'||!Array.isArray(r.events)||r.events.length>60)throw Error('tax_process_response_invalid');
 if(r.preparation!==undefined&&!['nuit','configured','active_series'].every(k=>typeof r.preparation?.[k]==='boolean'))throw Error('tax_process_response_invalid');
 let prev=Infinity;
 for(const e of r.events){
  if(!uint(e.revision)||e.revision===0||e.revision>=prev||!uuid(e.actor_id)||!txt(e.reference,3,200)||!Number.isFinite(Date.parse(e.created_at)))throw Error('tax_process_response_invalid');
  if(e.can_download!==undefined&&typeof e.can_download!=='boolean')throw Error('tax_process_response_invalid');
  if(e.kind==='admin_review'){
   if(!Object.hasOwn(decisions,e.decision)||!txt(e.reason,10,1000)||e.sha256!==null||e.bytes!==null)throw Error('tax_process_response_invalid');
  }else if(!Object.hasOwn(TAX_EVIDENCE,e.kind)||!hash(e.sha256)||!uint(e.bytes)||e.bytes<8||e.bytes>TAX_PROCESS_MAX_BYTES||e.decision!==null||e.reason!==null)throw Error('tax_process_response_invalid');
  prev=e.revision;
 }
 if((r.events[0]?.revision??0)!==r.revision)throw Error('tax_process_response_invalid');
 return r;
}
export function taxProcessFileIssue(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<8||file.size>TAX_PROCESS_MAX_BYTES||file.type!=='application/pdf'||!String(file.name||'').toLowerCase().endsWith('.pdf'))return 'Seleccione um PDF até 2 MB.';
 return '';
}
export async function taxProcessFilePayload(file){
 const issue=taxProcessFileIssue(file);if(issue)throw Error('tax_process_invalid_pdf');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes.length!==file.size||String.fromCharCode(...bytes.subarray(0,5))!=='%PDF-')throw Error('tax_process_invalid_pdf');
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
export function taxProcessDownloadData(r,business,revision){
 if(r?.business_id!==business||r.revision!==revision||!Object.hasOwn(TAX_EVIDENCE,r.kind)||!hash(r.sha256)||typeof r.base64!=='string'||r.base64.length>2796204||!/^[A-Za-z0-9+/]+={0,2}$/.test(r.base64))throw Error('tax_process_response_invalid');
 const b=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0));
 if(b.length<8||b.length>TAX_PROCESS_MAX_BYTES||String.fromCharCode(...b.subarray(0,5))!=='%PDF-')throw Error('tax_process_invalid_pdf');
 return {bytes:b,kind:r.kind,sha256:r.sha256};
}
export async function verifyTaxProcessDownload(data){
 if(!globalThis.crypto?.subtle)throw Error('tax_process_integrity_unavailable');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data.bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(digest!==data.sha256)throw Error('tax_process_integrity_invalid');
 return data;
}
export async function matchTaxOriginal(file,event){
 if(taxProcessFileIssue(file)||!hash(event?.sha256)||!Object.hasOwn(TAX_EVIDENCE,event.kind))throw Error('tax_process_invalid_pdf');
 if(file.size!==event.bytes)throw Error('tax_process_integrity_invalid');
 const bytes=new Uint8Array(await file.arrayBuffer());
 await verifyTaxProcessDownload({bytes,sha256:event.sha256});
 return event.revision;
}
function archiveAction(e,enabled){
 if(!enabled||e.kind==='admin_review')return '—';
 const download=e.can_download===true?'<button type="button" data-tax-evidence-download="'+e.revision+'">Descarregar o meu PDF</button>':'';
 return download+'<details><summary>Conferir original</summary><p>Escolha a sua cópia para comparar neste dispositivo. O ficheiro não será enviado.</p>'+
  '<label>PDF da revisão '+e.revision+'<input type="file" accept="application/pdf,.pdf" data-tax-compare="'+e.revision+'"></label>'+
  '<small>SHA-256</small><code style="display:block;overflow-wrap:anywhere">'+esc(e.sha256)+'</code><output aria-live="polite"></output></details>';
}
function preparationStatus(p){
 if(!p)return '';
 const checks=[['NUIT com 9 dígitos',p.nuit],['Configuração fiscal guardada',p.configured],['Série activa neste exercício',p.active_series]];
 return '<details><summary>Preparação da empresa · '+checks.filter(([,ok])=>ok).length+' de 3</summary><ul>'+
  checks.map(([label,ok])=>'<li>'+label+' · '+(ok?'Sim':'Pendente')+'</li>').join('')+
  '</ul><p>Confirme o regime e os dados da empresa com o contabilista. A emissão depende também da autorização e da série de cada documento.</p></details>';
}
const date=x=>new Date(x).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'});
export function renderTaxProcessShell(business,admin=false){
 const heading=admin?'Comprovativos do processo fiscal':'Meu Processo Fiscal';
 const note=admin?'Consulta e acompanhamento administrativo. Não autoriza emissão fiscal nem confirma a autenticidade de documentos da AT.':
  'Consulte o estado do pedido, os comprovativos e o histórico de revisões.';
 return `<section class="${admin?'shop-box':'tax-process'}" data-tax-process="${esc(business)}">
  <div class="tax-heading"><div><h3>${heading}</h3><p>${note}</p></div>
  <button type="button" class="shop-submit" data-tax-process-load>Consultar processo</button></div>
  <p role="status" aria-live="polite" data-tax-process-status></p><div data-tax-process-content></div></section>`;
}
export function renderTaxProcess(r,admin=false,readOnly=false){
 const archiveEnabled=r.archive_enabled===true;
 const flags=[['Requerimento assinado',r.signed],['Comprovativo da entrega',r.submitted],['Resposta da AT',r.response]];
 const options=Object.entries(TAX_EVIDENCE).filter(([k])=>k==='signed_request'||k==='submission_receipt'&&r.signed||k==='at_authorization'&&r.submitted);
 const reviewOptions=Object.entries(decisions).filter(([k])=>k==='corrections_required'||k==='under_review'&&r.submitted&&!r.response||k==='reviewed'&&r.response);
 const next=!r.signed?'signed_request':!r.submitted?'submission_receipt':!r.response?'at_authorization':'';
 return preparationStatus(r.preparation)+'<p><strong>Estado: '+esc(stages[r.stage])+'</strong> · Revisão '+esc(r.revision)+'</p><ol>'+flags.map(([label,ok])=>'<li>'+esc(label)+': '+(ok?'Anexado':'Pendente')+'</li>').join('')+'</ol>'+
 (!archiveEnabled?'<p role="status"><strong>Arquivo de comprovativos ainda não activado.</strong> A consulta do processo está disponível. O envio e a descarga dependem da validação de segurança e conservação de ficheiros.</p>':'')+
 (!admin&&!readOnly&&archiveEnabled?'<form class="shop-form" data-tax-evidence><label>Tipo de comprovativo<select name="kind" required>'+(next?'':'<option value="" selected>Escolha o comprovativo a substituir</option>')+options.map(([k,v])=>'<option value="'+k+'"'+(k===next?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label><label>Referência do documento<input name="reference" minlength="3" maxlength="200" required></label><label>Ficheiro PDF (até 2 MB)<input type="file" name="file" accept="application/pdf,.pdf" required></label><p>Use um PDF sem palavra-passe nem conteúdo activo. Apenas quem o anexar poderá descarregá-lo. A equipa autorizada vê a referência e pode conferir uma cópia. Guarde o original.</p><p>Ao substituir um documento, os comprovativos seguintes ficam desactualizados. O histórico conserva até 10 versões por tipo, sem opção de apagar na aplicação.</p><label><input type="checkbox" name="archive_ack" required> Tenho autorização para arquivar este documento da empresa e compreendo que ficará no histórico.</label><button type="submit">Anexar comprovativo</button></form>':'')+
 (admin&&!readOnly&&archiveEnabled&&r.signed?'<form data-tax-review><label>Decisão<select name="decision">'+reviewOptions.map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select></label><label>Referência analisada<input name="reference" minlength="3" maxlength="200" required></label><label>Observações<textarea name="reason" minlength="10" maxlength="1000" required rows="3"></textarea></label><p>Conferir a autenticidade pelos canais competentes antes de registar a análise. Não altera a autorização de emissão.</p><button type="submit">Registar decisão administrativa</button></form>':'')+
 '<h4>Histórico do processo</h4>'+(r.events.length?'<div style="overflow:auto"><table style="border-collapse:collapse;width:100%"><thead><tr>'+['Revisão / data','Documento / decisão','Referência','Operador','Acção'].map(x=>'<th style="border:1px solid #65736b;padding:6px">'+x+'</th>').join('')+'</tr></thead><tbody>'+r.events.map(e=>'<tr>'+[
  esc(e.revision)+'<br>'+esc(date(e.created_at)),esc(e.kind==='admin_review'?decisions[e.decision]:TAX_EVIDENCE[e.kind])+(e.reason?'<p>'+esc(e.reason)+'</p>':''),
  esc(e.reference),esc(e.actor_id),
  archiveAction(e,archiveEnabled)
 ].map(v=>'<td style="border:1px solid #65736b;padding:6px;overflow-wrap:anywhere">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>Ainda não existem comprovativos registados.</p>');
}
const messages={tax_process_archive_disabled:'Arquivo de comprovativos ainda não activado.',tax_process_conflict:'O processo foi alterado noutra sessão. Actualize antes de repetir.',tax_process_limit:'Limite de versões atingido. Contacte o apoio.',tax_process_order:'Confirme primeiro os comprovativos anteriores.',tax_process_invalid_pdf:'Seleccione um PDF válido até 2 MB, sem palavra-passe nem conteúdo activo.',tax_process_unavailable:'Só quem anexou o PDF pode descarregá-lo. Pode conferir a sua cópia local.',tax_process_forbidden:'Não tem acesso a este processo.',tax_process_integrity_invalid:'O ficheiro não passou na verificação de integridade.'};
export function mountTaxProcess(panel,{client,business,admin=false,readOnly=false,isCurrent,auto=false}){
 if(!panel||panel.dataset.taxProcess!==business||!uuid(business)||panel.dataset.taxProcessMounted)return;
 panel.dataset.taxProcessMounted='true';
 const content=panel.querySelector('[data-tax-process-content]'),status=panel.querySelector('[data-tax-process-status]');
 const current=()=>panel.isConnected&&isCurrent()&&!client.isScreenLocked?.();
 let state=null,busy=false;
 const say=v=>{if(current())status.textContent=v;};
 const error=e=>say(messages[e?.detail||e?.message]||'Processo indisponível. Verifique a ligação ou contacte o apoio.');
 const clear=()=>{state=null;content.replaceChildren();};
 const load=async()=>{
  const r=normalizeTaxProcess(await client.taxProcessRead(business,admin),business);
  if(!current())return;
  state=r;content.innerHTML=renderTaxProcess(r,admin,readOnly);say('Consulta actualizada.');
 };
 const run=async fn=>{
  if(busy||!current())return;busy=true;panel.setAttribute('aria-busy','true');
  try{await fn();}catch(e){error(e);}finally{busy=false;if(current())panel.removeAttribute('aria-busy');}
 };
 panel.addEventListener('change',e=>{
  const input=e.target.closest('input[data-tax-compare]');if(!input)return;
  const output=input.closest('details').querySelector('output'),file=input.files?.[0];
  const record=state?.events.find(x=>x.revision===Number(input.dataset.taxCompare));
  output.textContent='';
  if(!record||!file||!state.archive_enabled||!current()||busy)return;
  void run(async()=>{
   const same=()=>current()&&content.contains(input)&&input.files?.[0]===file;
   output.textContent='A comparar…';
   try{
    await matchTaxOriginal(file,record);
    if(same())output.textContent='A cópia coincide com o PDF arquivado. Confirme a autenticidade junto do emissor.';
   }catch(err){
    if(same())output.textContent=err.message==='tax_process_integrity_invalid'?'A cópia não coincide com o PDF arquivado.':'Não foi possível conferir esta cópia.';
   }
  });
 });
 panel.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;
  if(button.hasAttribute('data-tax-process-load')){
   e.stopPropagation();void run(async()=>{clear();say('A consultar processo…');await load();});return;
  }
  if(!button.hasAttribute('data-tax-evidence-download'))return;
  e.stopPropagation();const rev=Number(button.dataset.taxEvidenceDownload);
  const record=state?.events.find(x=>x.revision===rev&&x.kind!=='admin_review'&&x.can_download===true);
  if(!record||!state.archive_enabled)return;
  void run(async()=>{
   say('A verificar ficheiro…');
   const data=await verifyTaxProcessDownload(taxProcessDownloadData(await client.taxProcessDownload(business,admin,rev),business,rev));
   if(!current())return;
   if(data.kind!==record.kind||data.sha256!==record.sha256||data.bytes.length!==record.bytes)throw Error('tax_process_integrity_invalid');
   // Never render an untrusted PDF inline. Download only.
   const url=URL.createObjectURL(new Blob([data.bytes],{type:'application/pdf'})),a=document.createElement('a');
   try{a.href=url;a.download='pronto-pos-'+data.kind+'-r'+rev+'.pdf';document.body.append(a);a.click();}
   finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
   say('Ficheiro preparado. Integridade SHA-256 confirmada.');
  });
 });
 panel.addEventListener('submit',e=>{
  const form=e.target.closest('form[data-tax-evidence],form[data-tax-review]');if(!form)return;
  e.preventDefault();e.stopPropagation();if(!state?.archive_enabled||readOnly||!current()||busy)return;
  const fd=new FormData(form),reference=String(fd.get('reference')||'').trim(),expected=state.revision;
  if(!txt(reference,3,200))return say('Preencha a referência do documento.');
  const review=form.hasAttribute('data-tax-review');if(review!==admin)return;
  void run(async()=>{
   if(review){
    const decision=String(fd.get('decision')||''),reason=String(fd.get('reason')||'').trim();
    if(!Object.hasOwn(decisions,decision)||!txt(reason,10,1000))throw Error('tax_process_invalid');
    await client.taxProcessReview(business,expected,decision,reference,reason);
   }else{
    if(fd.get('archive_ack')!=='on')return say('Confirme a autorização para arquivar o comprovativo.');
    const kind=String(fd.get('kind')||'');if(!Object.hasOwn(TAX_EVIDENCE,kind))throw Error('tax_process_invalid');
    const base64=await taxProcessFilePayload(fd.get('file'));if(!current())return;
    await client.taxProcessUpload(business,expected,kind,reference,base64);
   }
   if(!current())return;
   clear();say('Registo guardado. A actualizar…');
   try{await load();say('Registo guardado. Autorização fiscal inalterada.');}catch{say('Registo guardado, mas a consulta falhou. Actualize antes de repetir.');}
  });
 });
 if(auto)void run(load);
}
