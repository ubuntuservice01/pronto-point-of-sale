import {renderFiscalJournal} from './fiscal-journal.js';
// Owner-only audit history. The RPC deliberately excludes arbitrary/raw payload
// which can contain customer PII, payment details or security metadata.
import {esc,MONEY} from './supabase-shop-core.js';
const fieldLabels={
 price_cents:'Preço',unit:'Unidade',stock:'Stock',min_stock:'Stock mínimo',
 active:'Activo',allow_fractional:'Venda fraccionada',status:'Estado',role:'Perfil',
 amount_cents:'Valor',total_cents:'Total',balance_cents:'Saldo',
 credit_limit_cents:'Limite de crédito',credit_blocked:'Crédito bloqueado',
 opening_cash_cents:'Fundo de abertura',counted_cash_cents:'Valor contado',
 opening_required:'Abertura obrigatória',blind_close:'Fecho cego',
 schedule_enabled:'Horário activo',start_time:'Início do horário',end_time:'Fim do horário',
 manual_mode:'Controlo manual',qty_delta:'Variação do stock',quantity:'Quantidade',qty:'Quantidade',
 due_on:'Vencimento',next_due_on:'Próxima data',repeat_months:'Repetição em meses',
 expires_at:'Validade',cancelled:'Cancelado',reversed_at:'Data de reversão',
 close_type:'Tipo de fecho',emergency_difference_cents:'Diferença de caixa',
 net_cents:'Base líquida',vat_cents:'IVA',net_amount_cents:'Base líquida',net_subtotal_cents:'Base líquida',vat_amount_cents:'IVA',deductible_vat_cents:'IVA dedutível',subtotal_cents:'Subtotal',discount_cents:'Desconto',unit_price_cents:'Preço unitário',line_total_cents:'Total da linha',unit_cost_cents:'Custo unitário',original_cents:'Valor original',balance_after_cents:'Saldo posterior',expected_cash_cents:'Caixa esperado',expected_at_close_cents:'Valor esperado no fecho',debit_cents:'Débito',credit_cents:'Crédito',prior_credit_cents:'Crédito anterior',payable_cents:'IVA a pagar',fiscal_rate_bps:'Taxa IVA (pontos base)',fiscal_treatment:'Tratamento fiscal',tax_regime:'Regime fiscal',prices_include_vat:'Preço inclui IVA',effective_from:'Vigência',default_rate_bps:'Taxa padrão (pontos base)',rate_bps:'Taxa (pontos base)',treatment:'Tratamento',enabled:'Activado',document_type:'Tipo documental',document_number:'Número documental',series_code:'Série',sequence_number:'Sequência',last_number:'Último número',fiscal_year:'Ano fiscal',document_date:'Data documental',entry_date:'Data de lançamento',month:'Mês',regime:'Regime contabilístico',template_version:'Versão do plano',code:'Código',account_code:'Conta',line_no:'Linha',line_count:'Número de linhas',source_kind:'Origem',line_role:'Natureza da linha',postable:'Movimentável',official:'Conta oficial',revenue_code:'Conta de proveitos',cash_code:'Conta caixa',bank_code:'Conta bancária',mpesa_code:'Conta M-Pesa',emola_code:'Conta e-Mola',report_kind:'Tipo de relatório',file_format:'Formato',hash_scope:'Âmbito do hash',byte_length:'Tamanho em bytes',period_from:'Início do período',period_to:'Fim do período',state:'Estado',direction:'Direcção',location_type:'Tipo de local',resellable:'Reintegrável no stock',state_purchase:'Compra estatal',paper_format:'Papel',thermal_layout:'Modelo do talão térmico',show_logo:'Mostrar logótipo',archived_at:'Arquivado em',removed_at:'Removido em',closed_at:'Encerrado em',received_at:'Recebido em',cancelled_at:'Cancelado em',blocked_at:'Bloqueado em',submitted_at:'Submetido em',reviewed_at:'Revisto em',approved_at:'Aprovado em',expires_on:'Validade',imported_count:'Importados'
};
const entityLabels={products:'Produto',customers:'Cliente',suppliers:'Fornecedor',
 expenses:'Despesa',expense_schedules:'Lembrete de despesa',purchases:'Compra',
 cash_sessions:'Sessão de caixa',cash_policies:'Regra de caixa',cash_movements:'Movimento de caixa',
 debts:'Dívida',debt_payments:'Cobrança',memberships:'Colaborador',
 staff_access_rules:'Acesso de colaborador',document_settings:'Modelo de documento',
 branches:'Filial',businesses:'Empresa',sales:'Venda',refunds:'Devolução',
 stock_transfers:'Transferência de stock',stock_movements:'Movimento de stock',
 subscriptions:'Subscrição',held_sales:'Venda suspensa',accounting_plans:'Plano contabilístico',batches:'Lote de stock',business_module_preferences:'Módulos da empresa',cash_difference_notes:'Nota de diferença de caixa',debt_ledger:'Movimento de dívida',fiscal_documents:'Documento fiscal',issued_fiscal_documents:'Documento fiscal emitido',fiscal_export_history:'Exportação fiscal',fiscal_sale_identity:'Identificação fiscal da venda',fiscal_settings:'Definições fiscais',fiscal_category_rules:'Regra fiscal de categoria',fiscal_series:'Série fiscal',gl_accounts:'Conta contabilística',gl_entries:'Lançamento contabilístico',gl_lines:'Linha contabilística',gl_posting_config:'Configuração contabilística',gl_vat_periods:'Período de IVA',payment_allocations:'Pagamento de venda',purchase_payments:'Pagamento de compra',return_headers:'Devolução',return_lines:'Linha de devolução',sale_items:'Linha de venda',stock_transfer_lines:'Linha de transferência',product_imports:'Importação de produtos',sale_receipt_preferences:'Preferências do recibo',fiscal_issue_release:'Autorização fiscal',restaurant_tables:'Mesa',restaurant_tabs:'Comanda',restock_requests:'Pedido de reposição',shift_count_settings:'Regras de contagem',shift_handovers:'Passagem de turno',stock_usage_incidents:'Consumo de stock',platform_payments:'Pagamento da plataforma'};
const safeScalar=x=>x===null||['string','number','boolean'].includes(typeof x);
const changesFor=e=>{
 if(typeof e.event!=='string'||!e.event.startsWith('record.'))return[];
 const before=e.before&&typeof e.before==='object'&&!Array.isArray(e.before)?e.before:{};
 const after=e.after&&typeof e.after==='object'&&!Array.isArray(e.after)?e.after:{};
 const changed=Array.isArray(e.changed_fields)?e.changed_fields:[];
 return changed.filter(key=>Object.hasOwn(fieldLabels,key)&&
  (Object.hasOwn(before,key)||Object.hasOwn(after,key))&&safeScalar(before[key]??null)&&safeScalar(after[key]??null)).map(key=>({
  field:key,label:fieldLabels[key],before:before[key]??null,after:after[key]??null
 }));
};
const eventTitle=name=>{
 if(eventNames[name])return eventNames[name];
 const match=/^record\.([a-z_]+)\.(insert|update|delete)$/.exec(name);
 if(!match)return name;
 return (entityLabels[match[1]]||match[1])+' — '+({insert:'criado(a)',update:'alterado(a)',delete:'eliminado(a)'})[match[2]];
};
const valueLabel=(value,field)=>value===null?'—':typeof value==='boolean'?(value?'Sim':'Não'):
 field==='thermal_layout'&&value==='retail'?'Supermercado':field==='thermal_layout'&&value==='standard'?'Padrão':
 field.endsWith('_cents')&&Number.isFinite(Number(value))?MONEY(Number(value)):
 String(value);
const describeChanges=e=>e.changes.map(x=>x.label+': '+valueLabel(x.before,x.field)+' → '+
 valueLabel(x.after,x.field)).join(' · ');
export function normalizeAuditSnapshot(raw){
 if(!raw||!Array.isArray(raw.events)||!Number.isInteger(raw.page)||
  typeof raw.has_more!=='boolean')throw Error('audit_snapshot_invalid');
 return {
  page:raw.page,hasMore:raw.has_more,limit:Number(raw.limit)||50,
  events:raw.events.filter(e=>e&&e.id&&e.event).map(e=>({
   id:String(e.id),event:String(e.event),actor:String(e.actor_name||'Operador'),
   actorId:e.actor_id?String(e.actor_id):null,
   createdAt:e.created_at,targetId:e.target_id?String(e.target_id):null,
   changes:changesFor(e),changedFields:Array.isArray(e.changed_fields)?e.changed_fields.filter(k=>typeof k==='string'&&Object.hasOwn(fieldLabels,k)):[]
  }))
 };
}
const eventNames={
 'team.staff_assigned':'Colaborador associado',
 'team.role_change':'Função de colaborador alterada',
 'team.suspend':'Acesso de colaborador suspenso',
 'team.reactivate':'Acesso de colaborador reactivado',
 'stock.transfer_send':'Transferência de stock expedida',
 'stock.transfer_receive':'Transferência de stock recebida',
 'stock.transfer_cancel':'Transferência de stock cancelada',
 'stock.csv_import':'Produtos importados por CSV',
 'finance.purchase_receive':'Compra de mercadorias',
 'finance.purchase_payment':'Pagamento a fornecedor',
 'finance.expense_add':'Despesa registada',
 'finance.expense_schedule_save':'Despesa recorrente programada',
 'pos.return_confirm':'Devolução registada',
 'pos.cash_move':'Movimento de caixa',
 'pos.hold_save':'Venda suspensa',
 'pos.hold_delete':'Venda suspensa eliminada'
};
const fmtDate=d=>{
 const value=new Date(d);
 return Number.isFinite(value.getTime())?value.toLocaleString('pt-PT',{timeZone:'Africa/Maputo',dateStyle:'short',timeStyle:'short'}):'—';
};
export function filterAuditEvents(snapshot,search=''){
 if(!snapshot)return[];
 const q=String(search).trim().toLocaleLowerCase();
 if(!q)return snapshot.events;
 return snapshot.events.filter(e=>eventTitle(e.event).toLocaleLowerCase().includes(q)||
  e.actor.toLocaleLowerCase().includes(q)||e.event.toLocaleLowerCase().includes(q)||String(e.targetId||'').toLocaleLowerCase().includes(q)||describeChanges(e).toLocaleLowerCase().includes(q));
}

export function renderAuditIntegrity(check=null){
 let html='<section class="shop-box"><h3>Integridade do histórico</h3><p class="shop-help">Cada evento de auditoria está ligado ao anterior por SHA-256. A verificação compara toda a cadeia desta empresa, os eventos de origem e a referência final guardada no servidor.</p><button type="button" data-audit-chain-check>Verificar integridade agora</button>';
 if(!check)return html+'<p>Execute a verificação do estado actual.</p></section>';
 html+='<p role="status"><strong>'+esc(check.valid?'Integridade confirmada':'Divergência detectada — solicitar análise técnica')+'</strong></p>';
 html+=[['Verificado em',fmtDate(check.checked_at)],['Eventos',check.event_count],['Selos',check.sealed_count],['Eventos anteriores selados na migração',check.legacy_count],['Eventos sem selo',check.unsealed_count],['Selos divergentes',check.invalid_count],['Primeira sequência divergente',check.first_invalid_sequence??'—'],['Referência final',check.head_matches?'Coincide':'Diverge'],['Última sequência',check.last_sequence]].map(([k,v])=>'<p>'+esc(k)+': '+esc(v)+'</p>').join('');
 html+='<p>SHA-256 final: <code style="overflow-wrap:anywhere">'+esc(check.last_hash)+'</code></p><button type="button" data-audit-chain-proof>Guardar resultado da verificação (JSON)</button><p class="shop-help">Guarde este comprovativo fora do sistema. Os eventos anteriores à instalação foram selados nessa data, não na data original. Não é assinatura digital da AT nem prova contra reescrita por administrador privilegiado de toda a base de dados.</p>';
 return html+'</section>';
}

export function renderAuditView({audit=null,search=''}={}){
 if(!audit)return '<section class="shop-box"><h3>Histórico de actividades</h3><p></p></section>';
 const rows=filterAuditEvents(audit,search);
 return renderAuditIntegrity(audit.integrity||null)+renderFiscalJournal(audit.journal||null)+'<section class="shop-box"><h3>Histórico de actividades</h3>'+
 '<p class="shop-help">Consulta restrita ao proprietário desta empresa. Mostra quem realizou alterações importantes, sem expor palavras-passe, PIN, contactos dos clientes ou dados internos dos pagamentos.</p>'+
 '<label>Pesquisar nesta página<input id="shop-audit-search" type="search" value="'+esc(search)+'" placeholder="Evento ou colaborador"></label>'+
 '<div class="audit-history" role="table" aria-label="Actividades registadas">'+
 (rows.length?rows.map(e=>'<article class="audit-record" role="row">'+
  '<strong>'+esc(eventTitle(e.event))+'</strong>'+
  '<small>'+esc(fmtDate(e.createdAt))+' · '+esc(e.actor)+'</small>'+
  (e.actorId?'<small>ID do operador: '+esc(e.actorId)+'</small>':'')+
  (e.targetId?'<span>Referência: '+esc(e.targetId)+'</span>':'')+
  (e.changes.length?'<span class="audit-change-summary">'+esc(describeChanges(e))+'</span>':'')+
  (e.changedFields?.length?'<small>Campos alterados: '+esc(e.changedFields.map(k=>fieldLabels[k]||k).join(', '))+'</small>':'')+
  '<small>Rasto electrónico: '+esc(e.id)+'</small>'+
  '</article>').join(''):'<p class="shop-help">Sem actividades nesta página para os filtros seleccionados.</p>')+
 '</div><div class="audit-pagination">'+
 '<button type="button" data-audit-prev '+(audit.page===0?'disabled':'')+'>Anterior</button>'+
 '<span>Página '+(audit.page+1)+'</span>'+
 '<button type="button" data-audit-next '+(!audit.hasMore?'disabled':'')+'>Seguinte</button>'+
 '<button type="button" data-audit-export>Exportar CSV desta página</button>'+
 '</div><p class="shop-help">A pesquisa e a exportação abrangem apenas os registos desta página. Os eventos são imutáveis para o comerciante.</p></section>';
}
const cell=value=>{
 let s=String(value??'').replace(/[\r\n]+/g,' ').replace(/"/g,'""');
 if(/^[\s]*[=+@-]/.test(s))s="'"+s;
 return '"'+s+'"';
};
export function auditCSV(audit){
 if(!audit)throw Error('audit_snapshot_invalid');
 const headings=['Data','Actividade','Colaborador','ID do operador','Referência','Alterações','Campos alterados','Rasto electrónico'];
 return '\uFEFF'+headings.map(cell).join(';')+'\r\n'+
 audit.events.map(e=>[fmtDate(e.createdAt),eventTitle(e.event),e.actor,e.actorId||'',e.targetId||'',describeChanges(e),(e.changedFields||[]).join(', '),e.id]
  .map(cell).join(';')).join('\r\n');
}
