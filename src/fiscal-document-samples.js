// Deterministic, synthetic examples. No API, real tenant data, fiscal numbering or writes.
import {fiscalDocumentPrintHTML} from './supabase-fiscal-ui.js';
import {brandedDocumentHTML} from './supabase-document-branding.js';
import {textDocumentPDF} from './pronto-formal-pdf.js';
export const SAMPLE_TYPES=Object.freeze([['FT','Factura'],['FR','Factura-recibo'],['RC','Recibo'],['NC','Nota de crédito'],['ND','Nota de débito'],['COMPRA','Documento de compra']].map(Object.freeze));
const labels=new Map(SAMPLE_TYPES);
const money=n=>new Intl.NumberFormat('pt-MZ',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:true}).format(n/100)+' MT';
const amount=n=>money(n).replace(/ MT$/,'');
const qty=n=>String(n);
const line=(description,quantity,unit,rate=1600)=>{
 const net=quantity*unit,vat=Math.round(net*rate/10000);
 return {description,qty:quantity,unit_price_cents:unit,unit_net_price_cents:unit,discount_cents:0,net_cents:net,rate_bps:rate,vat_cents:vat,total_cents:net+vat};
};
const demoSeller=()=>({name:'Empresa Demonstração, Lda. (fictícia)',nuit:'NÃO REAL — EXEMPLO',address:'Lichinga, Niassa (exemplo)',branch:'Balcão principal'});
const demoBuyer=()=>({name:'Cliente Demonstração (fictício)',nuit:'NÃO REAL — EXEMPLO',address:'Niassa (exemplo)'});
const demoSupplier=()=>({name:'Fornecedor Demonstração, Lda. (fictício)',nuit:'NÃO REAL — EXEMPLO',address:'Niassa (exemplo)'});
const invoiceLines=()=>[line('Produto A',2,50000),line('Produto B',1,25000),line('Produto C',1,10000)];
const total=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
export function sampleDocument(type){
 if(!labels.has(type))throw Error('unknown_sample_type');
 const receipt=type==='RC',note=['NC','ND'].includes(type),purchase=type==='COMPRA';
 const rows=receipt?[{description:'Liquidação integral da factura FT DEMO/0001',qty:1,discount_cents:0,net_cents:156600,vat_cents:0,rate_bps:0,total_cents:156600}]:
 type==='NC'?[line('Devolução de uma unidade do Produto A',1,50000)]:
 type==='ND'?[line('Rectificação adicional do preço do Produto B',1,5000)]:
 purchase?[line('Mercadoria para revenda A',3,30000),line('Mercadoria para revenda B',2,15000)]:invoiceLines();
 const net=total(rows,'net_cents'),vat=total(rows,'vat_cents'),gross=total(rows,'total_cents');
 return {
  document_type:type,preview:true,demonstrative:true,example_reference:type+' DEMO/0001',
  document_date:'2026-12-10',currency:'MZN',
  seller_snapshot:purchase?demoSupplier():demoSeller(),
  customer_snapshot:purchase?demoSeller():demoBuyer(),
  lines_snapshot:rows,net_cents:net,vat_cents:vat,total_cents:gross,
  ...(receipt||note?{original_document_number:'FT DEMO/0001'}:{}),
  ...(note?{correction_reason:type==='NC'?'Devolução parcial de mercadoria':'Correcção de valor da factura original'}:{}),
  payment_snapshot:{method:type==='FT'||purchase?'credit':receipt||type==='FR'?'cash':undefined,amount_cents:receipt||type==='FR'?gross:0,
   ...(receipt?{paid_at:'2026-12-10',settlement_only:true}:{}),...(receipt||note?{original_document_number:'FT DEMO/0001'}:{}),...(!receipt&&!purchase?{tax_regime:'vat_registered'}:{})}
 };
}
const cells=(d,l)=>{
 const receipt=d.document_type==='RC';
 return [l.description,qty(l.qty),receipt?'—':amount(l.unit_net_price_cents),receipt?'—':amount(l.discount_cents),receipt?'—':amount(l.net_cents),receipt?'—':(l.rate_bps/100)+'%',receipt?'—':amount(l.vat_cents),amount(l.total_cents)];
};
const columns=['Descrição','Qtd.','P. unit.','Desc.','Base','Taxa','IVA','Total'];
const widths=[.255,.065,.12,.085,.125,.07,.12,.16];
const lineRows=d=>d.lines_snapshot.map(l=>cells(d,l));
const emptyRows=d=>Array.from({length:Math.max(0,6-d.lines_snapshot.length)},()=>Array(columns.length).fill(''));
function summary(d){
 const receipt=d.document_type==='RC',note=['NC','ND'].includes(d.document_type),purchase=d.document_type==='COMPRA';
 return [
  ...(!receipt?[['Total sem IVA',money(d.net_cents)],['IVA (exemplo a 16%)',money(d.vat_cents)]]:[]),
  [receipt?'Total liquidado':note?'Total a rectificar':purchase?'Total da compra':'Total',money(d.total_cents)],
  ...(!note?[['Pagamento',d.payment_snapshot.method==='cash'?'Numerário':'Crédito'],['Valor pago',money(d.payment_snapshot.amount_cents)],['Saldo por liquidar',money(d.total_cents-d.payment_snapshot.amount_cents)]]:[])
 ];
}
const parties=d=>[
 [d.seller_snapshot.name,d.customer_snapshot.name],
 ['NUIT: '+d.seller_snapshot.nuit,'NUIT: '+d.customer_snapshot.nuit],
 [d.seller_snapshot.address,d.customer_snapshot.address]
];
export function samplePDFModel(type){
 const d=sampleDocument(type),receipt=type==='RC',note=['NC','ND'].includes(type),purchase=type==='COMPRA';
 const paragraphs=[
  'Referência ilustrativa: '+d.example_reference+' | 10/12/2026 | Valores em MT',
  {table:{columns:purchase?['Fornecedor','Comprador']:['Emitente','Adquirente'],widths:[.5,.5],rows:parties(d)}},
  ...(receipt||note?['Documento de origem: '+d.original_document_number]:[]),
  ...(note?['Motivo: '+d.correction_reason]:[]),
  {table:{columns,widths,rows:[...lineRows(d),...emptyRows(d)]}},
  {table:{columns:['Resumo','Montante / situação'],widths:[.62,.38],rows:summary(d)}},
  ...(receipt?['Liquidação de factura anterior; não representa nova venda nem novo IVA.']:[]),
  ...(note?['Rectificação do documento original; não constitui pagamento ou reembolso.']:[]),
  ...(purchase?['Modelo ilustrativo de registo comercial de compra. Não é factura do fornecedor nem prova de dedução de IVA.']:[]),
  ['FT','FR','NC','ND'].includes(type)?'Menção prevista: Processada por computador — Pronto POS.':'Pronto POS — Ubuntu Service, Lda. | Dados inteiramente fictícios.'
 ];
 return {title:labels.get(type).toUpperCase(),subtitle:'EXEMPLAR DEMONSTRATIVO — SEM VALIDADE FISCAL',paragraphs,compact:true,watermark:'SEM VALIDADE FISCAL'};
}
export const sampleDocumentPDF=type=>textDocumentPDF(samplePDFModel(type));
export function samplePrintHTML(type){
 const d=sampleDocument(type);
 if(type!=='COMPRA')return fiscalDocumentPrintHTML(d);
 return brandedDocumentHTML({branding:{displayName:d.seller_snapshot.name,address:d.seller_snapshot.address,primaryColor:'#087F68',secondaryColor:'#173F32'},
 title:'Documento de compra — SEM VALIDADE FISCAL',subtitle:'Exemplar demonstrativo de registo comercial. Dados fictícios. Valores em MT.',
 meta:[['Referência ilustrativa',d.example_reference],['Data da operação',d.document_date],['Fornecedor',d.seller_snapshot.name],['NUIT do fornecedor',d.seller_snapshot.nuit],['Comprador',d.customer_snapshot.name],['NUIT do comprador',d.customer_snapshot.nuit]],
 sections:[{title:'Artigos adquiridos',columns,rows:[...lineRows(d),...emptyRows(d)]}],summary:summary(d),
 scopeNote:'Modelo ilustrativo. Não é factura do fornecedor, documento emitido ou prova de dedução de IVA. Pronto POS — Ubuntu Service, Lda.'});
}
