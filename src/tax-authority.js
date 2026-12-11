// Preparation only; never grants fiscal authorization or sends information to the AT.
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
 'Para apreciação do pedido, junta-se a memória descritiva do programa. Solicita-se a análise nos termos da legislação aplicável, incluindo o Despacho de 22 de Dezembro de 2011, publicado no Boletim da República de 29 de Fevereiro de 2012, I Série, n.º 9, quando aplicável.',
 'O responsável pela administração do sistema informático é '+v.responsible+'.',
 'Pede deferimento.',v.place+', '+(blank?v.date:v.date.split('-').reverse().join('/'))+'.',{text:v.representative,bold:true}],signature:true};
}
export function renderTaxAuthority({grant,branding,today}){
 if(!TAX_ROLES.includes(grant?.role))return '';
 const values={company:grant.name||'',nuit:branding?.nuit||'',address:branding?.address||'',date:today||''};
 return '<section class="shop-box" data-tax-authority><h2>Autoridade Tributária</h2><p class="shop-help">Prepare o pedido de autorização de utilização do Pronto POS. Os documentos não comprovam aprovação do software ou do contribuinte. A emissão oficial permanece sujeita aos controlos fiscais existentes.</p>'+
 (grant.id?renderTaxProcessShell(grant.id):'')+
 (grant.id&&grant.role==='owner'?renderInspectionOwner():'')+
 '<div class="shop-box"><h3>Requerimento de autorização</h3><p>Confirme os dados legais e fiscais, descarregue o PDF, imprima, assine e carimbe.</p>'+
 '<form class="shop-form" data-tax-request autocomplete="off">'+TAX_FIELDS.map(([key,label,max])=>'<label>'+esc(label)+'<input name="'+key+'" required maxlength="'+max+'" value="'+esc(values[key]||'')+'"'+(key==='date'?' type="date"':key==='nuit'?' inputmode="numeric" pattern="[0-9]{9}"':'')+'></label>').join('')+
 '<p class="shop-help">Os dados não são enviados à AT nem guardados automaticamente. Confirme a repartição competente antes da entrega.</p><button type="button" class="secondary" data-tax-action="preview">Pré-visualizar requerimento</button><button type="submit" class="shop-submit">Descarregar requerimento preenchido (PDF)</button><button type="button" data-tax-action="blank">Descarregar modelo em branco (PDF)</button></form><article data-tax-preview hidden style="white-space:pre-wrap;border:1px solid #65736b;padding:24px;font:12pt Times New Roman,serif;line-height:1.5"></article></div>'+
 '<section class="shop-box" data-tax-dossier><h3>Dossier completo da Autoridade Tributária</h3><p class="shop-help">Um ficheiro ZIP com 10 PDFs: requerimento, memória publicada, dois manuais e seis exemplares demonstrativos. Inclui índice e revisões dos documentos. Confirme os dados do formulário acima para o dossier preenchido.</p><button type="button" class="shop-submit" data-tax-action="dossier">Descarregar dossier completo (.ZIP)</button><button type="button" class="secondary" data-tax-action="dossier-blank">Descarregar dossier com requerimento em branco (.ZIP)</button><p role="status" aria-live="polite" data-tax-dossier-status></p></section>'+
 '<div class="shop-box"><h3>Documentação do software</h3><p>Consulte as revisões publicadas pela Ubuntu Service. Não equivalem a certificação.</p><button type="button" data-tax-action="memory">Descarregar memória descritiva (PDF)</button><button type="button" data-tax-action="general">Manual técnico e funcional (PDF)</button><button type="button" data-tax-action="fiscal">Manual de procedimentos fiscais (PDF)</button></div>'+
 '<div class="shop-box"><h3>Exemplares de documentos comerciais</h3><p class="shop-help">Modelos ilustrativos com dados fictícios, sem validade fiscal. A pré-visualização abre o modelo de impressão do sistema; o PDF é descarregado directamente com o padrão A4.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">'+SAMPLE_TYPES.map(([id,title])=>'<section class="shop-box" style="margin:0"><h4>'+esc(title)+'</h4><p>SEM VALIDADE FISCAL</p><button type="button" data-tax-action="sample-preview" data-tax-sample="'+esc(id)+'">Pré-visualizar</button><button type="button" data-tax-action="sample-pdf" data-tax-sample="'+esc(id)+'">Descarregar PDF</button></section>').join('')+'</div></div>'+
 renderLicenseTerms()+
 '<div class="shop-box"><h3>Como apresentar o pedido</h3><ol><li>Confirme os dados fiscais e a situação de aprovação do software.</li><li>Descarregue e assine o requerimento; junte a memória descritiva publicada.</li><li>Apresente o dossier junto da repartição competente.</li><li>Conserve o comprovativo e aguarde a decisão formal.</li></ol><p>O Pronto POS não submete o pedido automaticamente.</p></div><p role="status" aria-live="polite" data-tax-status></p></section>';
}
export function mountTaxAuthority(root,{client,isCurrent,business}){
 const panel=root.querySelector('[data-tax-authority]');if(!panel)return;
 mountTaxProcess(panel.querySelector('[data-tax-process]'),{client,business,isCurrent});
 mountInspectionOwner(panel.querySelector('[data-inspection-owner]'),{client,business,isCurrent});
 mountLicenseTerms(panel,{isCurrent:()=>isCurrent()&&!client.isScreenLocked?.()});
 const form=panel.querySelector('[data-tax-request]'),status=panel.querySelector('[data-tax-status]'),preview=panel.querySelector('[data-tax-preview]');
 const current=()=>panel.isConnected&&isCurrent()&&!client.isScreenLocked?.();
 const read=()=>Object.fromEntries(new FormData(form));
 let dossierBusy=false,formRevision=0;
 const dossierStatus=panel.querySelector('[data-tax-dossier-status]');
 const dossierMessage=s=>{if(current())dossierStatus.textContent=s;};
 const message=s=>{if(current())status.textContent=s;};
 const exportPDF=(doc,name)=>{if(current()){downloadDocumentPDF(textDocumentPDF(doc),name);message('Documento preparado. Confirme os dados antes da entrega.');}};
 const fail=e=>message(e?.message==='pdf_unsupported_character'?'O documento contém caracteres não suportados. Contacte o apoio.':'Não foi possível preparar o documento. Confirme os dados e a ligação.');
 form.addEventListener('submit',e=>{e.preventDefault();e.stopPropagation();if(!current()||!form.reportValidity())return;try{exportPDF(taxRequestDocument(read()),'pronto-pos-requerimento.pdf');}catch(err){fail(err);}});
 form.addEventListener('input',()=>{formRevision++;preview.hidden=true;preview.textContent='';});
 panel.addEventListener('click',async e=>{
  const button=e.target.closest('[data-tax-action]');if(!button||!current()||button.disabled)return;
  e.stopPropagation();const action=button.dataset.taxAction;
  try{
   if(action==='preview'){if(!form.reportValidity())return;const d=taxRequestDocument(read());preview.textContent=[d.title,...d.paragraphs.map(p=>typeof p==='string'?p:p.text),'________________________________','Assinatura e carimbo'].join('\n\n');preview.hidden=false;return;}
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
     downloadTaxDossier(bytes,blank);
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
   button.disabled=true;message('A preparar o documento publicado…');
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
