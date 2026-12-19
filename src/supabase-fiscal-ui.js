import {A4_MARGIN,PAPER_CSS,PRINT_BUTTON} from './pronto-document-format.js';
import {brandedDocumentHTML} from './supabase-document-branding.js';
import {displayDay} from './ui/workspace.js';
import {vatCatalogSummary,vatCatalogRate} from './central-vat.js';
import {SOFTWARE_BUILD,softwareVersionLabel} from './software-version.js';
import {validateJournalLedger} from './fiscal-export-integrity.js';
import {esc,MONEY} from './supabase-shop-core.js';
import {financeSummary} from './supabase-reports-ui.js';
const regimes=[['vat_registered','Regime normal de IVA'],['small_taxpayer','Pequeno contribuinte'],['exempt','Isento'],['not_registered','Não registado para IVA']];
export function normalizeFiscalSnapshot(raw){
 const settings=Array.isArray(raw?.settings)?raw.settings[0]:raw?.settings;
 const rules=Array.isArray(raw?.rules)?raw.rules:[];
 return {settings:settings?{taxRegime:settings.tax_regime,pricesIncludeVat:settings.prices_include_vat===true,effectiveFrom:settings.effective_from,defaultRateBps:Number(settings.default_rate_bps)||0}:null,
  rules:rules.map(r=>({category:String(r.category||''),treatment:r.treatment,rateBps:Number(r.rate_bps)||0,exemptionReason:r.exemption_reason||''}))};
}
const seriesTypes=[['FT','Factura'],['FR','Factura-recibo'],['RC','Recibo'],['NC','Nota de crédito'],['ND','Nota de débito']];
export function renderFiscalSeries(fiscal,role='owner'){
 const year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Africa/Maputo'}).format(new Date()));
 const series=Array.isArray(fiscal?.series)?fiscal.series:[];
 const unavailable=fiscal?.seriesError||!Array.isArray(fiscal?.series);
 return '<section class="shop-box fiscal-workspace-panel" id="fiscal-series"><h3 tabindex="-1">Séries e numeração fiscal</h3><p class="shop-help">O comerciante cria séries em preparação e pode encerrá-las. A activação técnica é exclusiva do Super Admin. A numeração é atribuída pelo servidor; a emissão oficial permanece bloqueada até autorização.</p>'+
 (unavailable?'<p class="shop-help">Séries indisponíveis. Actualize os dados com ligação à Internet.</p>':
 (series.length?series.map(s=>'<div class="shop-box"><strong>'+esc(s.document_type)+' '+esc(s.series_code)+'</strong><p>Ano: '+esc(s.fiscal_year)+' | Último número: '+esc(s.last_number)+' | '+esc(({draft:'Em preparação',active:'Activa',closed:'Encerrada'})[s.status]||s.status)+'</p>'+
 (s.status==='draft'?'<p class="shop-help">Aguarda activação técnica pelo Super Admin.</p>':'')+
 (role==='owner'&&s.status!=='closed'?'<form class="shop-fiscal-series-close shop-form"><input type="hidden" name="series_id" value="'+esc(s.id)+'"><button type="submit">Encerrar série</button></form>':'')+'</div>').join(''):'<p>Ainda não existem séries.</p>')+
 (role==='owner'?'<form id="shop-fiscal-series-create" class="shop-form"><label>Documento<select name="document_type">'+seriesTypes.map(([code,label])=>'<option value="'+code+'">'+label+'</option>').join('')+'</select></label><label>Código da série<input name="series_code" required maxlength="20" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,19}" placeholder="'+year+'A"></label><label>Ano fiscal<input type="number" name="fiscal_year" required min="'+year+'" max="'+(year+1)+'" value="'+year+'"></label><button type="submit" class="shop-submit">Criar série em preparação</button></form>':''))+'</section>';
}

const fiscalLabel=type=>Object.fromEntries(seriesTypes)[type]||'Documento fiscal';
const fiscalMoney=cents=>MONEY(Number(cents||0));
const fiscalUnitNet=cents=>Number.isFinite(Number(cents))&&cents!=null?new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:6,useGrouping:'always'}).format(Number(cents)/100)+' MT':'—';
const fiscalMethod=method=>({cash:'Numerário',credit:'Crédito',mpesa:'M-Pesa',emola:'e-Mola',card:'Cartão',transfer:'Transferência',mixed:'Pagamento misto'})[method]||method||'—';
const hidden=(name,value)=>'<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';
const fiscalPairs=(title,rows)=>'<table class="fiscal-pairs"><thead><tr><th colspan="2">'+esc(title)+'</th></tr></thead><tbody>'+rows.map(([label,value])=>'<tr><th scope="row">'+esc(label)+'</th><td>'+esc(value??'—')+'</td></tr>').join('')+'</tbody></table>';
export function fiscalDocumentBody(d){
 if(!d||!Array.isArray(d.lines_snapshot))throw Error('fiscal_document_unavailable');
 const seller=d.seller_snapshot||{},customer=d.customer_snapshot||{},pay=d.payment_snapshot||{};
 const preview=d.preview===true||!d.document_number,receipt=d.document_type==='RC',note=['NC','ND'].includes(d.document_type);
 return '<article class="fiscal-document">'+
 '<div class="fiscal-head"><h2>'+esc(fiscalLabel(d.document_type))+'</h2>'+
 '<strong>'+esc(preview?'PRÉ-VISUALIZAÇÃO — SEM VALOR FISCAL':d.document_number)+'</strong></div>'+
 (preview&&d.demonstrative===true?'<p class="fiscal-example-warning"><strong>EXEMPLAR DEMONSTRATIVO — SEM VALIDADE FISCAL</strong><br>Referência ilustrativa: '+esc(d.example_reference||'—')+' · Dados fictícios</p>':'')+
 '<p>Data de emissão: '+esc(displayDay(d.document_date))+' · Moeda: '+esc(d.currency||'MZN')+'</p>'+
 (!preview?'<p>Série: '+esc(d.series_code||'—')+' · Número: '+esc(d.sequence_number||'—')+'</p>':'')+
 (pay.sale_date?'<p>Data da operação: '+esc(displayDay(pay.sale_date))+'</p>':'')+
 (pay.paid_at?'<p>Data do pagamento: '+esc(displayDay(pay.paid_at))+'</p>':'')+
 (note||receipt?'<p>Factura original: '+esc(d.original_document_number||pay.original_document_number||d.original_document_id||'—')+(note?'<br>Motivo: '+esc(d.correction_reason||''):'')+'</p>':'')+
 '<div class="fiscal-parties">'+fiscalPairs('Emitente',[
  ['Nome',seller.name||'—'],...(seller.trade_name&&seller.trade_name!==seller.name?[['Nome comercial',seller.trade_name]]:[]),
  ['NUIT',seller.nuit||'—'],['Endereço',seller.address||'—'],['Filial',seller.branch||'—'],...(seller.nib?[['NIB',seller.nib]]:[])
 ])+fiscalPairs('Adquirente',[
  ['Nome',customer.name||'—'],['NUIT',customer.nuit||'—'],['Endereço',customer.address||'—'],...(customer.state_purchase?[['Aquisição do Estado','Sim']]:[])
 ])+'</div>'+
 '<div class="table-scroll"><table class="fiscal-lines"><thead><tr><th>Descrição</th><th>Qtd.</th><th>Unit. s/ IVA</th><th>Desconto</th><th>Base s/ IVA</th><th>Taxa / IVA</th><th>Total</th></tr></thead><tbody>'+
 d.lines_snapshot.map(l=>'<tr><td>'+esc(l.description||'')+(l.exemption_reason?'<br><small>Motivo: '+esc(l.exemption_reason)+'</small>':'')+'</td><td>'+esc(l.qty)+'</td><td>'+esc(receipt?'—':fiscalUnitNet(l.unit_net_price_cents??(Number(l.qty)>0?Number(l.net_cents)/Number(l.qty):null)))+'</td><td>'+esc(l.discount_cents==null?'—':fiscalMoney(l.discount_cents))+'</td><td>'+esc(receipt?'—':fiscalMoney(l.net_cents))+'</td><td>'+(receipt?'—':esc((Number(l.rate_bps||0)/100)+'%')+'<br>'+esc(fiscalMoney(l.vat_cents)))+'</td><td>'+esc(fiscalMoney(l.total_cents))+'</td></tr>').join('')+
 (d.lines_snapshot.length<6?Array.from({length:6-d.lines_snapshot.length},()=>'<tr class="fiscal-blank" aria-hidden="true">'+Array.from({length:7},()=>'<td>&nbsp;</td>').join('')+'</tr>').join(''):'')+'</tbody></table></div>'+
 (receipt?'<p>Liquidação de factura. Não representa uma nova venda nem novo IVA.</p>':'')+
 '<div class="fiscal-settlement">'+fiscalPairs('Resumo e totais',[
  ...(!receipt?[['Total sem IVA',fiscalMoney(d.net_cents)],['IVA',fiscalMoney(d.vat_cents)],...(pay.discount_cents!=null?[['Desconto total',fiscalMoney(pay.discount_cents)]]:[]),...(pay.tax_regime?[['Regime fiscal',Object.fromEntries(regimes)[pay.tax_regime]||pay.tax_regime]]:[])]:[]),
  [note?'Total a rectificar':'Total',fiscalMoney(d.total_cents)]
 ])+
 (note?'<p>Rectificação fiscal; não constitui por si só um pagamento ou reembolso.</p>':fiscalPairs('Pagamento',[['Método',fiscalMethod(pay.method)],['Valor',fiscalMoney(pay.amount_cents)]]))+'</div>'+
 (['FT','FR','NC','ND'].includes(d.document_type)?'<p class="fiscal-processing-mention">'+(preview?'Menção prevista: ':'')+'Processada por computador — Pronto POS.</p>':'')+
 (preview?'<p>Documento de preparação. Não constitui factura ou recibo emitido.</p>':'')+'</article>';
}
const fiscalPrintCSS=`
.fiscal-document{font-size:9.5pt}
.fiscal-head{display:flex;gap:12px;justify-content:space-between;align-items:center;border-top:3px solid var(--brand);padding:12px 0;break-after:avoid}
.fiscal-head h2{font-size:18pt;letter-spacing:-.4pt}
.fiscal-head strong{max-width:60%;text-align:right;color:#194539;overflow-wrap:anywhere}
.fiscal-document p{margin:4px 0;color:#3b4d48}
.fiscal-document .fiscal-example-warning{padding:6px 10px;border:1px solid #9b854f;color:#634c1e;background:#fbf6eb;break-inside:avoid}
.fiscal-parties,.fiscal-settlement{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:12px 0;align-items:start;break-inside:avoid}
.fiscal-pairs{font-size:9pt;line-height:1.3;table-layout:auto}
.fiscal-pairs th,.fiscal-pairs td{padding:5px 7px}
.fiscal-pairs tbody th{background:#f6f8f7;font-weight:400;width:33%;color:#41544d}
.fiscal-pairs tbody tr:first-child td{font-weight:600}
.fiscal-lines{font-size:8.5pt;line-height:1.3;--grid-min:580px}
.fiscal-lines :is(th,td){padding:5px 4px}
.fiscal-lines th:first-child{width:24%}
.fiscal-lines th:nth-child(2){width:7%}
.fiscal-lines :is(th,td):nth-child(n+2){text-align:right}
.fiscal-lines td:last-child{font-weight:600}
.fiscal-blank td{height:17px;font-size:4pt;padding:0}
.fiscal-settlement>:first-child{grid-area:1/2}
.fiscal-settlement>:last-child{grid-area:1/1}
.fiscal-settlement .fiscal-pairs tbody th{width:48%}
.fiscal-settlement td{text-align:right}
.fiscal-settlement>:first-child tr:last-child :is(th[scope=row],td){background:#eaf1ee;font-weight:600;font-size:11pt;border-top:2px solid var(--brand)}
.fiscal-processing-mention{padding-top:10px;border-top:1px solid var(--line);font-size:9pt;break-after:avoid}
@media screen and (max-width:630px){
 .fiscal-parties,.fiscal-settlement{display:flex;flex-direction:column;gap:12px}
 .fiscal-head{display:block}.fiscal-head strong{display:block;text-align:left;max-width:none;margin-top:6px}
}
`;
export function fiscalDocumentPrintHTML(d){
 const title=esc(fiscalLabel(d.document_type));
 return '<!doctype html><html lang="pt-MZ"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title>'+
  '<style>@page{size:A4;margin:'+A4_MARGIN+'}'+PAPER_CSS+fiscalPrintCSS+'</style></head><body>'+PRINT_BUTTON+fiscalDocumentBody(d)+'</body></html>';
}

export function parseFiscalNoteAdjustments(entries){
 const out=[];
 for(const [name,value] of entries){
  if(!/^adjustment_\d+$/.test(name))continue;
  const s=String(value).trim().replace(',','.');
  if(!s)continue;
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))throw Error('Indique montantes positivos com até duas casas decimais.');
  const [whole,decimal='']=s.split('.');
  const cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));
  if(cents===0)continue;
  out.push({line_index:Number(name.slice(11)),amount_cents:cents});
 }
 if(!out.length||out.length>200)throw Error('Indique pelo menos uma linha e no máximo 200.');
 return out;
}
export function renderFiscalNoteForm(fiscal){
 const doc=fiscal?.preview,w=fiscal?.workbench;
 if(!doc)return '';
 if(doc.preview!==true&&doc.document_number&&['FT','FR'].includes(doc.document_type)&&Array.isArray(doc.lines_snapshot)){
  return '<section class="shop-box"><h4>Rectificar factura '+esc(doc.document_number)+'</h4><p class="shop-help">Introduza o montante bruto a creditar ou debitar por linha em MT. O servidor calcula o IVA e valida o saldo restante. A factura original não será alterada.</p><form id="shop-fiscal-note-preview" class="shop-form">'+
  hidden('original_id',doc.id)+'<label>Tipo<select name="document_type"><option value="NC">Nota de crédito — reduzir</option><option value="ND">Nota de débito — aumentar</option></select></label><label>Motivo<textarea name="reason" required minlength="5" maxlength="500" rows="3"></textarea></label>'+
  doc.lines_snapshot.slice(0,200).map((l,i)=>'<label>'+esc(l.description)+' — original '+esc(fiscalMoney(l.total_cents))+'<input name="adjustment_'+i+'" type="number" inputmode="decimal" min="0" max="9999999999.99" step="0.01" placeholder="0,00"></label>').join('')+
  '<button type="submit" class="shop-submit">Pré-visualizar nota</button></form></section>';
 }
 if(doc.preview===true&&['NC','ND'].includes(doc.document_type)&&fiscal.noteDraft){
  const draft=fiscal.noteDraft;
  if(draft.originalId!==doc.original_document_id||draft.type!==doc.document_type)return '';
  const year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Africa/Maputo'}).format(new Date()));
  const series=(fiscal.series||[]).filter(s=>s.status==='active'&&s.document_type===doc.document_type&&Number(s.fiscal_year)===year&&(!s.branch_id||s.branch_id===doc.branch_id));
  return '<section class="shop-box"><h4>Confirmar nota rectificativa</h4><p class="shop-help">A emissão é definitiva e independente de reembolso, stock ou dívida.</p>'+
  (w?.issuance_enabled===true&&series.length?'<form id="shop-fiscal-note-issue" class="shop-form"><label>Série<select name="series_id">'+series.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.series_code)+'</option>').join('')+'</select></label><button type="submit" class="shop-submit">Emitir nota definitiva</button></form>':'<p>Emissão indisponível: requer autorização fiscal e série activa do tipo correspondente.</p>')+
  '<form class="shop-fiscal-history">'+hidden('document_id',draft.originalId)+'<button type="submit">Voltar à factura original</button></form></section>';
 }
 return '';
}


export function parseFiscalSaleIdentity(entries){
 const f=new Map(entries),name=String(f.get('customer_name')||'').trim(),nuit=String(f.get('customer_nuit')||'').trim(),address=String(f.get('customer_address')||'').trim(),statePurchase=f.get('state_purchase')==='on',nib=String(f.get('state_payment_nib')||'').trim(),zeroTaxReason=String(f.get('zero_tax_reason')||'').trim();
 if(name.length<2||name.length>200||address.length<2||address.length>500)throw Error('Preencha o nome legal e o endereço do adquirente.');
 if(!/^[0-9]{9}$/.test(nuit)||nuit==='000000000')throw Error('Indique um NUIT real de nove dígitos.');
 if(statePurchase&&!/^[0-9]{21}$/.test(nib))throw Error('Nas aquisições do Estado, indique o NIB de 21 dígitos para pagamento.');
 if(zeroTaxReason&&(zeroTaxReason.length<5||zeroTaxReason.length>500))throw Error('Indique um fundamento fiscal de 5 a 500 caracteres.');
 return {name,nuit,address,statePurchase,nib:statePurchase?nib:null,zeroTaxReason:zeroTaxReason||null};
}
export function renderFiscalIdentityForm(fiscal){
 const draft=fiscal?.identityDraft;
 if(!draft)return '';
 const r=draft.identity||{};
 return '<section class="shop-box"><h4>Identificação fiscal — '+esc(fiscalLabel(draft.type))+'</h4><p class="shop-help">Preencha os dados reais do adquirente. Não use NUIT fictício. Os dados tornam-se imutáveis após a emissão. O NIB refere-se à conta do emitente nas aquisições do Estado.</p><form id="shop-fiscal-sale-identity" class="shop-form">'+
 '<label>Nome legal do adquirente<input name="customer_name" required minlength="2" maxlength="200" value="'+esc(r.customer_name||draft.customer||'')+'"></label>'+
 '<label>NUIT do adquirente<input name="customer_nuit" required inputmode="numeric" pattern="[0-9]{9}" maxlength="9" value="'+esc(r.customer_nuit||'')+'"></label>'+
 '<label>Endereço do adquirente<textarea name="customer_address" required minlength="2" maxlength="500" rows="2">'+esc(r.customer_address||'')+'</textarea></label>'+
 '<label class="shop-check-label"><input type="checkbox" name="state_purchase"'+(r.state_purchase?' checked':'')+'> Aquisição do Estado</label>'+
 '<label>NIB do emitente (quando aplicável)<input name="state_payment_nib" inputmode="numeric" pattern="[0-9]{21}" maxlength="21" value="'+esc(r.state_payment_nib||'')+'"></label>'+
 '<label>Fundamento fiscal para taxa zero, quando ainda não definido nos produtos<textarea name="zero_tax_reason" maxlength="500" rows="2">'+esc(r.zero_tax_reason||'')+'</textarea></label>'+
 '<button type="submit" class="shop-submit">Guardar dados e pré-visualizar</button></form><form id="shop-fiscal-identity-cancel"><button type="submit">Cancelar</button></form></section>';
}

export function renderFiscalInvoiceConfirmation(fiscal){
 const d=fiscal?.preview;
 if(!d||d.preview!==true||!['FT','FR'].includes(d.document_type)||!d.sale_id)return '';
 const year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Africa/Maputo'}).format(new Date()));
 const series=(fiscal.series||[]).filter(s=>s.status==='active'&&s.document_type===d.document_type&&Number(s.fiscal_year)===year&&(!s.branch_id||s.branch_id===d.branch_id));
 if(fiscal.workbench?.issuance_enabled!==true||!series.length)return '<p>Emissão indisponível: requer autorização e série activa.</p>';
 return '<form class="shop-fiscal-issue shop-form">'+hidden('source_id',d.sale_id)+hidden('document_type',d.document_type)+'<label>Série<select name="series_id">'+series.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.series_code)+'</option>').join('')+'</select></label><button type="submit" class="shop-submit">Emitir documento definitivo</button></form>';
}
export function renderFiscalWorkbench(fiscal,role='owner'){
 if(role!=='owner')return '';
 const w=fiscal?.workbench;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-documents"><h3 tabindex="-1">Facturas, recibos e notas rectificativas</h3><p class="shop-help">Consulte vendas elegíveis, pagamentos e documentos emitidos. A pré-visualização não consome números fiscais.</p><form id="shop-fiscal-refresh"><button type="submit">Actualizar documentos</button></form>';
 if(!w)return html+'<p>Carregue os documentos com ligação à Internet.</p></section>';
 html+='<p class="fiscal-status" data-tone="'+(w.issuance_enabled===true?'success':'warning')+'"><strong>'+ (w.issuance_enabled===true?'Emissão autorizada':'Emissão oficial bloqueada — preparação para a AT')+'</strong></p>'+
 financeSummary('Documentos e pendências',[
  ['Vendas elegíveis na lista',Array.isArray(w.sales)?w.sales.length:0],['Pagamentos elegíveis na lista',Array.isArray(w.payments)?w.payments.length:0],
  ['Documentos no histórico',(w.documents||[]).length]
 ],'Contagens dos registos carregados; consulte os registos fiscais para períodos completos.');
 const active=Array.isArray(fiscal.series)?fiscal.series:[];
 const year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Africa/Maputo'}).format(new Date()));
 function sources(rows){
  return rows.length?rows.map(r=>{
   const series=active.filter(s=>s.status==='active'&&s.document_type===r.document_type&&Number(s.fiscal_year)===year&&(!s.branch_id||s.branch_id===r.branch_id));
   return '<div class="shop-box"><strong>'+esc(fiscalLabel(r.document_type))+' · '+esc(r.customer||'Consumidor final')+'</strong><p>'+esc(String(r.created_at||'').slice(0,10))+' | '+esc(fiscalMoney(r.total_cents))+'</p>'+
   '<form class="'+(r.document_type==='RC'?'shop-fiscal-preview':'shop-fiscal-identity-open')+'">'+hidden('source_id',r.id)+hidden('document_type',r.document_type)+'<button type="submit">'+(r.document_type==='RC'?'Pré-visualizar':'Dados fiscais / pré-visualizar')+'</button></form>'+
   (r.document_type==='RC'&&w.issuance_enabled===true&&series.length?'<form class="shop-fiscal-issue shop-form">'+hidden('source_id',r.id)+hidden('document_type',r.document_type)+'<label>Série<select name="series_id">'+series.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.series_code)+'</option>').join('')+'</select></label><button class="shop-submit" type="submit">Emitir documento</button></form>':'')+'</div>';
  }).join(''):'<p>Nenhum registo elegível.</p>';
 }
 html+='<h4>Vendas por facturar (até 100 recentes)</h4>'+sources(Array.isArray(w.sales)?w.sales:[]);
 html+='<h4>Pagamentos por emitir recibo (até 100 recentes)</h4>'+sources(Array.isArray(w.payments)?w.payments:[]);
 html+='<h4>Histórico fiscal (até 100 recentes)</h4>'+((w.documents||[]).length?w.documents.map(d=>'<div class="shop-box"><strong>'+esc(d.document_number)+'</strong><p>'+esc(d.customer||'')+' | '+esc(fiscalMoney(d.total_cents))+'</p><form class="shop-fiscal-history">'+hidden('document_id',d.id)+'<button type="submit">'+(['FT','FR'].includes(d.document_type)?'Consultar / rectificar':'Consultar / imprimir')+'</button></form></div>').join(''):'<p>Nenhum documento emitido.</p>');
 html+=renderFiscalIdentityForm(fiscal);
 if(fiscal.preview)html+='<section class="shop-box">'+fiscalDocumentBody(fiscal.preview)+'<form id="shop-fiscal-print"><button class="shop-submit" type="submit">Imprimir / Guardar PDF</button></form>'+renderFiscalNoteForm(fiscal)+renderFiscalInvoiceConfirmation(fiscal)+'</section>';
 return html+'</section>';
}


export function filterPGCAccounts(accounts,query='',accountClass='all'){
 const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const q=fold(query).trim();
 return (Array.isArray(accounts)?accounts:[]).filter(a=>(accountClass==='all'||String(a.code).split('.')[0]===accountClass)&&(!q||fold(a.code).includes(q)||fold(a.name).includes(q))).sort((a,b)=>String(a.code).localeCompare(String(b.code),'pt',{numeric:true}));
}
export function renderPGC(fiscal,role='owner'){
 if(role!=='owner')return '';
 const pgc=fiscal?.pgc;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-pgc"><h3 tabindex="-1">Contabilidade — Plano Geral de Contas (PGC)</h3><p class="shop-help">PGC-PE, Decreto n.º 70/2009. Catálogo de preparação: 433 contas oficiais transcritas e 4 agrupamentos técnicos. Catálogo central protegido pela Ubuntu Service; apenas as subcontas próprias podem ser acrescentadas. Confirme o regime e a classificação com o contabilista. O PGC-NIRF ainda não está disponível. Configure os lançamentos na secção seguinte.</p><form id="shop-pgc-refresh"><button type="submit">Actualizar plano de contas</button></form>';
 if(!pgc)return html+'<p>Carregue o plano com ligação à Internet.</p></section>';
 if(!pgc.plan)return html+'<p>Nenhum plano inicializado para esta empresa.</p><form id="shop-pgc-init" class="shop-form"><label>Regime contabilístico<select name="regime"><option value="PGC-PE">PGC-PE — Pequenas empresas</option></select></label><label><input type="checkbox" name="confirmed" required> Confirmo a escolha do regime com o responsável contabilístico.</label><button class="shop-submit" type="submit">Inicializar plano de contas</button></form></section>';
 const accounts=Array.isArray(pgc.accounts)?pgc.accounts:[];
 const filter=fiscal.pgcFilter||{},q=String(filter.query||''),cl=String(filter.accountClass||'all');
 const rows=filterPGCAccounts(accounts,q,cl);
 const parents=accounts.filter(a=>a.official&&a.active&&String(a.code).includes('.')&&String(a.code).split('.').length<7).sort((a,b)=>String(a.code).localeCompare(String(b.code),'pt',{numeric:true}));
 const page=Math.max(0,Math.min(Number.isInteger(filter.page)?filter.page:0,Math.max(0,Math.ceil(rows.length/50)-1)));
 html+='<p><strong>'+esc(pgc.plan.regime)+'</strong> · '+esc(accounts.length)+' registos · '+esc(accounts.filter(a=>a.postable&&a.active).length)+' contas aptas para movimento</p>'+
 (pgc.possiblyTruncated?'<p class="shop-help">Limite de consulta atingido. A lista pode estar incompleta.</p>':'')+
 '<form id="shop-pgc-filter" class="shop-form"><label>Pesquisar conta<input name="query" maxlength="100" value="'+esc(q)+'" placeholder="Código, caixa, IVA…"></label><label>Classe<select name="account_class">'+[['all','Todas as classes'],...accounts.filter(a=>!a.parent_code).map(a=>[String(a.code),a.code+' — '+a.name])].map(([value,label])=>'<option value="'+esc(value)+'"'+(cl===value?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label><button type="submit">Pesquisar</button></form>'+
 '<p>'+esc(rows.length)+' resultados · Página '+esc(page+1)+' de '+esc(Math.max(1,Math.ceil(rows.length/50)))+'</p>'+
 '<div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr><th>Código</th><th>Designação</th><th>Tipo</th><th>Movimento</th></tr></thead><tbody>'+
 rows.slice(page*50,page*50+50).map(a=>'<tr><td>'+esc(a.code)+'</td><td style="padding-left:'+Math.min(42,(String(a.code).split('.').length-1)*7)+'px">'+esc(a.name)+'</td><td>'+esc(a.official?'Oficial':String(a.code).split('.').at(-1).length===5?'Subconta':'Técnica')+'</td><td>'+esc(a.active?(a.postable?'Sim':'Agrupamento'):'Inactiva')+'</td></tr>').join('')+
 '</tbody></table></div>'+
 '<form id="shop-pgc-page" class="shop-form"><label>Página<input type="number" name="page" min="1" max="'+Math.max(1,Math.ceil(rows.length/50))+'" value="'+(page+1)+'" required></label><button type="submit">Ir para página</button></form>'+
 '<h4>Subconta personalizada</h4><p class="shop-help">O servidor atribui um código interno sob a conta oficial seleccionada. As contas oficiais não são modificadas.</p><form id="shop-pgc-subaccount" class="shop-form"><label>Conta superior<select name="parent" required><option value="">Seleccione</option>'+parents.map(a=>'<option value="'+esc(a.code)+'">'+esc(a.code+' — '+a.name)+'</option>').join('')+'</select></label><label>Designação<input name="name" minlength="2" maxlength="250" required></label><button type="submit" class="shop-submit">Criar subconta</button></form>';
 return html+'</section>';
}


export function renderGLConfig(fiscal,role='owner'){
 if(role!=='owner')return '';
 const pgc=fiscal?.pgc,gl=fiscal?.gl,cfg=gl?.config||{};
 let html='<section class="shop-box"><h3>Lançamentos contabilísticos — Débito e crédito</h3><p class="shop-help">A emissão de documentos fiscais gera partidas dobradas quando a configuração da empresa está activa. Compras, despesas e outros movimentos exigem revisão documental. A configuração não autoriza emissão fiscal oficial.</p><form id="shop-gl-refresh"><button type="submit">Actualizar contabilidade</button></form>';
 if(!pgc?.plan)return html+'<p>Inicialize o PGC da empresa antes de configurar os lançamentos.</p></section>';
 if(!gl||gl.businessId!==pgc.businessId)return html+'<p>Carregue a configuração contabilística.</p></section>';
 const accounts=(pgc.accounts||[]).filter(a=>a.active&&a.postable);
 const options=(pattern,value)=>'<option value="">Seleccione a conta</option>'+accounts.filter(a=>pattern.test(a.code)).map(a=>'<option value="'+esc(a.code)+'"'+(a.code===value?' selected':'')+'>'+esc(a.code+' — '+a.name)+'</option>').join('');
 html+='<p><strong>'+esc(cfg.enabled?'Motor activo para esta empresa':'Motor desactivado')+'</strong></p><form id="shop-gl-config" class="shop-form">'+
 '<label>Receita<select name="revenue" required>'+options(/^(7\.1\.[12]|7\.2)(\.\d+)*$/,cfg.revenue_code)+'</select></label>'+
 '<label>Caixa<select name="cash" required>'+options(/^1\.1(\.\d+)*$/,cfg.cash_code||'1.1')+'</select></label>'+
 '<label>Banco<select name="bank" required>'+options(/^1\.2\.1(\.\d+)*$/,cfg.bank_code||'1.2.1')+'</select></label>'+
 '<label>M-Pesa<select name="mpesa" required>'+options(/^1\.\d+(\.\d+)*$/,cfg.mpesa_code)+'</select></label>'+
 '<label>e-Mola<select name="emola" required>'+options(/^1\.\d+(\.\d+)*$/,cfg.emola_code)+'</select></label>'+
 '<label><input type="checkbox" name="enabled"'+(cfg.enabled?' checked':'')+'> Activar lançamentos contabilísticos</label><button class="shop-submit" type="submit">Guardar configuração</button></form>';
 if(cfg.enabled)html+='<h4>Contabilizar documento revisto</h4><p class="shop-help">Introduza o identificador UUID do documento ou movimento. Confirme os dados com o contabilista. Não repita a receita de uma factura já emitida. Para custo de inventário, indique o valor comprovado em MT e a referência documental.</p><form id="shop-gl-post" class="shop-form"><label>Origem<select name="kind">'+[['fiscal','Documento fiscal'],['purchase','Compra'],['purchase_payment','Pagamento a fornecedor'],['expense','Despesa'],['expense_reversal','Anulação de despesa'],['inventory_cost','Custo de inventário'],['customer_refund','Reembolso']].map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select></label><label>Identificador do registo<input name="source" required maxlength="36"></label><label>Conta aplicável<select name="account">'+options(/^[26]\./,'')+'</select></label><label>Custo comprovado em MT (se aplicável)<input type="number" name="cost" min="0.01" step="0.01" max="9999999999.99"></label><label>Referência documental / UUID da nota de crédito no reembolso<textarea name="evidence" maxlength="500"></textarea></label><label><input type="checkbox" name="confirmed" required> Confirmei os dados de origem.</label><button class="shop-submit" type="submit">Contabilizar</button></form>';
 html+='<h4>Últimos 50 lançamentos</h4>'+(gl.entries||[]).map(e=>'<div class="shop-box"><strong>'+esc(e.description)+'</strong><p>'+esc(e.entry_date)+' · Débito '+esc(fiscalMoney(e.debit_cents))+' · Crédito '+esc(fiscalMoney(e.credit_cents))+'</p></div>').join('');
 return html+'</section>';
}
export function parseGLConfig(entries){
 const f=new Map(entries),data={};
 for(const k of ['revenue','cash','bank','mpesa','emola']){data[k]=String(f.get(k)||'');if(!/^[1-8](\.\d+){1,6}$/.test(data[k]))throw Error('Seleccione todas as contas contabilísticas.');}
 if(new Set([data.cash,data.bank,data.mpesa,data.emola]).size!==4)throw Error('Seleccione contas distintas para os meios financeiros.');
 data.enabled=f.get('enabled')==='on';return data;
}


const GL_REPORT_NOTICE='Relatório de preparação — apenas lançamentos contabilizados. Não comprova contabilidade completa nem saldos de abertura anteriores à implementação.';
export function parseGLReport(entries){
 const f=new Map(entries),kind=String(f.get('kind')||''),from=String(f.get('from')||''),to=String(f.get('to')||''),branch=String(f.get('branch')||'')||null,account=String(f.get('account')||'')||null;
 const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 if(!['journal','ledger','trial_balance'].includes(kind)||!validDate(from)||!validDate(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>366)throw Error('Seleccione um período válido de até 367 dias.');
 if(kind==='ledger'&&!account)throw Error('Seleccione a conta para consultar o Razão Geral.');
 if(account&&!/^[1-8](\.\d{1,5}){0,6}$/.test(account))throw Error('Conta inválida.');
 return {kind,from,to,branch,account:kind==='trial_balance'?null:account,includeZero:kind==='trial_balance'&&f.get('include_zero')==='on'};
}
export function glExactMoney(cents){
 if(cents==null||! /^-?\d+$/.test(String(cents)))return '—';
 const n=BigInt(cents),abs=n<0n?-n:n;
 return (n<0n?'-':'')+(abs/100n).toString()+','+(abs%100n).toString().padStart(2,'0')+' MT';
}
const glBalance=cents=>cents==null?'—':glExactMoney(String(cents).replace(/^-/,'')).concat(BigInt(cents)<0n?' C':BigInt(cents)>0n?' D':'');

const TRIAL_KEYS=['opening_debit','opening_credit','period_debit','period_credit','accumulated_debit','accumulated_credit','closing_debit','closing_credit'];
const TRIAL_LABELS=['Inicial D','Inicial C','Período D','Período C','Acumulado D','Acumulado C','Final D','Final C'];
export function validateTrialBalance(r){
 if(r?.kind!=='trial_balance'||r.complete!==true||!Array.isArray(r.rows)||r.rows.length!==r.row_count||!r.totals||r.currency!=='MZN')throw Error('Balancete incompleto ou inválido.');
 const totals=Object.fromEntries(TRIAL_KEYS.map(k=>[k,0n])),codes=new Set();
 const cents=v=>{if(typeof v!=='string'||!/^\d+$/.test(v))throw Error('Valor contabilístico inválido.');return BigInt(v);};
 for(const row of r.rows){
  if(typeof row.code!=='string'||codes.has(row.code))throw Error('Conta duplicada ou inválida.');
  codes.add(row.code);
  const v=Object.fromEntries(TRIAL_KEYS.map(k=>[k,cents(row[k])]));
  const initial=v.opening_debit-v.opening_credit,closing=initial+v.period_debit-v.period_credit;
  if((v.opening_debit>0n&&v.opening_credit>0n)||(v.closing_debit>0n&&v.closing_credit>0n)||v.closing_debit-v.closing_credit!==closing||v.accumulated_debit-v.accumulated_credit!==closing||v.accumulated_debit<v.period_debit||v.accumulated_credit<v.period_credit)throw Error('Saldos inconsistentes na conta '+row.code);
  for(const k of TRIAL_KEYS)totals[k]+=v[k];
 }
 for(const k of TRIAL_KEYS)if(cents(r.totals[k])!==totals[k])throw Error('Totais do balancete inconsistentes.');
 const balanced=TRIAL_KEYS.every((k,i)=>i%2===1||totals[k]===totals[TRIAL_KEYS[i+1]]);
 if(r.balanced!==balanced)throw Error('Estado de equilíbrio inconsistente.');
 return balanced;
}
export function trialBalanceDocumentData(r){
 const balanced=validateTrialBalance(r);
 const summary=[['Estado',GL_REPORT_NOTICE],['Equilíbrio',r.entry_count===0?'Sem lançamentos contabilizados':balanced?'Equilibrado':'ATENÇÃO: desequilibrado'],['Regime',r.regime],['Filial',r.branch_name],['Moeda','MZN'],['Contas',r.row_count],['Lançamentos acumulados',r.entry_count]];
 const money=v=>{const n=BigInt(v);return n<=999999999999999n?Number(n)/100:glExactMoney(v);};
 const rows=r.rows.map(x=>[x.code,x.name,...TRIAL_KEYS.map(k=>money(x[k]))]);
 rows.push(['TOTAL','',...TRIAL_KEYS.map(k=>money(r.totals[k]))]);
 return {title:'Balancete analítico — preparação',period:r.from+' a '+r.to,summary,sections:[{title:'Saldos e movimentos em MT (D = débito, C = crédito)',columns:['Conta','Designação',...TRIAL_LABELS],rows}]};
}
function renderTrialBalance(r,pageIndex){
 let balanced;try{balanced=validateTrialBalance(r);}catch(e){return '<p role="alert">'+esc(e.message)+'</p>';}
 const pageCount=Math.max(1,Math.ceil(r.rows.length/50)),page=Math.max(0,Math.min(Number.isInteger(pageIndex)?pageIndex:0,pageCount-1));
 const cells=x=>TRIAL_KEYS.map(k=>'<td style="text-align:right;white-space:nowrap">'+esc(glExactMoney(x[k]))+'</td>').join('');
 return '<h4>Balancete analítico — '+esc(r.regime)+'</h4><p>'+esc(r.from+' a '+r.to)+' · '+esc(r.branch_name)+'</p><p class="fiscal-status" data-tone="'+(r.entry_count===0||!balanced?'warning':'success')+'">'+esc(r.entry_count===0?'Sem lançamentos contabilizados — não representa saldos reais da empresa.':balanced?'Balancete equilibrado':'ATENÇÃO: balancete desequilibrado')+'</p><p>Contas: '+esc(r.row_count)+' · Lançamentos acumulados: '+esc(r.entry_count)+'</p>'+
 financeSummary('Totais do balancete',[
  ['Débitos do período',glExactMoney(r.totals.period_debit)],['Créditos do período',glExactMoney(r.totals.period_credit)],
  ['Saldo final devedor',glExactMoney(r.totals.closing_debit)],['Saldo final credor',glExactMoney(r.totals.closing_credit)]
 ],'Totais do balancete validado; D = débito e C = crédito.')+
 '<form id="shop-gl-report-pdf"><button type="submit">Imprimir / Guardar PDF</button></form><form id="shop-gl-report-xlsx"><button type="submit">Exportar Excel</button></form>'+
 '<div class="fiscal-table-wrap fiscal-trial-table" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr><th>Conta</th><th>Designação</th>'+TRIAL_LABELS.map(k=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+r.rows.slice(page*50,page*50+50).map(x=>'<tr><td>'+esc(x.code)+'</td><td>'+esc(x.name)+'</td>'+cells(x)+'</tr>').join('')+'</tbody><tfoot><tr><th colspan="2">TOTAL GERAL</th>'+cells(r.totals)+'</tr></tfoot></table></div><p>D = débito · C = crédito. Contas directas, sem duplicar agrupamentos.</p><p>Página '+(page+1)+' de '+pageCount+'</p><form id="shop-gl-report-page" class="shop-form"><label>Página<input name="page" type="number" min="1" max="'+pageCount+'" value="'+(page+1)+'" required></label><button type="submit">Ir para página</button></form>';
}


const VAT_NOTICE='APURAMENTO PRELIMINAR — não constitui declaração fiscal, crédito reconhecido ou autorização da AT. Não efectua lançamentos nem submissões.';
const VAT_FIELDS=[['sales_vat','IVA das vendas'],['debit_note_vat','IVA das notas de débito (+)'],['credit_note_vat','IVA das notas de crédito (−)'],['output_vat','IVA liquidado líquido'],['purchase_vat','IVA dedutível contabilizado — compras'],['expense_vat','IVA dedutível contabilizado — despesas'],['expense_reversal_vat','Anulações de despesas (−)'],['input_vat','IVA dedutível líquido'],['period_net','Diferença do período'],['period_payable','A pagar antes de ajustamentos'],['period_credit','Crédito do período antes de ajustamentos']];
const VAT_ADJUSTMENTS=[['prior_credit_cents','Crédito anterior (−)'],['import_deduction_cents','Importações dedutíveis (−)'],['increase_cents','Regularizações a favor do Estado (+)'],['decrease_cents','Regularizações a favor do contribuinte (−)'],['adjusted_net','Diferença simulada'],['adjusted_payable','A pagar — simulação'],['adjusted_credit','A recuperar — simulação']];
const VAT_COUNTS=[['document_count','Documentos fiscais (sem recibos)'],['receipt_count','Recibos excluídos do IVA'],['input_count','Movimentos de compras/despesas contabilizados'],['unposted_fiscal_count','Documentos fiscais sem lançamento'],['unposted_input_count','Compras/despesas/anulações por contabilizar'],['unissued_sale_count','Vendas sem factura emitida'],['duplicate_supplier_reference_groups','Grupos de referências de fornecedores duplicadas']];
export function parseVATAssessment(entries){
 const f=new Map(entries),m=String(f.get('month')||'');
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||m.slice(0,4)==='0000')throw Error('Seleccione o mês fiscal.');
 const result={month:m+'-01',adjustment:null};
 if(f.get('simulate')==='on'){
  const a={};
  for(const k of ['prior','imports','increase','decrease']){
   const raw=String(f.get(k)||'0').trim().replace(',','.');
   if(!/^\d{1,13}(\.\d{1,2})?$/.test(raw))throw Error('Montante inválido: '+k);
   const [w,d='']=raw.split('.');a[k]=Number(w)*100+Number(d.padEnd(2,'0'));
   if(!Number.isSafeInteger(a[k])||a[k]>999999999999999)throw Error('Montante fora do limite.');
  }
  a.reference=String(f.get('reference')||'').trim();
  if(a.reference.length<5||a.reference.length>500||f.get('review')!=='on')throw Error('Indique a referência documental e confirme a natureza de simulação.');
  result.adjustment=a;
 }
 return result;
}
export function validateVATAssessment(r){
 if(r?.kind!=='vat_assessment'||r.complete!==true||r.currency!=='MZN'||r.official_submission!==false||r.preparation_only!==true||!Array.isArray(r.documents)||!Array.isArray(r.rates)||!Array.isArray(r.deductions))throw Error('Apuramento inválido.');
 const val=k=>{if(typeof r[k]!=='string'||! /^-?\d+$/.test(r[k]))throw Error('Valor IVA inválido: '+k);return BigInt(r[k]);};
 const eq=(a,b)=>{if(a!==b)throw Error('Inconsistência no apuramento IVA.');};
 const out=val('sales_vat')+val('debit_note_vat')-val('credit_note_vat'),input=val('purchase_vat')+val('expense_vat')-val('expense_reversal_vat'),net=out-input;
 eq(val('output_vat'),out);eq(val('input_vat'),input);eq(val('period_net'),net);eq(val('period_payable'),net>0n?net:0n);eq(val('period_credit'),net<0n?-net:0n);
 for(const [k] of VAT_COUNTS)if(!Number.isSafeInteger(r[k])||r[k]<0)throw Error('Contagem fiscal inválida.');
 if(r.adjustment_preview){
  for(const k of ['prior_credit_cents','import_deduction_cents','increase_cents','decrease_cents'])if(val(k)<0n)throw Error('Ajustamento inválido.');
  const adjusted=net-val('prior_credit_cents')-val('import_deduction_cents')+val('increase_cents')-val('decrease_cents');
  eq(val('adjusted_net'),adjusted);eq(val('adjusted_payable'),adjusted>0n?adjusted:0n);eq(val('adjusted_credit'),adjusted<0n?-adjusted:0n);
  if(typeof r.adjustment_reference!=='string'||r.adjustment_reference.length<5)throw Error('Referência em falta.');
 }
 return true;
}
export function vatDocumentData(r){
 validateVATAssessment(r);
 const money=v=>glExactMoney(v);
 const warnings=[['Estado',VAT_NOTICE],['Regime','Normal de IVA'],['Reconciliação',r.ledger_reconciled?'IVA liquidado coincide com o diário':'Pendente / divergente'],['Motor contabilístico',r.posting_enabled?'Activo':'Não activo'],...VAT_COUNTS.map(([k,l])=>[l,r[k]]),['IVA liquidado no diário',money(r.ledger_output_vat)]];
 if(r.adjustment_preview)warnings.push(['Referência declarada, não verificada',r.adjustment_reference],['Ajustamentos','Simulação sem reconhecimento fiscal']);
 const sections=[{title:'Apuramento mensal',columns:['Rubrica','Valor em MT'],rows:VAT_FIELDS.map(([k,l])=>[l,money(r[k])])},{title:'Documentos emitidos (NC apresentada em valor absoluto)',columns:['Tipo','Quantidade','Base','IVA','Total'],rows:r.documents.map(x=>[x.type,x.count,money(x.base_cents),money(x.vat_cents),money(x.gross_cents)])},{title:'Taxas e tratamentos fiscais',columns:['Tipo','Taxa (pontos base)','Tratamento','Base','IVA'],rows:r.rates.map(x=>[x.type,x.rate_bps,x.treatment,money(x.base_cents),money(x.vat_cents)])},{title:'Deduções contabilizadas',columns:['Origem','Conta','Débito','Crédito'],rows:r.deductions.map(x=>[x.source_kind,x.account,money(x.debit_cents),money(x.credit_cents)])}];
 if(r.adjustment_preview)sections.push({title:'Ajustamentos simulados — não reconhecidos',columns:['Rubrica','Valor em MT'],rows:VAT_ADJUSTMENTS.map(([k,l])=>[l,money(r[k])])});
 return {title:'Apuramento mensal de IVA — preparação',period:r.from+' a '+r.to,summary:warnings,sections};
}
export function renderVATAssessment(fiscal,role='owner'){
 if(role!=='owner')return '';
 const f=fiscal?.vatFilter||{},a=f.adjustment||{},today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit'}).formatToParts(new Date()),month=today.find(p=>p.type==='year').value+'-'+today.find(p=>p.type==='month').value;
 const amt=k=>a[k]==null?'':(a[k]/100).toFixed(2);
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-vat"><h3 tabindex="-1">Apuramento mensal do IVA</h3><p class="shop-help">'+esc(VAT_NOTICE)+'</p><form id="shop-vat-assessment" class="shop-form"><label>Mês fiscal<input type="month" name="month" required value="'+esc(f.month?.slice(0,7)||month)+'"></label><label><input type="checkbox" name="simulate"'+(f.adjustment?' checked':'')+'> Simular ajustamentos documentais</label>'+
 [['prior','Crédito anterior'],['imports','IVA dedutível de importações'],['increase','Regularizações a favor do Estado'],['decrease','Regularizações a favor do contribuinte']].map(([k,l])=>'<label>'+esc(l)+' (MT)<input name="'+k+'" type="number" min="0" max="9999999999999.99" step="0.01" value="'+esc(amt(k))+'"></label>').join('')+
 '<label>Referência documental<textarea name="reference" maxlength="500">'+esc(a.reference||'')+'</textarea></label><label><input type="checkbox" name="review"'+(f.adjustment?' checked':'')+'> Confirmo que os ajustamentos são apenas simulações, por validar.</label><button class="shop-submit" type="submit">Calcular IVA</button></form>';
 const r=fiscal?.vatAssessment;
 if(!r)return html+'</section>';
 let p;try{p=vatDocumentData(r);}catch(e){return html+'<p role="alert">'+esc(e.message)+'</p></section>';}
 html+='<h4>'+esc(p.period)+'</h4><p class="fiscal-status" data-tone="warning"><strong>'+esc(r.adjustment_preview?'Resultado simulado':'Resultado preliminar')+'</strong></p><p>A pagar: '+esc(glExactMoney(r.adjustment_preview?r.adjusted_payable:r.period_payable))+' · Crédito: '+esc(glExactMoney(r.adjustment_preview?r.adjusted_credit:r.period_credit))+'</p>';
 html+=financeSummary(r.adjustment_preview?'Simulação de IVA — não reconhecida':'IVA do período — preliminar',[
  ['IVA liquidado',glExactMoney(r.output_vat)],['IVA dedutível contabilizado',glExactMoney(r.input_vat)],
  ['A pagar',glExactMoney(r.adjustment_preview?r.adjusted_payable:r.period_payable)],['Crédito',glExactMoney(r.adjustment_preview?r.adjusted_credit:r.period_credit)]
 ],'Não constitui declaração fiscal nem submissão à AT.');
 if(!r.posting_enabled||!r.ledger_reconciled||r.unposted_fiscal_count||r.unposted_input_count||r.unissued_sale_count||r.duplicate_supplier_reference_groups)html+='<p role="alert">Existem dados por confirmar ou contabilidade não activa. Não utilize este valor como declaração.</p>';
 html+=p.summary.map(([k,v])=>'<p><strong>'+esc(k)+':</strong> '+esc(v)+'</p>').join('')+p.sections.map(s=>'<h4>'+esc(s.title)+'</h4><div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr>'+s.columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+s.rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>').join('');
 const periods=fiscal?.vatPeriods||[],closed=periods.find(p=>p.month===r.from),previous=periods[0],previousCredit=previous?String(previous.credit_cents):'0';
 html+='<h4>Encerramento contabilístico mensal</h4><p>O encerramento gera o lançamento definitivo de apuramento e guarda o saldo para o mês seguinte. Não submete o Modelo A à AT.</p>';
 if(closed)html+='<p><strong>Período encerrado</strong> · A pagar: '+esc(glExactMoney(closed.payable_cents))+' · Crédito a reportar: '+esc(glExactMoney(closed.credit_cents))+'</p>';
 else if(!r.adjustment_preview&&r.posting_enabled&&r.ledger_reconciled&&!r.unposted_fiscal_count&&!r.unposted_input_count&&!r.unissued_sale_count&&!r.duplicate_supplier_reference_groups){
  html+='<p>Crédito do último período encerrado: '+esc(glExactMoney(previousCredit))+'</p><form id="shop-vat-close" class="shop-form"><label>Referência da declaração anterior entregue dentro do prazo (obrigatória se houver crédito a reportar)<input name="prior_reference" maxlength="500"'+(BigInt(previousCredit)>0n?' required':'')+'></label><label><input type="checkbox" name="confirm_close" required> Confirmo a reconciliação, a revisão pelo contabilista e, quando aplicável, que o crédito anterior está disponível, foi declarado dentro do prazo e não foi pedido em reembolso ou utilizado noutro período.</label><button type="submit" class="shop-submit">Encerrar mês contabilístico</button></form>';
 }else html+='<p>O encerramento exige a contabilidade activa, reconciliação sem pendências e apuramento sem ajustamentos simulados.</p>';
 html+='<h4>Últimos 24 períodos encerrados</h4>'+periods.map(p=>'<p>'+esc(p.month.slice(0,7))+' · A pagar '+esc(glExactMoney(p.payable_cents))+' · A reportar '+esc(glExactMoney(p.credit_cents))+' · Crédito utilizado '+esc(glExactMoney(p.prior_credit_cents))+'</p>').join('');
 return html+'<form id="shop-vat-pdf"><button type="submit">Imprimir / Guardar PDF</button></form><form id="shop-vat-xlsx"><button type="submit">Exportar Excel</button></form></section>';
}


const INVOICE_NOTICE='Registo de facturas emitidas (FT/FR). Exclui recibos, notas de crédito e débito, vendas sem factura e documentos provisórios. Não constitui ficheiro SAF-T nem declaração fiscal.';
export function parseInvoiceRegister(entries){
 const f=new Map(entries),from=String(f.get('from')||''),to=String(f.get('to')||''),type=String(f.get('type')||'all'),branch=String(f.get('branch')||'')||null,series=String(f.get('series')||'')||null;
 const date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 if(!date(from)||!date(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>366||!['all','FT','FR','corrections','NC','ND','RC'].includes(type))throw Error('Seleccione um período válido de até 367 dias.');
 const status=String(f.get('status')||'all');if(!['all','unpaid','partial','paid','zero','review','full_credit'].includes(status))throw Error('Estado inválido.');
 return {from,to,type,branch,series,status};
}
export function validateInvoiceRegister(r){
 if(r?.kind!=='invoice_register'||r.complete!==true||r.currency!=='MZN'||r.invalid_count!==0||!Array.isArray(r.rows)||r.rows.length!==r.row_count)throw Error('Registo incompleto ou inconsistente. Reduza o período ou consulte o administrador.');
 const cents=v=>{if(typeof v!=='string'||!/^\d+$/.test(v))throw Error('Montante fiscal inválido.');return BigInt(v);};
 let n=0n,v=0n,t=0n;const seen=new Set(),numbers=new Set();
 for(const x of r.rows){
  const key=x.type+'|'+x.number;
  if(!x.id||seen.has(x.id)||!x.number||numbers.has(key)||!['FT','FR'].includes(x.type)||x.currency!=='MZN'||x.date<r.from||x.date>r.to||(r.type!=='all'&&x.type!==r.type)||(r.series_id&&x.series_id!==r.series_id))throw Error('Documento fiscal inválido ou duplicado.');
  seen.add(x.id);numbers.add(key);const a=cents(x.net_cents),b=cents(x.vat_cents),c=cents(x.total_cents);if(a+b!==c)throw Error('Total inconsistente: '+x.number);n+=a;v+=b;t+=c;
 }
 if(n!==cents(r.net_cents)||v!==cents(r.vat_cents)||t!==cents(r.total_cents)||n+v!==t)throw Error('Totais fiscais inconsistentes.');
 if(r.settlement_version!==undefined)validateSettlementRegister(r);
 return true;
}
const settlementLabels={all:'Todas',unpaid:'Por liquidar',partial:'Parcialmente paga',paid:'Paga',zero:'Sem valor a liquidar',review:'Requer reconciliação',full_credit:'Rectificação integral'};
const settlementFields=['credit_cents','debit_cents','adjusted_cents','documented_cents','recorded_cents','missing_receipt_cents','balance_cents','excess_cents'];
const settlementHeaders=['NC (MT)','ND (MT)','Valor rectificado (MT)','Liquidação documentada (MT)','Pagamento registado (MT)','Sem recibo (MT)','Saldo teórico (MT)','Excesso (MT)'];
function validateSettlementRegister(r){
 if(r.settlement_version!==1||r.as_of!==r.to||r.legal_cancellation_confirmed!==false||!Object.hasOwn(settlementLabels,r.settlement_filter))throw Error('Reconciliação inválida.');
 for(const x of r.rows){
  const values=settlementFields.map(k=>{if(typeof x[k]!=='string'||! /^-?\d+$/.test(x[k])||(k!=='adjusted_cents'&&x[k].startsWith('-')))throw Error('Montante inválido.');return BigInt(x[k]);});
  const [nc,nd,a,d,c,m,b,e]=values,pos=v=>v>0n?v:0n;
  if(typeof x.operational_reversal!=='boolean'||typeof x.evidence_invalid!=='boolean'||!Number.isSafeInteger(x.receipt_count)||x.receipt_count<0||a!==BigInt(x.total_cents)+nd-nc||m!==pos(c-d)||b!==pos(a-d)||e!==pos(d-a))throw Error('Reconciliação inconsistente.');
  const state=x.operational_reversal||x.evidence_invalid||a<0n||d!==c||d>a?'review':a===0n?'zero':d===0n?'unpaid':d<a?'partial':'paid',rect=nc>0n&&a===0n?'full_credit':nc>0n||nd>0n?'adjusted':'none';
  if(x.settlement_status!==state||x.rectification_status!==rect||(r.settlement_filter!=='all'&&(r.settlement_filter==='full_credit'?rect!==r.settlement_filter:state!==r.settlement_filter)))throw Error('Estado inconsistente.');
 }
}
const settlementRow=(x,m)=>[settlementLabels[x.settlement_status],x.rectification_status==='full_credit'?'Rectificação integral':x.rectification_status==='adjusted'?'Rectificada':'Sem rectificação',...settlementFields.map(k=>m(x[k])),x.operational_reversal?'Sim':'Não',x.evidence_invalid?'Sim':'Não'];
const settlementColumns=['Liquidação','Rectificação',...settlementHeaders,'Reversão operacional','Divergência'];
const settlementNotice='Liquidação até à data final em Maputo. Saldo teórico, não saldo contabilístico. Rectificação integral não comprova cancelamento legal. Reversões e divergências exigem conferência.';
const INVOICE_COLUMNS=['Tipo','Número','Data','Série','Sequência','Filial','Emitente','NUIT emitente','Cliente','NUIT cliente','Base (MT)','IVA (MT)','Total (MT)','ID documento','ID venda','Emitido em','ID operador'];
const invoiceMoney=v=>BigInt(v)<=999999999999999n?Number(v)/100:glExactMoney(v);
const invoiceRow=(x,money)=>[x.type,x.number,x.date,x.series,x.sequence,x.branch,x.seller_name,x.seller_nuit,x.customer_name,x.customer_nuit,money(x.net_cents),money(x.vat_cents),money(x.total_cents),x.id,x.sale_id,x.issued_at,x.issued_by];

const CORRECTION_NOTICE='Notas de crédito (NC) reduzem vendas e IVA; notas de débito (ND) aumentam. Recibos (RC) comprovam liquidação de facturas e não constituem nova venda nem novo IVA. Valores dos documentos apresentados em montantes absolutos. Não é SAF-T nem declaração fiscal.';
export function validateCorrectionRegister(r){
 if(r?.kind!=='correction_register'||r.complete!==true||r.currency!=='MZN'||r.invalid_count!==0||!Array.isArray(r.rows)||r.rows.length!==r.row_count)throw Error('Registo incompleto ou inconsistente.');
 const c=v=>{if(typeof v!=='string'||! /^\d+$/.test(v))throw Error('Valor fiscal inválido.');return BigInt(v);};
 const t={nc_count:0,nd_count:0,rc_count:0,nc_net:0n,nc_vat:0n,nc_total:0n,nd_net:0n,nd_vat:0n,nd_total:0n,rc_total:0n},ids=new Set(),numbers=new Set();
 for(const x of r.rows){
  const key=x.type+'|'+x.number;
  if(!x.id||ids.has(x.id)||!x.number||numbers.has(key)||!['NC','ND','RC'].includes(x.type)||x.currency!=='MZN'||x.date<r.from||x.date>r.to||(r.type!=='all'&&x.type!==r.type)||(r.series_id&&x.series_id!==r.series_id)||!x.original_id||!x.original_number||!['FT','FR'].includes(x.original_type))throw Error('Documento ou referência original inválidos.');
  ids.add(x.id);numbers.add(key);
  const n=c(x.net_cents),v=c(x.vat_cents),g=c(x.total_cents),p=x.type.toLowerCase();
  if(n+v!==g)throw Error('Total do documento inconsistente.');
  t[p+'_count']++;
  if(p==='rc'){
   if(v!==0n||x.original_type!=='FT'||!x.payment_id||x.settlement_only!==true)throw Error('Recibo inválido.');
   t.rc_total+=g;
  }else{
   if(x.settlement_only!==false||typeof x.reason!=='string'||x.reason.trim().length<5)throw Error('Nota sem motivo válido.');
   t[p+'_net']+=n;t[p+'_vat']+=v;t[p+'_total']+=g;
  }
 }
 for(const [k,v] of Object.entries(t))if(typeof v==='bigint'?c(r[k])!==v:r[k]!==v)throw Error('Totais fiscais inconsistentes: '+k);
 for(const k of ['net','vat','total'])if(r['adjustment_'+k]!==String(t['nd_'+k]-t['nc_'+k]))throw Error('Regularização líquida inconsistente.');
 return true;
}
const CORRECTION_COLUMNS=['Tipo','Número','Data','Série','Sequência','Filial','Emitente','NUIT emitente','Cliente','NUIT cliente','Factura original','Tipo original','Motivo','Base NC/ND (MT)','IVA NC/ND (MT)','Total NC/ND (MT)','Liquidação RC (MT)','Método pagamento','Referência pagamento','ID pagamento','ID documento','ID original','ID venda','Emitido em','ID operador'];
const correctionRow=(x,m)=>[x.type,x.number,x.date,x.series,x.sequence,x.branch,x.seller_name,x.seller_nuit,x.customer_name,x.customer_nuit,x.original_number,x.original_type,x.reason,x.type==='RC'?'':m(x.net_cents),x.type==='RC'?'':m(x.vat_cents),x.type==='RC'?'':m(x.total_cents),x.type==='RC'?m(x.total_cents):'',x.payment_method,x.payment_reference,x.payment_id,x.id,x.original_id,x.sale_id,x.issued_at,x.issued_by];
function correctionSummary(r){
 return [['Âmbito',CORRECTION_NOTICE],['Filial',r.branch_name],['Série',r.series_name],['Tipo',r.type],['Documentos',r.row_count],['NC — quantidade',r.nc_count],['NC — base',glExactMoney(r.nc_net)],['NC — IVA',glExactMoney(r.nc_vat)],['NC — total',glExactMoney(r.nc_total)],['ND — quantidade',r.nd_count],['ND — base',glExactMoney(r.nd_net)],['ND — IVA',glExactMoney(r.nd_vat)],['ND — total',glExactMoney(r.nd_total)],['Regularização líquida — base',glExactMoney(r.adjustment_net)],['Regularização líquida — IVA',glExactMoney(r.adjustment_vat)],['Regularização líquida — total',glExactMoney(r.adjustment_total)],['RC — quantidade',r.rc_count],['RC — liquidações (fora das vendas)',glExactMoney(r.rc_total)],['Consulta gerada em',r.generated_at]];
}
export function correctionRegisterDocumentData(r){
 validateCorrectionRegister(r);
 const rows=r.rows;
 return {title:'Registo de notas de crédito, débito e recibos — preparação',period:r.from+' a '+r.to,summary:correctionSummary(r),sections:[{title:'Notas de crédito e débito — valores absolutos',columns:CORRECTION_COLUMNS,rows:rows.filter(x=>x.type!=='RC').map(x=>correctionRow(x,invoiceMoney))},{title:'Recibos — liquidações, não vendas',columns:CORRECTION_COLUMNS,rows:rows.filter(x=>x.type==='RC').map(x=>correctionRow(x,invoiceMoney))}]};
}

export function invoiceRegisterDocumentData(r){
 if(r?.kind==='correction_register')return correctionRegisterDocumentData(r);
 validateInvoiceRegister(r);
 return {title:'Registo de facturas emitidas — preparação',period:r.from+' a '+r.to,summary:[['Âmbito',INVOICE_NOTICE],['Filial',r.branch_name],['Série',r.series_name],['Tipo',r.type],['Documentos',r.row_count],['Base tributável / líquida',glExactMoney(r.net_cents)],['IVA',glExactMoney(r.vat_cents)],['Total',glExactMoney(r.total_cents)],['Consulta gerada em',r.generated_at]],sections:[{title:'Facturas emitidas',columns:INVOICE_COLUMNS,rows:r.rows.map(x=>invoiceRow(x,invoiceMoney))},...(r.settlement_version===1?[{title:'Reconciliação — '+settlementNotice,columns:['Número',...settlementColumns],rows:r.rows.map(x=>[x.number,...settlementRow(x,glExactMoney)])}]:[])]};
}
export function invoiceRegisterCSV(r){
 const correction=r?.kind==='correction_register';if(correction)validateCorrectionRegister(r);else validateInvoiceRegister(r);
 const exact=v=>{const n=BigInt(v),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString()+'.'+(a%100n).toString().padStart(2,'0');};
 const safe=v=>{let s=String(v??'');if(/^[\s]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 return '\uFEFF'+[correction?CORRECTION_COLUMNS:r.settlement_version===1?[...INVOICE_COLUMNS,...settlementColumns,'Data de referência']:INVOICE_COLUMNS,...r.rows.map(x=>correction?correctionRow(x,exact):r.settlement_version===1?[...invoiceRow(x,exact),...settlementRow(x,exact),r.as_of]:invoiceRow(x,exact))].map(row=>row.map(safe).join(';')).join('\r\n');
}
export function renderInvoiceRegister(fiscal,role='owner'){
 if(role!=='owner')return '';
 const f=fiscal?.invoiceFilter||{},r=fiscal?.invoiceRegister,options=fiscal?.invoiceOptions||{},month=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),today=['year','month','day'].map(k=>month.find(x=>x.type===k).value).join('-');
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-register"><h3 tabindex="-1">Exportação de documentos fiscais</h3><p class="shop-help">'+esc(INVOICE_NOTICE+' '+CORRECTION_NOTICE)+'</p><form id="shop-invoice-options"><button type="submit">Actualizar filiais e séries</button></form><form id="shop-invoice-register" class="shop-form"><label>De<input type="date" name="from" required value="'+esc(f.from||today.slice(0,7)+'-01')+'"></label><label>Até<input type="date" name="to" required value="'+esc(f.to||today)+'"></label><label>Tipo<select name="type">'+[['all','FT e FR'],['FT','Facturas'],['FR','Facturas-recibo'],['corrections','NC, ND e RC'],['NC','Notas de crédito'],['ND','Notas de débito'],['RC','Recibos']].map(([k,l])=>'<option value="'+k+'"'+(f.type===k?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label><label>Liquidação FT/FR<select name="status">'+Object.entries(settlementLabels).map(([k,v])=>'<option value="'+k+'"'+(f.status===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label><label>Filial<select name="branch"><option value="">Todas</option>'+((options.branches||[]).map(b=>'<option value="'+esc(b.id)+'"'+(f.branch===b.id?' selected':'')+'>'+esc(b.name)+'</option>').join(''))+'</select></label><label>Série<select name="series"><option value="">Todas</option>'+((options.series||[]).filter(s=>['FT','FR','NC','ND','RC'].includes(s.document_type)).map(s=>'<option value="'+esc(s.id)+'"'+(f.series===s.id?' selected':'')+'>'+esc(s.document_type+' '+s.series_code+' / '+s.fiscal_year)+'</option>').join(''))+'</select></label><button type="submit" class="shop-submit">Gerar registo fiscal</button></form>';
 if(!r)return html+'</section>';
 const correction=r.kind==='correction_register';
 html+='<p>'+esc(r.from+' a '+r.to)+' · '+esc(r.branch_name)+' · '+esc(r.series_name)+'</p>'+(correction?correctionSummary(r).slice(4).map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join(''):'<p>Documentos: '+esc(r.row_count)+' · Base: '+esc(glExactMoney(r.net_cents))+' · IVA: '+esc(glExactMoney(r.vat_cents))+' · Total: '+esc(glExactMoney(r.total_cents))+'</p>');
 let valid=false;try{valid=correction?validateCorrectionRegister(r):validateInvoiceRegister(r);}catch(e){html+='<p role="alert">'+esc(e.message)+'</p>';}
 if(valid&&r.settlement_version===1)html+='<h4>Reconciliação</h4><p>'+esc(settlementNotice)+'</p><div style="overflow:auto"><table class="shop-table"><thead><tr>'+['Número',...settlementColumns].map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+r.rows.slice(0,2000).map(x=>'<tr>'+[x.number,...settlementRow(x,glExactMoney)].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 if(valid)html+='<form id="shop-invoice-pdf"><button type="submit">Imprimir / Guardar PDF</button></form><form id="shop-invoice-xlsx"><button type="submit">Exportar Excel</button></form><form id="shop-invoice-csv"><button type="submit">Exportar CSV</button></form>';
 const pages=Math.max(1,Math.ceil(r.rows.length/50)),page=Math.max(0,Math.min(fiscal.invoicePage||0,pages-1));
 html+='<div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr><th>Número</th><th>Data</th><th>Cliente</th><th>NUIT</th>'+(correction?'<th>Factura original</th><th>Motivo</th><th>Base NC/ND</th><th>IVA NC/ND</th><th>Total NC/ND</th><th>Liquidação RC</th>':'<th>Base</th><th>IVA</th><th>Total</th>')+'</tr></thead><tbody>'+r.rows.slice(page*50,page*50+50).map(x=>'<tr>'+[x.number,x.date,x.customer_name,x.customer_nuit,...(correction?[x.original_number,x.reason,x.type==='RC'?'—':glExactMoney(x.net_cents),x.type==='RC'?'—':glExactMoney(x.vat_cents),x.type==='RC'?'—':glExactMoney(x.total_cents),x.type==='RC'?glExactMoney(x.total_cents):'—']:[glExactMoney(x.net_cents),glExactMoney(x.vat_cents),glExactMoney(x.total_cents)])].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p>Página '+(page+1)+' de '+pages+'</p><form id="shop-invoice-page"><label>Página<input type="number" name="page" required min="1" max="'+pages+'" value="'+(page+1)+'"></label><button type="submit">Consultar página</button></form>';
 return html+'</section>';
}


const MAP_NOTICE='Mapas mensais internos de toda a empresa. NC e anulações com sinal negativo; recibos excluídos das vendas. Compras e despesas pela data de registo/anulação, não pela data da factura do fornecedor. Não é declaração fiscal nem SAF-T.';
const MAP_TYPES={purchase:'Compra',expense:'Despesa',expense_reversal:'Anulação de despesa'};
export function validateMonthlyFiscalMaps(r){
 if(r?.kind!=='monthly_fiscal_maps'||r.complete!==true||r.preparation_only!==true||r.currency!=='MZN'||!r.summary||!Array.isArray(r.sales)||!Array.isArray(r.inputs)||r.sales.length!==r.sales_count||r.inputs.length!==r.input_count)throw Error('Mapas incompletos. O limite é 2.000 movimentos por mapa; não exporte dados parciais.');
 const c=v=>{if(typeof v!=='string'||! /^-?\d+$/.test(v))throw Error('Valor inválido no mapa.');return BigInt(v);};
 const eq=(a,b)=>{if(a!==b)throw Error('Totais dos mapas inconsistentes.');};
 const s=r.summary,t={net:0n,vat:0n,gross:0n,purchase_gross:0n,expense_gross:0n,input_posted_vat:0n,input_declared_vat:0n},seen=new Set();
 let missing=0,unposted=0,pending=0;
 for(const x of r.sales){
  if(!x.id||seen.has(x.id)||!x.number||!['FT','FR','NC','ND'].includes(x.type)||x.date<r.from||x.date>r.to)throw Error('Documento inválido.');
  seen.add(x.id);const n=c(x.net),v=c(x.vat),g=c(x.gross);eq(n+v,g);
  if(x.type==='NC'?[n,v,g].some(z=>z>0n):[n,v,g].some(z=>z<0n))throw Error('Sinal fiscal inválido.');
  t.net+=n;t.vat+=v;t.gross+=g;if(!x.posted)unposted++;
 }
 seen.clear();
 for(const x of r.inputs){
  const key=x.kind+'|'+x.id;if(!x.id||seen.has(key)||!Object.hasOwn(MAP_TYPES,x.kind)||x.date<r.from||x.date>r.to)throw Error('Movimento de compra inválido.');
  seen.add(key);const g=c(x.gross),posted=c(x.posted_deductible),claim=x.declared_deductible==null?null:c(x.declared_deductible);
  t[x.kind==='purchase'?'purchase_gross':'expense_gross']+=g;
  if(x.entry_date&&x.entry_date>=r.from&&x.entry_date<=r.to)t.input_posted_vat+=posted;
  if(claim!==null)t.input_declared_vat+=claim;
  if(!x.valid)missing++;
  else{eq(c(x.net)+c(x.vat),g);if(claim===null|| (x.kind==='expense_reversal'?claim>0n||claim<c(x.vat):claim<0n||claim>c(x.vat)))throw Error('Dedução inválida.');}
  if(!x.entry_id||x.entry_date!==x.date||!x.valid||claim===null||claim!==posted)pending++;
 }
 for(const [k,v] of Object.entries(t))eq(v,c(s[k]));
 eq(missing,s.input_missing_metadata);eq(unposted,s.unposted);eq(pending,r.pending_inputs);eq(s.invalid,0);
 if(r.vat){validateVATAssessment(r.vat);if(r.vat.business_id!==r.business_id||r.vat.from!==r.from||r.vat.to!==r.to)throw Error('Apuramento de outro período ou empresa.');}
 return true;
}
export function monthlyFiscalMapData(r){
 validateMonthlyFiscalMaps(r);
 const m=v=>v==null?'Por preencher':glExactMoney(v),s=r.summary;
 const reconciled=r.vat&&String(r.vat.output_vat)===String(s.vat)&&String(r.vat.input_vat)===String(s.input_posted_vat);
 const summary=[['Âmbito',MAP_NOTICE],['Período',r.from+' a '+r.to],['Estado do IVA',r.vat?.closed?'Encerrado (apuramento guardado)':r.vat?'Preliminar':'Não disponível para o enquadramento fiscal'],['Documentos de venda',r.sales_count],['Compras/despesas/anulações',r.input_count],['Vendas sem factura',r.missing_sales],['Documentos fiscais por contabilizar',s.unposted],['Movimentos de entrada pendentes',r.pending_inputs],['Dados de entrada incompletos',s.input_missing_metadata],['Base de vendas líquida',m(s.net)],['IVA de vendas líquido',m(s.vat)],['Vendas líquidas com IVA',m(s.gross)],['Compras brutas',m(s.purchase_gross)],['Despesas líquidas de anulações',m(s.expense_gross)],['Dedução indicada nos registos',m(s.input_declared_vat)],['Dedução contabilizada',m(s.input_posted_vat)],['Reconciliação mapas/IVA',reconciled?'Totais coincidentes':'Não confirmada'],['Consulta gerada em',r.generated_at]];
 const sections=[{title:'Mapa de vendas documentadas',columns:['Data','Tipo','Documento','Filial','Cliente','NUIT','Base (MT)','IVA (MT)','Total (MT)','Contabilizado','ID'],rows:r.sales.map(x=>[x.date,x.type,x.number,x.branch,x.customer,x.nuit,m(x.net),m(x.vat),m(x.gross),x.posted?'Sim':'Não',x.id])},{title:'Mapa de compras, despesas e anulações',columns:['Data registo','Tipo','Filial','Fornecedor / descrição','NUIT','Documento','Base (MT)','IVA (MT)','Total (MT)','Dedução indicada (MT)','Dedução contabilizada (MT)','Estado','Data lançamento','ID lançamento','ID origem'],rows:r.inputs.map(x=>[x.date,MAP_TYPES[x.kind],x.branch,x.label,x.nuit,x.number,m(x.net),m(x.vat),m(x.gross),m(x.declared_deductible),m(x.posted_deductible),!x.valid?'Dados incompletos':!x.entry_id?'Por contabilizar':x.entry_date!==x.date||x.declared_deductible!==x.posted_deductible?'Divergência':'Contabilizado',x.entry_date,x.entry_id,x.id])}];
 if(r.vat){const v=vatDocumentData(r.vat);sections.push({title:'Mapa de IVA — controlo',columns:['Rubrica','Valor'],rows:v.summary},...v.sections);
  if(r.vat.closed)sections.push({title:'Encerramento contabilístico',columns:['Rubrica','Valor'],rows:[['Crédito anterior utilizado',m(r.vat.prior_credit_cents)],['IVA a pagar',m(r.vat.closed_payable)],['Crédito a reportar',m(r.vat.closed_credit)],['Lançamento',r.vat.closing_entry_id],['Encerrado em',r.vat.closed_at]]});
 }else sections.push({title:'Mapa de IVA',columns:['Estado'],rows:[['Apuramento indisponível para este período/regime. Não equivale a IVA zero.']]});
 return {title:'Mapas mensais de vendas, compras e IVA — preparação',period:r.from+' a '+r.to,summary,sections};
}
export function monthlyFiscalMapCSV(r,index){
 const p=monthlyFiscalMapData(r),s=p.sections[index];
 if(!s)throw Error('Mapa inexistente.');
 const safe=v=>{let s=String(v??'');if(/^[\s]*[=+\-@\t\r\n]/.test(s)&&!/^-\d+,\d{2} MT$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 // Include warning and reporting scope on every exported row, including empty reports.
 const meta=[p.period,MAP_NOTICE,r.missing_sales,r.pending_inputs,r.summary.unposted];
 return '\uFEFF'+[['Período','Âmbito','Vendas sem factura','Entradas pendentes','Documentos por contabilizar',...s.columns],...(s.rows.length?s.rows:[Array(s.columns.length).fill('')]).map(row=>[...meta,...row])].map(row=>row.map(safe).join(';')).join('\r\n');
}
export function renderMonthlyFiscalMaps(fiscal,role='owner'){
 if(role!=='owner')return '';
 const r=fiscal?.monthlyMaps,parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit'}).formatToParts(new Date()),month=parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-maps"><h3 tabindex="-1">Mapas de vendas, compras e IVA</h3><p class="shop-help">'+esc(MAP_NOTICE)+'</p><form id="shop-fiscal-maps" class="shop-form"><label>Mês<input type="month" name="month" required value="'+esc(r?.from?.slice(0,7)||month)+'"></label><button type="submit" class="shop-submit">Gerar mapas</button></form>';
 if(!r)return html+'</section>';
 let p;try{p=monthlyFiscalMapData(r);}catch(e){return html+'<p role="alert">'+esc(e.message)+'</p></section>';}
 if(r.missing_sales||r.pending_inputs||r.summary.unposted||!r.vat)html+='<p role="alert">Mapas com pendências; não representam uma declaração fiscal validada.</p>';
 html+=p.summary.map(([k,v])=>'<p><strong>'+esc(k)+':</strong> '+esc(v)+'</p>').join('')+'<form id="shop-fiscal-maps-pdf"><button type="submit">Imprimir / Guardar PDF</button></form><form id="shop-fiscal-maps-xlsx"><button type="submit">Exportar Excel</button></form><form id="shop-fiscal-maps-csv" class="shop-form"><label>Mapa CSV<select name="section">'+p.sections.map((s,i)=>'<option value="'+i+'">'+esc(s.title)+'</option>').join('')+'</select></label><button type="submit">Exportar CSV</button></form>';
 for(const s of p.sections)html+='<h4>'+esc(s.title)+'</h4><p>'+s.rows.length+' linhas; pré-visualização das primeiras 20.</p><div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr>'+s.columns.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+s.rows.slice(0,20).map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 return html+'</section>';
}

export function glReportDocumentData(r){
 if(r?.kind==='monthly_fiscal_maps')return monthlyFiscalMapData(r);
 if(['invoice_register','correction_register'].includes(r?.kind))return invoiceRegisterDocumentData(r);
 if(r?.kind==='vat_assessment')return vatDocumentData(r);
 if(r?.kind==='trial_balance')return trialBalanceDocumentData(r);
 if(!r||r.complete!==true||!Array.isArray(r.rows)||r.rows.length!==r.row_count)throw Error('Relatório incompleto. Reduza o período ou seleccione uma filial/conta.');
 validateJournalLedger(r);
 const ledger=r.kind==='ledger',title=ledger?'Razão Geral — preparação':'Diário Contabilístico — preparação';
 const summary=[['Estado',GL_REPORT_NOTICE],['Filial',r.branch_name||'Filiais autorizadas'],['Conta',r.account?[r.account,r.account_name].filter(Boolean).join(' — '):'Todas'],['Lançamentos',r.entry_count],['Linhas',r.row_count],['Total a débito',glExactMoney(r.debit_cents)],['Total a crédito',glExactMoney(r.credit_cents)]];
 if(ledger)summary.push(['Saldo inicial',glBalance(r.opening_cents)],['Saldo final',glBalance(r.closing_cents)]);
 // Exact decimal strings avoid losing cents to spreadsheet floating-point limits.
 const columns=['Data','Lançamento / referência','Filial','Conta','Designação','Débito (MT)','Crédito (MT)',...(ledger?['Saldo acumulado (D/C)']:[])];
 const rows=r.rows.map(x=>[x.date,[x.entry_id,x.reference].filter(Boolean).join(' / '),x.branch,x.code,x.name,glExactMoney(x.debit_cents),glExactMoney(x.credit_cents),...(ledger?[glBalance(x.balance_cents)]:[])]);
 return {title,period:r.from+' a '+r.to,summary,sections:[{title:'Movimentos contabilísticos',columns,rows}]};
}
export function glReportPrintHTML(r,branding={},sourceHash=''){
 const p=glReportDocumentData(r);branding=branding||{};
 p.summary.push(['Versão do cliente',softwareVersionLabel()],['Revisão Git',SOFTWARE_BUILD.revision||'Não confirmada']);
 if(sourceHash)p.summary.push(['SHA-256 dos dados de origem (não do PDF)',sourceHash]);
 return brandedDocumentHTML({branding,landscape:true,title:p.title,subtitle:p.period,meta:p.summary,sections:p.sections});
}
export function renderGLReports(fiscal,role='owner'){
 if(role!=='owner')return '';
 const pgc=fiscal?.pgc,gl=fiscal?.gl;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-ledger"><h3 tabindex="-1">Diário contabilístico, Razão Geral e Balancete</h3><p class="shop-help">'+esc(GL_REPORT_NOTICE)+'</p>';
 if(!pgc?.plan||!gl||pgc.businessId!==gl.businessId)return html+'<p>Inicialize o PGC e actualize a contabilidade na secção anterior.</p></section>';
 const r=fiscal.glReport?.business_id===pgc.businessId?fiscal.glReport:null;
 const f=fiscal.glReportFilter||{},today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Maputo'}),date=/^\d{4}-\d{2}-\d{2}$/.test(today)?today:new Date().toISOString().slice(0,10);
 html+='<form id="shop-gl-report" class="shop-form"><label>Relatório<select name="kind"><option value="journal"'+(f.kind!=='ledger'&&f.kind!=='trial_balance'?' selected':'')+'>Diário contabilístico</option><option value="ledger"'+(f.kind==='ledger'?' selected':'')+'>Razão Geral por conta</option><option value="trial_balance"'+(f.kind==='trial_balance'?' selected':'')+'>Balancete analítico</option></select></label><label>De<input type="date" name="from" required value="'+esc(f.from||date.slice(0,7)+'-01')+'"></label><label>Até<input type="date" name="to" required value="'+esc(f.to||date)+'"></label>'+
 '<label>Filial<select name="branch"><option value="">Todas as filiais autorizadas</option>'+((gl.branches||[]).map(b=>'<option value="'+esc(b.id)+'"'+(f.branch===b.id?' selected':'')+'>'+esc(b.name)+'</option>').join(''))+'</select></label>'+
 '<label>Conta (obrigatória no Razão)<select name="account"><option value="">Todas as contas</option>'+((pgc.accounts||[]).filter(a=>a.postable).map(a=>'<option value="'+esc(a.code)+'"'+(f.account===a.code?' selected':'')+'>'+esc(a.code+' — '+a.name)+'</option>').join(''))+'</select></label><label><input type="checkbox" name="include_zero"'+(f.includeZero?' checked':'')+'> Incluir contas sem movimento (balancete)</label><button type="submit" class="shop-submit">Gerar relatório</button></form>';
 if(!r)return html+'</section>';
 if(r.kind==='trial_balance')return html+renderTrialBalance(r,fiscal.glReportPage)+'</section>';
 const ledger=r.kind==='ledger';
 html+='<h4>'+esc(ledger?'Razão Geral — '+r.account:'Diário contabilístico')+'</h4><p>'+esc(r.from+' a '+r.to)+' · '+esc(r.branch_name)+'</p><p>Lançamentos: '+esc(r.entry_count)+' · Linhas: '+esc(r.row_count)+'</p><p>Total a débito: '+esc(glExactMoney(r.debit_cents))+' · Total a crédito: '+esc(glExactMoney(r.credit_cents))+'</p>'+
 (ledger?financeSummary('Saldos da conta',[['Saldo inicial',glBalance(r.opening_cents)],['Saldo final',glBalance(r.closing_cents)]],'Saldos apresentados pelo Razão Geral.'):'<p class="fiscal-status" data-tone="'+(r.debit_cents===r.credit_cents?'success':'warning')+'">'+esc(r.debit_cents===r.credit_cents?'Movimentos equilibrados':'Atenção: movimentos desequilibrados')+'</p>')+
 financeSummary('Movimentos do período',[['Total a débito',glExactMoney(r.debit_cents)],['Total a crédito',glExactMoney(r.credit_cents)]],'Valores do relatório contabilístico.')+
 (r.complete!==true?'<p role="alert">Mais de 2.000 linhas. Os totais abrangem todo o período, mas a exportação está bloqueada. Reduza o período ou seleccione uma filial ou conta.</p>':'<form id="shop-gl-report-pdf"><button type="submit">Imprimir / Guardar PDF</button></form><form id="shop-gl-report-xlsx"><button type="submit">Exportar Excel</button></form>');
 const page=Math.max(0,Math.min(Number.isInteger(fiscal.glReportPage)?fiscal.glReportPage:0,Math.max(0,Math.ceil(r.rows.length/50)-1)));
 html+='<div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr><th>Data</th><th>Documento / lançamento</th><th>Filial</th><th>Conta</th><th>Débito</th><th>Crédito</th>'+(ledger?'<th>Saldo</th>':'')+'</tr></thead><tbody>'+r.rows.slice(page*50,page*50+50).map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(x.reference||x.entry_id)+'<br><small>'+esc(x.description)+'</small></td><td>'+esc(x.branch)+'</td><td>'+esc(x.code)+' — '+esc(x.name)+'</td><td>'+esc(glExactMoney(x.debit_cents))+'</td><td>'+esc(glExactMoney(x.credit_cents))+'</td>'+(ledger?'<td>'+esc(glBalance(x.balance_cents))+'</td>':'')+'</tr>').join('')+'</tbody></table></div><p>Página '+esc(page+1)+' de '+esc(Math.max(1,Math.ceil(r.rows.length/50)))+'</p><form id="shop-gl-report-page" class="shop-form"><label>Página<input name="page" type="number" min="1" max="'+Math.max(1,Math.ceil(r.rows.length/50))+'" value="'+(page+1)+'" required></label><button type="submit">Ir para página</button></form>';
 return html+'</section>';
}


export function renderFiscalRuleHistory(fiscal,role='owner'){
 if(role!=='owner')return '';
 const h=fiscal?.ruleHistory;
 const state=v=>v==null?'—':Object.entries(v).filter(([k])=>k!=='business_id').map(([k,x])=>k+': '+(x==null?'—':typeof x==='object'?JSON.stringify(x):String(x))).join(' · ');
 let html='<section class="shop-box"><h3>Histórico das regras fiscais</h3><p class="shop-help">Registo de alterações a taxas, regimes, categorias e produtos. Não altera vendas anteriores.</p><form id="shop-fiscal-history"><input type="hidden" name="page" value="0"><button type="submit">Consultar histórico</button></form>';
 if(!h)return html+'</section>';
 html+='<p>Página '+(h.page+1)+'</p><div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr><th>Data</th><th>Tipo / referência</th><th>Operação</th><th>Antes</th><th>Depois</th><th>Utilizador (ID)</th></tr></thead><tbody>'+h.rows.map(r=>'<tr><td>'+esc(r.changed_at)+'</td><td>'+esc(r.scope+' / '+r.record_key)+'</td><td>'+esc(r.action)+'</td><td>'+esc(state(r.before_state))+'</td><td>'+esc(state(r.after_state))+'</td><td>'+esc(r.actor_id||'Sistema')+'</td></tr>').join('')+'</tbody></table></div>';
 if(!h.rows.length)html+='<p>Sem alterações registadas nesta página.</p>';
 if(h.page>0)html+='<form id="shop-fiscal-history-prev"><input type="hidden" name="page" value="'+(h.page-1)+'"><button type="submit">Anterior</button></form>';
 if(h.more)html+='<form id="shop-fiscal-history-next"><input type="hidden" name="page" value="'+(h.page+1)+'"><button type="submit">Seguinte</button></form>';
 return html+'</section>';
}


export function validateFiscalInterchangeSource(r){
 if(r?.kind!=='internal_fiscal_source'||r.official_saft!==false||r.submission_allowed!==false||typeof r.payload_text!=='string'||!r.counts||!r.quality)throw Error('Extracção inválida.');
 const p=JSON.parse(r.payload_text);
 if(p?.format!=='pronto-internal-fiscal-source'||p.version!==1||p.official_saft!==false||p.submission_allowed!==false||p.schema_status!=='AT_XSD_NOT_VERIFIED'||p.identity?.business_id!==r.business_id||p.from!==r.from||p.to!==r.to)throw Error('Origem fiscal inconsistente.');
 for(const k of ['documents','purchases','expenses'])if(!Array.isArray(p[k])||p[k].length!==r.counts[k]||p.counts?.[k]!==r.counts[k])throw Error('Contagem inconsistente: '+k);
 if(!Array.isArray(p.journal)||p.journal.length!==r.counts.entries||p.counts?.entries!==r.counts.entries||p.journal.some(e=>!Array.isArray(e.lines))||p.journal.reduce((n,e)=>n+e.lines.length,0)!==r.counts.entry_lines||p.counts?.entry_lines!==r.counts.entry_lines)throw Error('Diário incompleto.');
 return r.payload_text;
}
export function renderFiscalInterchange(fiscal,role='owner'){
 if(role!=='owner')return '';
 const r=fiscal?.interchangeSource,parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit'}).formatToParts(new Date()),month=parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-interchange"><h3 tabindex="-1">SAF-T — modelo de referência PT</h3><p class="shop-help">XML de referência 1.04_01 adaptado a Moçambique. Validação e homologação pela AT pendentes. Não é um ficheiro oficial para submissão.</p><p class="shop-help">Extracção interna de dados originais para futura conversão ao formato oficial. Inclui documentos, compras, despesas, contas, diário e apuramento disponível.</p><form id="shop-fiscal-interchange" class="shop-form"><label>Mês<input name="month" type="month" required value="'+esc(r?.from?.slice(0,7)||month)+'"></label><button type="submit" class="shop-submit">Preparar dados de origem</button></form>';
 if(!r)return html+'</section>';
 try{validateFiscalInterchangeSource(r);}catch(e){return html+'<p role="alert">'+esc(e.message)+'</p></section>';}
 const c=r.counts,q=r.quality;
 html+='<p>Período: '+esc(r.from+' a '+r.to)+'</p>'+[['Documentos emitidos',c.documents],['Compras',c.purchases],['Despesas',c.expenses],['Lançamentos',c.entries],['Linhas do diário',c.entry_lines],['Documentos inválidos',q.invalid_documents],['Vendas sem factura',q.missing_sales],['Entradas pendentes',q.pending_inputs],['NUIT configurado',q.nuit_present?'Sim':'Não']].map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join('');
 return html+'<p>Limitações: data da factura do fornecedor, autofacturação e esquema oficial ainda não suportados. Dados para análise técnica, não para submissão.</p><form id="shop-fiscal-interchange-download"><button type="submit">Descarregar dados internos JSON</button></form><form id="shop-fiscal-interchange-xml"><button type="submit" class="shop-submit">Exportar SAF-T — modelo de referência PT (XML)</button></form></section>';
}


export function renderFiscalIntegrity(fiscal,role='owner'){
 if(role!=='owner')return '';
 const m=fiscal?.integrityManifest;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-integrity"><h3 tabindex="-1">Validação de integridade dos ficheiros</h3><p class="shop-help">Os ficheiros XML, JSON, CSV e Excel fiscais têm um comprovativo SHA-256 disponível nesta secção e no histórico de exportações. Guarde o comprovativo separadamente. Este controlo não é assinatura digital ou validação oficial da AT. Para PDF de impressão, o hash identifica os dados de origem, não os bytes do PDF final.</p>';
 if(m)html+='<p>Último ficheiro: '+esc(m.filename)+'</p><p>SHA-256: <code style="overflow-wrap:anywhere">'+esc(m.sha256)+'</code></p><form id="shop-fiscal-integrity-manifest"><button type="submit">Descarregar comprovativo de integridade</button></form>';
 return html+'<form id="shop-fiscal-integrity-verify" class="shop-form"><label>Ficheiro fiscal<input type="file" name="file" required></label><label>Comprovativo JSON original<input type="file" name="manifest" accept=".json,application/json" required></label><button type="submit">Verificar integridade</button></form>'+(fiscal?.integrityResult?'<p role="status">'+esc(fiscal.integrityResult)+'</p>':'')+'</section>';
}

export function renderFiscalExportHistory(fiscal,role='owner'){
 if(role!=='owner')return '';
 const h=fiscal?.exportHistory;
 let html='<section class="shop-box fiscal-workspace-panel" id="fiscal-exports"><h3 tabindex="-1">Histórico de exportações fiscais</h3><p class="shop-help">Registo protegido das preparações de exportação, com data e utilizador registados pelo servidor. O hash dos ficheiros é calculado no navegador. Não comprova a conclusão da descarga, autenticidade fiscal ou entrega à AT. Para PDF, identifica os dados de origem.</p><form id="shop-fiscal-export-history"><input type="hidden" name="page" value="0"><button type="submit">Consultar histórico</button></form>';
 if(!h)return html+'</section>';
 html+='<p>Página '+(h.page+1)+'</p><div class="fiscal-table-wrap" style="overflow-x:auto"><table class="shop-table fiscal-data-table"><thead><tr><th>Data</th><th>Utilizador (ID)</th><th>Relatório / período</th><th>Ficheiro</th><th>SHA-256</th><th>Tamanho</th><th>Referência</th></tr></thead><tbody>';
 for(const x of h.rows)html+='<tr><td>'+esc(x.recorded_at)+'</td><td>'+esc(x.actor_id)+'</td><td>'+esc(x.report_kind+' / '+x.period_from+' a '+x.period_to)+'</td><td>'+esc(x.filename)+'</td><td><code style="overflow-wrap:anywhere">'+esc(x.sha256)+'</code><p>'+esc(x.hash_scope==='file_bytes'?'Bytes do ficheiro':'Dados de origem')+'</p></td><td>'+esc(x.byte_length==null?'Não aplicável':x.byte_length+' bytes')+'</td><td>'+esc(x.id)+(x.hash_scope==='file_bytes'?'<form id="shop-fiscal-export-proof-'+esc(x.id)+'" data-export-id="'+esc(x.id)+'"><button type="submit">Comprovativo</button></form>':'')+'</td></tr>';
 html+='</tbody></table></div>';
 if(!h.rows.length)html+='<p>Sem exportações registadas.</p>';
 for(const [show,p,label] of [[h.page>0,h.page-1,'Anterior'],[h.more,h.page+1,'Seguinte']])if(show)html+='<form id="shop-fiscal-export-history-page-'+p+'"><input type="hidden" name="page" value="'+p+'"><button type="submit">'+label+'</button></form>';
 return html+'</section>';
}
export function renderFiscalSettings({fiscal,role='owner'}={}){
 const s=fiscal?.settings||{taxRegime:'not_registered',pricesIncludeVat:true,effectiveFrom:new Date().toISOString().slice(0,10),defaultRateBps:1600};
 const rules=fiscal?.rules||[];
 return (role==='owner'?'<section class="shop-box fiscal-workspace-index"><h3>Centro fiscal e contabilístico</h3><p class="shop-help">Acesso rápido às secções de preparação, gestão e consulta. A autorização de emissão permanece sob controlo central.</p><nav class="fiscal-workspace-nav" aria-label="Secções financeiras e fiscais"><button type="button" data-finance-jump="fiscal-overview">Enquadramento</button><button type="button" data-finance-jump="fiscal-series">Séries fiscais</button><button type="button" data-finance-jump="fiscal-documents">Documentos</button><button type="button" data-finance-jump="fiscal-pgc">Plano de contas</button><button type="button" data-finance-jump="fiscal-ledger">Diário e balancete</button><button type="button" data-finance-jump="fiscal-vat">IVA</button><button type="button" data-finance-jump="fiscal-register">Registo fiscal</button><button type="button" data-finance-jump="fiscal-maps">Mapas mensais</button><button type="button" data-finance-jump="fiscal-interchange">SAF-T de referência</button><button type="button" data-finance-jump="fiscal-integrity">Integridade</button><button type="button" data-finance-jump="fiscal-exports">Histórico de exportações</button></nav></section>':'')+'<section class="shop-box fiscal-workspace-panel" id="fiscal-overview"><h3 tabindex="-1">Enquadramento fiscal da empresa</h3>'+
  '<p class="shop-help">Estas definições são independentes por empresa e aplicam-se às vendas futuras. Confirme o enquadramento e as taxas com o contabilista antes de activar o cálculo fiscal.</p>'+
  '<form id="shop-fiscal-settings-form" class="shop-form">'+
  '<label>Enquadramento<select name="tax_regime">'+regimes.map(([v,l])=>'<option value="'+v+'"'+(s.taxRegime===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
  '<label>Data de início das regras<input type="date" name="effective_from" required value="'+esc(s.effectiveFrom)+'"></label>'+
  vatCatalogSummary(fiscal?.catalog)+
  '<label class="shop-check-label"><input type="checkbox" checked disabled> O preço final do catálogo inclui IVA. No inventário pode introduzir um preço sem IVA; o servidor calcula o preço final.</label>'+
  '<h4>Regras fiscais por categoria</h4><p class="shop-help">Uma regra por linha: categoria | tratamento | fundamento legal (quando aplicável). A taxa é calculada pelo catálogo central.</p>'+
  '<textarea name="category_rules" rows="5" maxlength="12000" placeholder="Mercadorias | standard |&#10;Serviços elegíveis | reduced |&#10;Operação isenta | exempt | Artigo legal aplicável">'+
  esc(rules.map(r=>[r.category,r.treatment,r.exemptionReason].join(' | ')).join('\n'))+'</textarea>'+
  '<p class="shop-help">Tratamentos: standard, reduced, exempt e out_of_scope. Indique fundamento legal específico para isenção e não sujeição. Taxa personalizada não permitida. O tratamento individual do produto terá prioridade sobre a categoria.</p>'+
  '<button type="submit" class="shop-submit"'+(role==='owner'&&fiscal?.catalog?'':' disabled')+'>Guardar configuração fiscal</button></form></section>'+
  '<section class="shop-box"><h3>Identificação da versão do software</h3><p>'+esc(softwareVersionLabel())+'</p><p>Revisão Git: '+esc(SOFTWARE_BUILD.revision||'Não confirmada')+'</p><p>Compilação UTC: '+esc(SOFTWARE_BUILD.built_at||'Não identificada')+'</p><p>SHA-256 dos conteúdos antes da identificação da compilação: <code style="overflow-wrap:anywhere">'+esc(SOFTWARE_BUILD.source_sha256||'Não disponível')+'</code></p><p class="shop-help">Versão do cliente web; não comprova versão da base de dados nem homologação pela AT.</p></section>'+
  '<section class="shop-box"><h3>Estado do módulo fiscal</h3>'+
  '<p class="shop-help">'+(fiscal?.settings?'Configuração fiscal carregada. As alterações serão aplicadas apenas às novas vendas.':'Ainda não existe configuração fiscal guardada para esta empresa.')+'</p>'+
  '<p class="shop-help">A configuração fiscal não transforma o comprovativo actual numa factura fiscal certificada. A emissão de documentos fiscais depende de validação legal e integração própria.</p></section>'+renderFiscalSeries(fiscal,role)+renderFiscalWorkbench(fiscal,role)+renderPGC(fiscal,role)+renderGLConfig(fiscal,role)+renderGLReports(fiscal,role)+renderVATAssessment(fiscal,role)+renderFiscalRuleHistory(fiscal,role)+renderInvoiceRegister(fiscal,role)+renderMonthlyFiscalMaps(fiscal,role)+renderFiscalInterchange(fiscal,role)+renderFiscalIntegrity(fiscal,role)+renderFiscalExportHistory(fiscal,role);
}
export function parseFiscalSettingsForm(form,catalog){
 const f=new FormData(form),rules=[],effective=String(f.get('effective_from')||'');
 for(const line of String(f.get('category_rules')||'').split(/\r?\n/)){
  if(!line.trim())continue;
  const parts=line.split('|').map(x=>x.trim()),[category='',treatment='',reason='']=parts;
  if(!category||!['standard','reduced','exempt','out_of_scope'].includes(treatment)||parts.length>3)throw Error('Regra fiscal inválida: '+line);
  if(['exempt','out_of_scope'].includes(treatment)?reason.length<3:!!reason)throw Error('Confirme o fundamento legal da regra: '+category);
  rules.push({category,treatment,rate_bps:vatCatalogRate(catalog,treatment,effective),exemption_reason:reason||null});
 }
 if(rules.length>200)throw Error('Máximo de 200 regras por empresa.');
 return {tax_regime:String(f.get('tax_regime')||''),effective_from:effective,
  default_rate_bps:vatCatalogRate(catalog,'standard',effective),prices_include_vat:true,category_rules:rules};
}
