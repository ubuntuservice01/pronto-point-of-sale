// Assemble the authorized published documentation locally. No fiscal mutations.
import {buildZIP} from './pronto-zip.js';
import {textDocumentPDF} from './pronto-formal-pdf.js';
import {normalizeSoftwareMemory} from './software-memory.js';
import {memoryDocument} from './software-memory-format.js';
import {normalizeManualList,manualCollection} from './software-manual.js';
import {SAMPLE_TYPES,sampleDocumentPDF} from './fiscal-document-samples.js';
const filenames=Object.freeze({
 FT:'05-Factura.pdf',FR:'06-Factura-recibo.pdf',RC:'07-Recibo.pdf',
 NC:'08-Nota-de-credito.pdf',ND:'09-Nota-de-debito.pdf',COMPRA:'10-Documento-de-compra.pdf'
});
export function taxManualDocument(chapters,kind){
 const collection=manualCollection(normalizeManualList(chapters),kind);
 if(!collection.length)throw Error('manual_unavailable');
 return {title:kind==='general'?'Manual técnico e funcional':'Manual de procedimentos fiscais e contabilísticos',
 subtitle:'Pronto POS | Ubuntu Service, Lda.',
 paragraphs:collection.flatMap(c=>[{text:c.title,bold:true},'Revisão '+c.revision,c.body])};
}
export function buildTaxDossier({requestDocument,memory,manuals,blank=false}){
 const r=normalizeSoftwareMemory(memory);
 if(r.revision!==r.published_revision||!r.body.trim()||!r.title.trim())throw Error('memory_unavailable');
 const chapters=normalizeManualList(manuals);
 if(chapters.some(c=>!c.title.trim()||!c.body.trim()))throw Error('manual_unavailable');
 // Require both manual collections. Build the entire archive before download.
 const general=taxManualDocument(chapters,'general'),fiscal=taxManualDocument(chapters,'fiscal');
 if(requestDocument?.title!=='REQUERIMENTO'||requestDocument.signature!==true||!requestDocument.paragraphs?.length)throw Error('request_unavailable');
 const entries=[
  ['01-Requerimento'+(blank?'-em-branco':'-preenchido')+'.pdf',textDocumentPDF(requestDocument)],
  ['02-Memoria-descritiva-r'+r.revision+'.pdf',textDocumentPDF(memoryDocument(r))],
  ['03-Manual-tecnico-e-funcional.pdf',textDocumentPDF(general)],
  ['04-Manual-de-procedimentos-fiscais.pdf',textDocumentPDF(fiscal)],
  ...SAMPLE_TYPES.map(([id])=>['Exemplares/'+filenames[id],sampleDocumentPDF(id)])
 ];
 const readme=[
  'DOSSIER DA AUTORIDADE TRIBUTÁRIA — PRONTO POS','Ubuntu Service, Lda.','',
  'Conteúdo: 10 PDFs para organização e apreciação; não constitui autorização ou certificação fiscal.',
  'Requerimento: '+(blank?'em branco, preencher antes de assinar.':'preenchido com os dados confirmados no formulário.'),
  'Verifique os dados, imprima, assine e carimbe. Confirme a documentação exigida com a repartição competente.',
  'Memória descritiva: revisão publicada '+r.revision+' ('+r.created_at+').',
  'Revisões publicadas dos capítulos:',...chapters.map(c=>c.chapter_key+' — revisão '+c.revision),'',
  'Os seis exemplares são fictícios e SEM VALIDADE FISCAL. Não são documentos fiscais emitidos.',
  'A inclusão de um documento não significa que a AT exija a sua entrega.',
  'O Pronto POS não enviou este dossier à AT. Guarde-o em local seguro.',
  '', 'Ficheiros:',...entries.map(([name])=>name)
 ].join('\n');
 entries.push(['00-LEIA-ME.txt',readme]);
 return buildZIP(entries);
}
export function downloadTaxDossier(bytes,blank=false){
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),a=document.createElement('a');
 try{a.href=url;a.download='pronto-pos-dossier-at'+(blank?'-em-branco':'')+'.zip';document.body.append(a);a.click();}
 finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
