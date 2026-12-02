import {esc,MONEY} from './supabase-shop-core.js';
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
 return '<section class="shop-box"><h3>Séries e numeração fiscal</h3><p class="shop-help">Séries de âmbito geral da empresa. A numeração começa em zero e será atribuída pelo servidor na emissão. A emissão oficial permanece desactivada.</p>'+
 (unavailable?'<p class="shop-help">Séries indisponíveis. Actualize os dados com ligação à Internet.</p>':
 (series.length?series.map(s=>'<div class="shop-box"><strong>'+esc(s.document_type)+' '+esc(s.series_code)+'</strong><p>Ano: '+esc(s.fiscal_year)+' | Último número: '+esc(s.last_number)+' | '+esc(({draft:'Em preparação',active:'Activa',closed:'Encerrada'})[s.status]||s.status)+'</p>'+
 (role==='owner'&&s.status==='draft'?'<form class="shop-fiscal-series-activate shop-form"><input type="hidden" name="series_id" value="'+esc(s.id)+'"><button type="submit">Activar série</button></form>':'')+
 (role==='owner'&&s.status!=='closed'?'<form class="shop-fiscal-series-close shop-form"><input type="hidden" name="series_id" value="'+esc(s.id)+'"><button type="submit">Encerrar série</button></form>':'')+'</div>').join(''):'<p>Ainda não existem séries.</p>')+
 (role==='owner'?'<form id="shop-fiscal-series-create" class="shop-form"><label>Documento<select name="document_type">'+seriesTypes.map(([code,label])=>'<option value="'+code+'">'+label+'</option>').join('')+'</select></label><label>Código da série<input name="series_code" required maxlength="20" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,19}" placeholder="'+year+'A"></label><label>Ano fiscal<input type="number" name="fiscal_year" required min="'+year+'" max="'+(year+1)+'" value="'+year+'"></label><button type="submit" class="shop-submit">Criar série</button></form>':''))+'</section>';
}

const fiscalLabel=type=>Object.fromEntries(seriesTypes)[type]||'Documento fiscal';
const fiscalMoney=cents=>new Intl.NumberFormat('pt-MZ',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(cents||0)/100)+' MT';
const hidden=(name,value)=>'<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';
export function fiscalDocumentBody(d){
 if(!d||!Array.isArray(d.lines_snapshot))throw Error('fiscal_document_unavailable');
 const seller=d.seller_snapshot||{},customer=d.customer_snapshot||{},pay=d.payment_snapshot||{};
 const preview=d.preview===true||!d.document_number,receipt=d.document_type==='RC';
 return '<article class="fiscal-document">'+
 '<h2>'+esc(fiscalLabel(d.document_type))+'</h2>'+
 '<p><strong>'+esc(preview?'PRÉ-VISUALIZAÇÃO — SEM VALOR FISCAL':d.document_number)+'</strong></p>'+
 '<p>Data: '+esc(d.document_date||'')+'</p>'+
 '<h3>Emitente</h3><p>'+esc(seller.name)+'<br>NUIT: '+esc(seller.nuit||'—')+'<br>'+esc(seller.address||'')+'<br>'+esc(seller.branch||'')+'</p>'+
 '<h3>Cliente</h3><p>'+esc(customer.name||'Consumidor final')+(customer.nuit?'<br>NUIT: '+esc(customer.nuit):'')+'</p>'+
 '<table><thead><tr><th>Descrição</th><th>Qtd.</th><th>Preço unit.</th><th>IVA</th><th>Total</th></tr></thead><tbody>'+
 d.lines_snapshot.map(l=>'<tr><td>'+esc(l.description||'')+(l.exemption_reason?'<br><small>'+esc(l.exemption_reason)+'</small>':'')+'</td><td>'+esc(l.qty)+'</td><td>'+esc(l.unit_price_cents==null?'—':fiscalMoney(l.unit_price_cents))+'</td><td>'+esc(receipt?'—':(Number(l.rate_bps||0)/100)+'% / '+fiscalMoney(l.vat_cents))+'</td><td>'+esc(fiscalMoney(l.total_cents))+'</td></tr>').join('')+
 '</tbody></table>'+
 (receipt?'<p>Liquidação de factura. Não representa uma nova venda nem novo IVA.</p>':'<p>Base tributável: '+esc(fiscalMoney(d.net_cents))+'<br>IVA: '+esc(fiscalMoney(d.vat_cents))+'</p>')+
 '<h3>Total: '+esc(fiscalMoney(d.total_cents))+'</h3><p>Pagamento: '+esc(pay.method||'—')+' | '+esc(fiscalMoney(pay.amount_cents))+'</p>'+
 (preview?'<p>Documento de preparação. Não constitui factura ou recibo emitido.</p>':'')+'</article>';
}
export function fiscalDocumentPrintHTML(d){
 return '<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>'+esc(fiscalLabel(d.document_type))+'</title><style>@page{size:A4;margin:16mm}body{font:14px Arial,sans-serif;color:#18232d;margin:24px}h2,h3{margin:16px 0 8px}p{line-height:1.5}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #bbb;padding:8px;text-align:left}tr{break-inside:avoid}thead{display:table-header-group}@media print{body{margin:0}.print{display:none}}</style></head><body><button class="print" onclick="window.print()">Imprimir / Guardar PDF</button>'+fiscalDocumentBody(d)+'</body></html>';
}
export function renderFiscalWorkbench(fiscal,role='owner'){
 if(role!=='owner')return '';
 const w=fiscal?.workbench;
 let html='<section class="shop-box"><h3>Facturas e recibos</h3><p class="shop-help">Consulte vendas elegíveis, pagamentos e documentos emitidos. A pré-visualização não consome números fiscais.</p><form id="shop-fiscal-refresh"><button type="submit">Actualizar documentos</button></form>';
 if(!w)return html+'<p>Carregue os documentos com ligação à Internet.</p></section>';
 html+='<p><strong>'+ (w.issuance_enabled===true?'Emissão autorizada':'Emissão oficial bloqueada — preparação para a AT')+'</strong></p>';
 const active=Array.isArray(fiscal.series)?fiscal.series:[];
 const year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Africa/Maputo'}).format(new Date()));
 function sources(rows){
  return rows.length?rows.map(r=>{
   const series=active.filter(s=>s.status==='active'&&s.document_type===r.document_type&&Number(s.fiscal_year)===year&&(!s.branch_id||s.branch_id===r.branch_id));
   return '<div class="shop-box"><strong>'+esc(fiscalLabel(r.document_type))+' · '+esc(r.customer||'Consumidor final')+'</strong><p>'+esc(String(r.created_at||'').slice(0,10))+' | '+esc(fiscalMoney(r.total_cents))+'</p>'+
   '<form class="shop-fiscal-preview">'+hidden('source_id',r.id)+hidden('document_type',r.document_type)+'<button type="submit">Pré-visualizar</button></form>'+
   (w.issuance_enabled===true&&series.length?'<form class="shop-fiscal-issue shop-form">'+hidden('source_id',r.id)+hidden('document_type',r.document_type)+'<label>Série<select name="series_id">'+series.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.series_code)+'</option>').join('')+'</select></label><button class="shop-submit" type="submit">Emitir documento</button></form>':'')+'</div>';
  }).join(''):'<p>Nenhum registo elegível.</p>';
 }
 html+='<h4>Vendas por facturar (até 100 recentes)</h4>'+sources(Array.isArray(w.sales)?w.sales:[]);
 html+='<h4>Pagamentos por emitir recibo (até 100 recentes)</h4>'+sources(Array.isArray(w.payments)?w.payments:[]);
 html+='<h4>Histórico fiscal (até 100 recentes)</h4>'+((w.documents||[]).length?w.documents.map(d=>'<div class="shop-box"><strong>'+esc(d.document_number)+'</strong><p>'+esc(d.customer||'')+' | '+esc(fiscalMoney(d.total_cents))+'</p><form class="shop-fiscal-history">'+hidden('document_id',d.id)+'<button type="submit">Consultar / imprimir</button></form></div>').join(''):'<p>Nenhum documento emitido.</p>');
 if(fiscal.preview)html+='<section class="shop-box">'+fiscalDocumentBody(fiscal.preview)+'<form id="shop-fiscal-print"><button class="shop-submit" type="submit">Imprimir / Guardar PDF</button></form></section>';
 return html+'</section>';
}

export function renderFiscalSettings({fiscal,role='owner'}={}){
 const s=fiscal?.settings||{taxRegime:'not_registered',pricesIncludeVat:true,effectiveFrom:new Date().toISOString().slice(0,10),defaultRateBps:1600};
 const rules=fiscal?.rules||[];
 return '<section class="shop-box"><h3>Enquadramento fiscal da empresa</h3>'+
  '<p class="shop-help">Estas definições são independentes por empresa e aplicam-se às vendas futuras. Confirme o enquadramento e as taxas com o contabilista antes de activar o cálculo fiscal.</p>'+
  '<form id="shop-fiscal-settings-form" class="shop-form">'+
  '<label>Enquadramento<select name="tax_regime">'+regimes.map(([v,l])=>'<option value="'+v+'"'+(s.taxRegime===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
  '<label>Data de início das regras<input type="date" name="effective_from" required value="'+esc(s.effectiveFrom)+'"></label>'+
  '<label>Taxa padrão (%)<input name="default_rate" type="number" min="0" max="30" step="0.01" required value="'+(s.defaultRateBps/100).toFixed(2)+'"></label>'+
  '<label class="shop-check-label"><input type="checkbox" checked disabled> Os preços do catálogo incluem IVA (modo actual)</label>'+
  '<h4>Regras fiscais por categoria</h4><p class="shop-help">Uma regra por linha: categoria | tratamento | taxa (%) | motivo da isenção (quando aplicável). Exemplo: Livros | reduced | 5 |</p>'+
  '<textarea name="category_rules" rows="5" maxlength="12000" placeholder="Alimentação | standard | 16 |&#10;Livros | reduced | 5 |&#10;Serviços isentos | exempt | 0 | Base legal aplicável">'+
  esc(rules.map(r=>[r.category,r.treatment,(r.rateBps/100).toFixed(2),r.exemptionReason].join(' | ')).join('\n'))+'</textarea>'+
  '<p class="shop-help">Tratamentos: standard, reduced, exempt, out_of_scope ou custom. Para isenções, indique sempre o motivo. O tratamento individual do produto terá prioridade sobre a categoria.</p>'+
  '<button type="submit" class="shop-submit"'+(role==='owner'?'':' disabled')+'>Guardar configuração fiscal</button></form></section>'+
  '<section class="shop-box"><h3>Estado do módulo fiscal</h3>'+
  '<p class="shop-help">'+(fiscal?.settings?'Configuração fiscal carregada. As alterações serão aplicadas apenas às novas vendas.':'Ainda não existe configuração fiscal guardada para esta empresa.')+'</p>'+
  '<p class="shop-help">A configuração fiscal não transforma o comprovativo actual numa factura fiscal certificada. A emissão de documentos fiscais depende de validação legal e integração própria.</p></section>'+renderFiscalSeries(fiscal,role)+renderFiscalWorkbench(fiscal,role);
}
export function parseFiscalSettingsForm(form){
 const f=new FormData(form),rules=[];
 for(const line of String(f.get('category_rules')||'').split(/\r?\n/)){
  if(!line.trim())continue;
  const [category='',treatment='standard',rate='0',reason='']=line.split('|').map(x=>x.trim());
  const rateNumber=Number(rate.replace(',','.'));
  if(!category||!['standard','reduced','exempt','out_of_scope','custom'].includes(treatment)||
   !Number.isFinite(rateNumber)||rateNumber<0||rateNumber>30)throw Error('Regra fiscal inválida: '+line);
  rules.push({category,treatment,rate_bps:Math.round(rateNumber*100),exemption_reason:reason||null});
 }
 if(rules.length>200)throw Error('Máximo de 200 regras por empresa.');
 return {tax_regime:String(f.get('tax_regime')||''),effective_from:String(f.get('effective_from')||''),
  default_rate_bps:Math.round(Number(String(f.get('default_rate')||'').replace(',','.'))*100),
  prices_include_vat:true,category_rules:rules};
}
