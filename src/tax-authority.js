// Preparation only; never grants fiscal authorization or sends information to the AT.
import {icon} from './icons.js';
import {textDocumentPDF,downloadDocumentPDF} from './pronto-formal-pdf.js';
import {taxManualDocument,buildTaxDossier,downloadTaxDossier} from './tax-dossier.js';
import {normalizeSoftwareMemory} from './software-memory.js';
import {memoryDocument} from './software-memory-format.js';
import {renderInspectionOwner,mountInspectionOwner} from './fiscal-inspection-owner.js';
import {renderTaxProcessShell,mountTaxProcess} from './tax-process.js';
import {renderLicenseTerms,mountLicenseTerms} from './pronto-license-terms.js';
import {SAMPLE_TYPES,sampleDocumentPDF,samplePrintHTML} from './fiscal-document-samples.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const TAX_ROLES=Object.freeze(['owner','manager','finance']);
export const TAX_FIELDS=Object.freeze([['company','Denominação social / nome do contribuinte',120],['nuit','NUIT (9 dígitos)',9],['address','Sede fiscal',220],['office','Direcção da Área Fiscal / UGC competente',120],['representative','Nome do representante legal',120],['position','Qualidade do representante',80],['responsible','Responsável pela administração do sistema informático',120],['place','Local',80],['date','Data do requerimento',10]]);
export function normalizeTaxRequest(input){
 const v=Object.fromEntries(TAX_FIELDS.map(([key,,max])=>{
  const value=String(input?.[key]??'').trim();
  if(!value||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw Error('tax_fields_invalid');
  return [key,value];
 }));
 if(!/^\d{9}$/.test(v.nuit))throw Error('tax_nuit_invalid');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||!Number.isFinite(Date.parse(v.date))||new Date(v.date).toISOString().slice(0,10)!==v.date)throw Error('tax_date_invalid');
 return v;
}
export function taxRequestDocument(input,blank=false){
 const v=blank?Object.fromEntries(TAX_FIELDS.map(([key])=>[key,key==='date'?'____/____/________':'________________________'])):normalizeTaxRequest(input);
 return {title:'REQUERIMENTO',paragraphs:[
 {text:'À Direcção-Geral de Impostos',bold:true},v.office,
 'Assunto: Pedido de autorização de utilização de programa informático de facturação.',
 'O contribuinte '+v.company+', com sede fiscal em '+v.address+', titular do NUIT '+v.nuit+', representado por '+v.representative+', na qualidade de '+v.position+', vem solicitar autorização para utilizar o software de facturação Pronto POS, desenvolvido pela Ubuntu Service, Lda., na emissão de facturas e documentos equivalentes.',
 'Junta-se a memória descritiva do Pronto POS ao pedido de autorização de utilização pelo contribuinte, nos termos do Despacho de 22 de Dezembro de 2011, publicado no Boletim da República de 29 de Fevereiro de 2012, I Série, n.º 9, quando aplicável.',
 'O responsável pela administração do sistema informático é '+v.responsible+'.',
 'Pede deferimento.',v.place+', '+(blank?v.date:v.date.split('-').reverse().join('/'))+'.',{text:v.representative,bold:true}],signature:true};
}
function requestPanel(values){
 const fields=TAX_FIELDS.map(([key,label,max])=>{
  const attrs=key==='date'?' type="date"':key==='nuit'?' inputmode="numeric" pattern="[0-9]{9}"':'';
  return `<label>${esc(label)}<input name="${key}" required maxlength="${max}" value="${esc(values[key]||'')}"${attrs}></label>`;
 }).join('');
 return `<section class="shop-box">
  <div class="tax-heading"><div><h3>Pedido de autorização do contribuinte</h3>
   <p>Preencha todos os campos. Os dados não são guardados nem enviados automaticamente à AT.</p></div>
   <button type="button" data-tax-action="blank">Modelo em branco (PDF)</button></div>
  <form class="shop-form" data-tax-request autocomplete="off">
   ${fields}
   <div class="tax-actions">
    <button type="submit" class="shop-submit">Descarregar requerimento (PDF)</button>
    <button type="button" data-tax-action="preview" aria-controls="tax-preview">Pré-visualizar</button>
   </div>
  </form>
  <article id="tax-preview" tabindex="-1" aria-label="Pré-visualização do requerimento" data-tax-preview hidden></article>
 </section>
 <section class="shop-box" data-tax-dossier>
  <h3>Dossier completo</h3>
  <p>O ficheiro ZIP reúne 10 PDFs com o requerimento, a memória descritiva, dois manuais e seis exemplares comerciais. Inclui o índice e as revisões.</p>
  <div class="tax-actions">
   <button type="button" data-tax-action="dossier">Descarregar dossier preenchido (ZIP)</button>
   <button type="button" data-tax-action="dossier-blank">Com requerimento em branco (ZIP)</button>
  </div>
  <p role="status" aria-live="polite" data-tax-dossier-status></p>
 </section>`;
}

function documentsPanel(){
 const manuals=[['memory','Memória descritiva'],['general','Manual técnico e funcional'],['fiscal','Manual de procedimentos fiscais']];
 return `<section class="shop-box"><h3>Documentação do software</h3>
  <p>Consulte ou descarregue a memória descritiva e os manuais de utilização do Pronto POS.</p>
  <ul class="tax-files">${manuals.map(([id,title])=>`<li><span>${title}</span>
    <button type="button" data-tax-action="${id}" aria-label="Descarregar PDF de ${title}">Descarregar PDF</button></li>`).join('')}
  </ul></section>
 <section class="shop-box"><h3>Exemplares comerciais</h3>
  <p>Modelos A4 com dados fictícios, sem validade fiscal.</p>
  <ul class="tax-files">${SAMPLE_TYPES.map(([id,title])=>`<li><span>${esc(title)}</span><div class="tax-actions">
   <button type="button" class="ui-ghost" data-tax-action="sample-preview" data-tax-sample="${esc(id)}" aria-label="Pré-visualizar ${esc(title)}">Pré-visualizar</button>
   <button type="button" data-tax-action="sample-pdf" data-tax-sample="${esc(id)}" aria-label="Descarregar PDF de ${esc(title)}">Descarregar PDF</button>
  </div></li>`).join('')}</ul>
 </section>${renderLicenseTerms()}`;
}

export function fiscalGuide({grant,branding,fiscal,today,branchId},compact=false){
 if(grant.role!=='owner')return '';
 const identity=/^(?!000000000)[0-9]{9}$/.test(branding?.nuit||'')&&branding?.address?.trim();
 const configured=fiscal?.settings?.taxRegime;
 const active=fiscal?.workbench?.issuance_enabled===true&&fiscal?.series?.some(s=>
  s.status==='active'&&['FT','FR'].includes(s.document_type)&&Number(s.fiscal_year)===Number(today?.slice(0,4))&&(!s.branch_id||s.branch_id===branchId));
 if(compact&&identity&&configured&&active)return '';
 const action=(title,help,button,attr)=>'<section class="tax-heading fiscal-next"><div><h3>'+title+'</h3><p>'+help+'</p></div>'+
  '<button type="button" '+attr+'>'+button+'</button></section>';
 if(!identity)return action('Identificação fiscal pendente','Confirme o nome, o NUIT e a sede da empresa.','Completar dados','data-fiscal-step="personalizacao"');
 if(!configured)return action('Configuração fiscal pendente','Escolha o enquadramento e a data de início das regras.','Configurar regime','data-fiscal-step="fiscal"');
 if(compact)return action('Processo fiscal','Consulte o pedido da empresa e a situação da emissão.','Ver processo','data-shop-view="tax_authority"');
 if(active)return action('Emissão fiscal activa','Existe uma série de factura ou factura-recibo activa para esta filial e exercício. Confirme a série de cada documento.','Ver séries','data-fiscal-step="fiscal"');
 return action('Regime configurado',fiscal?.workbench&&!fiscal.seriesError?'A emissão de facturas requer autorização e uma série activa para esta filial e exercício.':'Não foi possível confirmar o estado da emissão.','Consultar séries','data-fiscal-step="fiscal"');
}

export function renderTaxAuthority({grant,branding,today,fiscal,branchId}){
 if(!TAX_ROLES.includes(grant?.role))return '';
 const values={company:branding?.displayName||grant.name||'',nuit:branding?.nuit||'',address:branding?.address||'',date:today||''};
 const summary=`<div class="shop-box tax-summary">
  ${fiscalGuide({grant,branding,today,fiscal,branchId})}
  ${grant.id?renderTaxProcessShell(grant.id):''}
  <section class="tax-guide">
   <p data-prepared hidden role="status"></p>
   <div class="tax-heading"><h3>Autorização de utilização pela empresa</h3>
    <button type="button" data-tax-open="request">Preparar requerimento ${icon('forward')}</button></div>
   <ol>
    <li><strong>Confirme os dados fiscais</strong><span>Confira a denominação da empresa, o NUIT e a sede fiscal.</span></li>
    <li><strong>Confirme se precisa de requerimento</strong><span>Verifique com a repartição competente se o pedido se aplica à sua empresa.</span></li>
    <li><strong>Prepare o dossier</strong><span>Imprima, assine e carimbe o requerimento. Junte a memória descritiva publicada.</span></li>
    <li><strong>Entregue na repartição competente</strong><span>Guarde o comprovativo de entrega e a resposta da AT no processo fiscal da empresa.</span></li>
   </ol>
  </section>
  <p class="tax-notice">${icon('info')}<span>A entrega do pedido à AT é feita pelo contribuinte. O arquivo dos comprovativos não activa a emissão fiscal.</span></p>
 </div>`;
 const tabs=[['summary','Resumo',summary],['request','Requerimento',requestPanel(values)],['documents','Documentos',documentsPanel()]];
 if(grant.id&&grant.role==='owner')tabs.push(['inspection','Fiscalização',renderInspectionOwner()]);
 return `<section class="tax-workspace" data-tax-authority>
  <div role="tablist" aria-label="Processo fiscal">${tabs.map(([key,title],i)=>
   `<button type="button" role="tab" id="tax-tab-${key}" data-tax-tab="${key}" aria-controls="tax-panel-${key}" aria-selected="${i===0}" tabindex="${i===0?0:-1}">${title}</button>`).join('')}</div>
  <p role="status" aria-live="polite" data-tax-status></p>
  ${tabs.map(([key,,content],i)=>`<div role="tabpanel" id="tax-panel-${key}" aria-labelledby="tax-tab-${key}"${i?' hidden':''}>${content}</div>`).join('')}
 </section>`;
}

function mountTaxTabs(panel,current){
 const tabs=[...panel.querySelectorAll('[data-tax-tab]')];
 const activate=tab=>{
  if(!tab||!current())return;
  for(const item of tabs){
   const active=item===tab;
   item.setAttribute('aria-selected',String(active));
   item.tabIndex=active?0:-1;
   panel.querySelector('#'+item.getAttribute('aria-controls')).hidden=!active;
  }
  panel.querySelector('[data-tax-status]').textContent='';
  tab.focus();
 };
 for(const [index,tab] of tabs.entries()){
  tab.addEventListener('click',()=>activate(tab));
  tab.addEventListener('keydown',event=>{
   const next={Home:0,End:tabs.length-1,ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+tabs.length-1)%tabs.length}[event.key];
   if(next===undefined)return;
   event.preventDefault();activate(tabs[next]);
  });
 }
 for(const button of panel.querySelectorAll('[data-tax-open]')){
  button.addEventListener('click',()=>activate(tabs.find(tab=>tab.dataset.taxTab===button.dataset.taxOpen)));
 }
}
export function mountTaxAuthority(root,{client,isCurrent,business}){
 const panel=root.querySelector('[data-tax-authority]');if(!panel)return;
 mountTaxProcess(panel.querySelector('[data-tax-process]'),{client,business,isCurrent,auto:typeof client.taxProcessRead==='function'});
 mountInspectionOwner(panel.querySelector('[data-inspection-owner]'),{client,business,isCurrent});
 mountLicenseTerms(panel,{isCurrent:()=>isCurrent()&&!client.isScreenLocked?.()});
 const form=panel.querySelector('[data-tax-request]'),status=panel.querySelector('[data-tax-status]'),preview=panel.querySelector('[data-tax-preview]');
 const current=()=>panel.isConnected&&isCurrent()&&!client.isScreenLocked?.();
 mountTaxTabs(panel,current);
 const read=()=>Object.fromEntries(new FormData(form));
 let dossierBusy=false,formRevision=0;
 const dossierStatus=panel.querySelector('[data-tax-dossier-status]');
 const dossierMessage=s=>{if(current())dossierStatus.textContent=s;};
 const message=s=>{if(current())status.textContent=s;};
 const prepared=()=>{
  const note=panel.querySelector('[data-prepared]');
  note.hidden=false;
  note.textContent='Requerimento preparado nesta sessão. Confirme os dados, assine e guarde o comprovativo se fizer a entrega.';
 };
 const exportPDF=(doc,name)=>{if(current()){downloadDocumentPDF(textDocumentPDF(doc),name);message('PDF preparado.');}};
 const fail=e=>message(e?.message==='pdf_unsupported_character'?'O documento contém caracteres não suportados. Contacte o apoio.':'Não foi possível preparar o documento. Confirme os dados e a ligação.');
 form.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation();if(!current()||!form.reportValidity())return;try{exportPDF(taxRequestDocument(read()),'pronto-pos-requerimento.pdf');prepared();}catch(err){fail(err);}});
 form.addEventListener('input',()=>{formRevision++;panel.querySelector('[data-prepared]').hidden=true;preview.hidden=true;preview.textContent='';});
 panel.addEventListener('click',async e=>{
  const button=e.target.closest('[data-tax-action]');if(!button||!current()||button.disabled)return;
  e.stopPropagation();const action=button.dataset.taxAction;
  try{
   if(action==='preview'){if(!form.reportValidity())return;const d=taxRequestDocument(read());preview.textContent=[d.title,...d.paragraphs.map(p=>typeof p==='string'?p:p.text),'________________________________','Assinatura e carimbo'].join('\n\n');preview.hidden=false;preview.focus();return;}
   if(action==='dossier'||action==='dossier-blank'){
    if(dossierBusy)return;
    const blank=action==='dossier-blank';
    if(!blank&&!form.reportValidity())return;
    const requestDocument=taxRequestDocument(blank?{}:read(),blank),revision=formRevision;
    const buttons=[...panel.querySelectorAll('[data-tax-dossier] button')];
    dossierBusy=true;buttons.forEach(b=>b.disabled=true);
    dossierMessage('A consultar a memória e os manuais publicados…');
    try{
     const [memory,manuals]=await Promise.all([client.softwareMemory(),client.softwareManual()]);
     if(!current())return;
     if(!blank&&formRevision!==revision){dossierMessage('Os dados do requerimento foram alterados. Inicie novamente a preparação.');return;}
     const bytes=buildTaxDossier({requestDocument,memory,manuals,blank});
     if(!current())return;
     downloadTaxDossier(bytes,blank);if(!blank)prepared();
     dossierMessage('Dossier preparado: 10 PDFs. Verifique os documentos antes da entrega.');
    }catch(err){
     dossierMessage(err?.message==='pdf_unsupported_character'?'O dossier contém caracteres não suportados. Contacte o apoio. Nenhum ficheiro parcial foi descarregado.':'Não foi possível preparar todos os documentos. Confirme a ligação e as revisões publicadas. Nenhum dossier parcial foi descarregado.');
    }finally{
     dossierBusy=false;if(current())buttons.forEach(b=>b.disabled=false);
    }
    return;
   }
   if(action==='sample-pdf'){
    const type=button.dataset.taxSample;
    downloadDocumentPDF(sampleDocumentPDF(type),'pronto-pos-exemplar-'+type.toLowerCase()+'.pdf');
    message('Exemplar preparado. Não tem validade fiscal.');return;
   }
   if(action==='sample-preview'){
    const html=samplePrintHTML(button.dataset.taxSample);
    const win=window.open('','_blank');if(!win){message('Permita a abertura de janelas para pré-visualizar.');return;}
    win.opener=null;win.document.write(html);win.document.close();return;
   }
   if(action==='blank'){exportPDF(taxRequestDocument({},true),'pronto-pos-requerimento-em-branco.pdf');return;}
   button.disabled=true;message('A preparar o PDF…');
   if(action==='memory'){
    const r=normalizeSoftwareMemory(await client.softwareMemory());
    if(current())exportPDF(memoryDocument(r),'pronto-pos-memoria-descritiva-r'+r.revision+'.pdf');
   }else if(['general','fiscal'].includes(action)){
    const chapters=await client.softwareManual();
    if(!current())return;
    exportPDF(taxManualDocument(chapters,action),'pronto-pos-manual-'+action+'.pdf');
   }
  }catch(err){fail(err);}finally{if(current())button.disabled=false;}
 });
}
