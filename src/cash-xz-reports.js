const integer=n=>Number.isSafeInteger(n);
const unsigned=n=>integer(n)&&n>=0;
const nullable=n=>n===null||integer(n);
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const monetary=x=>x&&unsigned(x.count)&&unsigned(x.gross_cents)&&nullable(x.net_cents)&&nullable(x.vat_cents)&&(x.net_cents===null?x.vat_cents===null:x.vat_cents!==null&&x.net_cents+x.vat_cents===x.gross_cents);
export function normalizeXZ(r,scope){
 if(!r||typeof r.available!=='boolean'||r.official_fiscal!==false||r.kind!==scope.kind||r.session_id!==scope.session||r.business_id!==scope.business||r.branch_id!==scope.branch)throw Error('cash_xz_response');
 if(!r.available){if(r.kind!=='Z')throw Error('cash_xz_response');return r;}
 const c=r.cash;
 if(!iso(r.generated_at)||!iso(r.opened_at)||typeof r.terminal!=='string'||typeof r.operator_id!=='string'||r.coverage!=='session_only'||!monetary(r.sales)||!unsigned(r.sales.discount_cents)||!unsigned(r.sales.other_status_count)||!monetary(r.returns)||!c||!['opening_cash_cents','sales_cash_cents','debt_cash_cents','movements_in_cents','movements_out_cents'].every(k=>unsigned(c[k]))||!integer(c.expected_cash_cents)||c.expected_cash_cents!==c.opening_cash_cents+c.sales_cash_cents+c.debt_cash_cents+c.movements_in_cents-c.movements_out_cents||!c.payments_by_method||typeof c.payments_by_method!=='object'||Array.isArray(c.payments_by_method)||!Object.values(c.payments_by_method).every(unsigned)||!nullable(r.expected_cents)||!nullable(r.counted_cents)||!nullable(r.difference_cents)||r.reconciled!==(r.expected_cents!==null&&r.expected_cents===c.expected_cash_cents))throw Error('cash_xz_response');
 if(r.kind==='X'&&(r.closed_at!==null||r.counted_cents!==null||r.difference_cents!==null||!r.reconciled))throw Error('cash_xz_response');
 if(r.kind==='Z'&&(!iso(r.closed_at)||r.difference_cents!==(r.counted_cents!==null&&r.expected_cents!==null?r.counted_cents-r.expected_cents:null)))throw Error('cash_xz_response');
 return r;
}
const money=c=>c===null?'Não apurado':(c/100).toFixed(2)+' MT';
const time=s=>s?new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'}):'—';
export function xzRows(r){
 if(!r.available)throw Error('cash_xz_unavailable');
 const c=r.cash;
 return [['Relatório',r.kind+' — PREPARAÇÃO / NÃO FISCAL'],['Âmbito','Uma sessão; não inclui vendas sem sessão nem outras sessões'],['Empresa',r.business_id],['Filial',r.branch_id],['Sessão',r.session_id],['Terminal',r.terminal],['Operador',r.operator_id],['Abertura',time(r.opened_at)],['Consulta / captura',time(r.generated_at)],['Encerramento',time(r.closed_at)],['Tipo de fecho',r.close_type||'—'],['Responsável pelo fecho',r.closed_by||'—'],['Registos de venda',String(r.sales.count)],['Registos com estado não completed',String(r.sales.other_status_count)],['Total de registos de venda',money(r.sales.gross_cents)],['Descontos registados',money(r.sales.discount_cents)],['Base de vendas registada',money(r.sales.net_cents)],['IVA de vendas registado',money(r.sales.vat_cents)],['Registos de devolução',String(r.returns.count)],['Total de devoluções registadas',money(r.returns.gross_cents)],['Base de devoluções registada',money(r.returns.net_cents)],['IVA de devoluções registado',money(r.returns.vat_cents)],['Fundo inicial',money(c.opening_cash_cents)],['Vendas recebidas em numerário',money(c.sales_cash_cents)],['Cobranças em numerário',money(c.debt_cash_cents)],['Movimentos de entrada',money(c.movements_in_cents)],['Movimentos de saída (inclui reembolsos em numerário)',money(c.movements_out_cents)],...Object.entries(c.payments_by_method).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>['Recebimentos por meio: '+k,money(v)]),['Esperado calculado na captura',money(c.expected_cash_cents)],['Esperado oficial do fecho / consulta',money(r.expected_cents)],['Contado',money(r.counted_cents)],['Diferença',money(r.difference_cents)],['Conciliação do esperado',r.reconciled?'Coincidente':'Não apurada ou divergente'],['Aviso','Valores operacionais; não são prova de IVA liquidado, entrega à AT ou relatório fiscal homologado.']];
}
export const xzText=r=>xzRows(r).map(([k,v])=>k+': '+v).join('\n');
const cell=x=>{const s=String(x??'');return '"'+(/^[\s]*[=+@\-\t\r]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';};
export const xzCSV=r=>'\ufeff'+[['Campo','Valor'],...xzRows(r)].map(a=>a.map(cell).join(';')).join('\r\n');
