import {esc} from './supabase-shop-core.js';
const money=c=>new Intl.NumberFormat('pt-MZ',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100)+' MT';
const safe=x=>Number.isSafeInteger(x)&&x>=0;
const types=Object.freeze([
 ['original_sale','Talão — Original / Venda','80 mm','O','V'],
 ['original_return','Talão — Original / Devolução','80 mm','O','D'],
 ['copy','Talão — Cópia','80 mm','C','V'],
 ['training','Talão — Treino','80 mm','T','V'],
 ['proforma','Talão — Pró-forma','80 mm','P','V'],
 ['invoice','Factura','A4',null,null],
 ['invoice_receipt','Factura-recibo','A4',null,null],
 ['receipt','Recibo de liquidação','A4',null,null],
 ['credit_note','Nota de crédito','A4',null,null],
 ['debit_note','Nota de débito','A4',null,null]
]);
export function summarizeFiscalTax(d){
 if(!d||!Array.isArray(d.lines_snapshot)||!d.lines_snapshot.length||!['net_cents','vat_cents','total_cents'].every(k=>safe(d[k])))return null;
 const groups=new Map();let net=0,vat=0,total=0;
 for(const l of d.lines_snapshot){
  if(!l||!['net_cents','vat_cents','total_cents','rate_bps'].every(k=>safe(l[k]))||l.rate_bps>10000||l.net_cents+l.vat_cents!==l.total_cents)return null;
  const reason=String(l.exemption_reason||''),key=JSON.stringify([l.rate_bps,reason]),g=groups.get(key)||{rate_bps:l.rate_bps,reason,net_cents:0,vat_cents:0,total_cents:0};
  g.net_cents+=l.net_cents;g.vat_cents+=l.vat_cents;g.total_cents+=l.total_cents;groups.set(key,g);
  net+=l.net_cents;vat+=l.vat_cents;total+=l.total_cents;
 }
 if(![net,vat,total].every(safe)||net!==d.net_cents||vat!==d.vat_cents||total!==d.total_cents)return null;
 return [...groups.values()].sort((a,b)=>a.rate_bps-b.rate_bps||a.reason.localeCompare(b.reason));
}
export function renderTaxBreakdown(d){
 const g=summarizeFiscalTax(d);
 if(!g)return '<p class="shop-help">Resumo por taxa indisponível: dados incompletos ou divergentes. Não usar como saída fiscal.</p>';
 return '<h4>Discriminação de IVA por taxa</h4><table><thead><tr><th>Taxa / fundamento</th><th>Base</th><th>IVA</th><th>Total</th></tr></thead><tbody>'+g.map(x=>'<tr><td>'+esc((x.rate_bps/100)+'%'+(x.reason?' — '+x.reason:''))+'</td><td>'+esc(money(x.net_cents))+'</td><td>'+esc(money(x.vat_cents))+'</td><td>'+esc(money(x.total_cents))+'</td></tr>').join('')+'</tbody></table>';
}
// Static evidence specimens only. No user input, real data, printing or AT codes.
// Fields with no approved source are explicitly unavailable, never fabricated.
export function renderRegulatoryModel(id){
 const t=types.find(x=>x[0]===id);if(!t)throw Error('regulatory_model_unknown');
 const [key,label,format,tr,tt]=t,receipt=key==='receipt',note=['credit_note','debit_note'].includes(key),nonpay=key==='invoice'||key==='proforma'||note;
 const d={net_cents:10000,vat_cents:1600,total_cents:11600,lines_snapshot:[{rate_bps:1600,net_cents:10000,vat_cents:1600,total_cents:11600}]};
 const placeholder=(name)=>'<p>'+esc(name)+': <strong>Por preencher via integração autorizada</strong></p>';
 return '<article class="fiscal-document" data-fiscal-model="'+esc(key)+'" style="max-width:'+ (format==='A4'?'720px':'320px')+';margin:12px auto;padding:12px;border:1px solid currentColor;overflow-wrap:anywhere">'+
 '<p><strong>MODELO DE TESTE — SEM VALOR FISCAL</strong></p><h3>'+esc(label)+'</h3><p>Formato de referência: '+esc(format)+'</p>'+
 '<p>Emitente: Empresa de demonstração<br>NUIT: não atribuído (teste)<br>Endereço: exemplo de apresentação<br>Software: Pronto POS — versão de preparação</p>'+
 '<p>Cliente: dados fictícios<br>NUIT do cliente: não preenchido'+(tr?' (opcional no talão, conforme art. 12)':' — validar requisitos da factura')+'</p>'+
 '<p>Data/hora: 03/12/2026 10:00:00 (exemplo)<br>Número / série: não atribuído<br>Operador: demonstração<br>Moeda: MZN</p>'+
 (tr?'<p>Tipo de talão: '+esc(tr)+' · Transacção: '+esc(tt)+'</p>':'')+
 (key==='copy'||key==='original_return'||note||receipt?'<p>Referência ao original: não atribuída (teste)</p>':'')+
 (note?'<p>Motivo: rectificação de demonstração</p>':'')+
 (receipt?'<p>Liquidação demonstrativa de factura anterior; não gera novo IVA.</p><p>Montante: '+esc(money(11600))+'</p>':
 '<table><thead><tr><th>Item</th><th>Qtd.</th><th>Unit. s/ IVA</th><th>Total</th></tr></thead><tbody><tr><td>Produto de teste</td><td>1</td><td>100,00 MT</td><td>116,00 MT</td></tr></tbody></table><p>Desconto: 0,00 MT<br>Itens: 1<br>Base: 100,00 MT<br>IVA: 16,00 MT<br><strong>Total: 116,00 MT</strong></p>'+renderTaxBreakdown(d))+
 (nonpay?'<p>Não constitui prova de pagamento.</p>':'<p>Pagamento de demonstração: numerário, 116,00 MT</p>')+
 (key==='training'||key==='proforma'?'<p><strong>'+esc(key==='training'?'TREINO':'PRÓ-FORMA')+' — NÃO FISCAL</strong></p>':'')+
 '<h4>Campos de integração fiscal (não emitidos)</h4>'+['Registo administrativo da máquina fiscal (RMF)','Contador da máquina (NRC)','Dados SGMF aplicáveis','Assinatura digital','Código de segurança (SCT, quando aplicável)','QR regulamentar','Menção legal aplicável'].map(placeholder).join('')+
 '<p><strong>MODELO DE TESTE — SEM VALOR FISCAL</strong></p></article>';
}
export function renderRegulatoryModelGallery(){
 return '<details class="shop-box"><summary>Modelos regulamentares — preparação para a AT</summary><p class="shop-help">Exemplos internos, sem emissão ou numeração. Seis modelos de referência do Anexo II do Diploma 24/2016, mais documentos complementares do Pronto POS. Valores e taxa apenas ilustrativos. A apresentação final depende da validação da AT.</p>'+types.map(([id,label])=>'<details><summary>'+esc(label)+'</summary>'+renderRegulatoryModel(id)+'</details>').join('')+'</details>';
}
