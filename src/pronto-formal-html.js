// Institutional A4 print view for the same model used by the direct PDF exporter.
import {FORMAL_PRINT_CSS,PRINT_BUTTON} from './pronto-document-format.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=value=>esc(value).replace(/\n/g,'<br>');
function coverHTML(cover){
 if(!cover)return '';
 const details=[['Referência',cover.reference],['Revisão',cover.revision],['Data',cover.date]].filter(([,value])=>value);
 return '<section class="formal-cover">'+
  '<header><p class="formal-cover-org">'+text(cover.organisation||'Ubuntu Service, Lda.')+'</p>'+
  (cover.product?'<p class="formal-cover-product">'+text(cover.product)+'</p>':'')+'</header>'+
  '<div class="formal-cover-main"><p class="formal-cover-kicker">Documentação institucional</p>'+
  '<h1>'+text(cover.title)+'</h1>'+(cover.subtitle?'<p class="formal-cover-subtitle">'+text(cover.subtitle)+'</p>':'')+
  (cover.recipient?'<p class="formal-cover-recipient">'+text(cover.recipient)+'</p>':'')+'</div>'+
  (details.length?'<dl class="formal-cover-details">'+details.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+text(value)+'</dd></div>').join('')+'</dl>':'')+
  (cover.notice?'<p class="formal-cover-notice">'+text(cover.notice)+'</p>':'')+'</section>';
}
function tableHTML(model){
 const columns=model.columns||[],rows=model.rows||[];
 return '<table><thead><tr>'+columns.map(column=>'<th scope="col">'+text(column)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+columns.map((_,index)=>'<td>'+text(row[index])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
export function formalDocumentHTML(doc,{printButton=true}={}){
 const body=doc.paragraphs.map(item=>{
  const p=typeof item==='string'?{text:item}:item;
  if(p.pageBreak)return '<div class="formal-page-break" aria-hidden="true"></div>';
  if(p.table)return tableHTML(p.table);
  return p.bold?'<h2>'+text(p.text)+'</h2>':'<p class="formal-paragraph">'+text(p.text)+'</p>';
 }).join('');
 return '<!doctype html><html lang="pt-MZ"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>'+esc(doc.title)+'</title><style>'+FORMAL_PRINT_CSS+'</style></head><body>'+(printButton?PRINT_BUTTON:'')+
  '<main class="formal-frame">'+coverHTML(doc.cover)+'<header class="formal-document-head"><h1>'+text(doc.title)+'</h1>'+
  (doc.subtitle?'<p class="formal-subtitle">'+text(doc.subtitle)+'</p>':'')+'</header><article>'+body+'</article>'+
  (doc.signature?'<div class="formal-signature"><span></span><p>Assinatura e carimbo</p></div>':'')+
  '<footer class="formal-footer">Ubuntu Service, Lda. · Pronto POS · Moçambique</footer></main></body></html>';
}
