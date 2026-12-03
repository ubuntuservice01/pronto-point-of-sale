import {prontoCard,prontoKPIGroup,prontoTable} from './ui/pronto-components.js';
import {catalogControls} from './ui/pronto-catalog-controls.js';
// Protected purchase and expenditure screens for the Supabase merchant pilot.
// Financial operations always use authenticated RPCs and audit on server.
import {esc,MONEY} from './supabase-shop-core.js';
import {financeSummary} from './supabase-reports-ui.js';
const fmt=c=>MONEY(Number(c)||0);
const f=(name,label,type='text',extra='',value='')=>'<label>'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" '+extra+' value="'+esc(value)+'" required></label>';
const section=(title,desc,body)=>prontoCard({title,description:desc,bodyHTML:body,className:'shop-box',alwaysDescription:true});
const options=(rows,prompt='Seleccione')=>'<option value="">'+esc(prompt)+'</option>'+rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
const mzDate=date=>{
 const parsed=new Date(date);
 return Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat('en-CA',{
  timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'
 }).format(parsed):'';
};
const expenseMethods={cash:'Dinheiro',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência',bank:'Banco'};
const expenseRow=e=>'<article class="expense-history-row pronto-expense-card"><div><strong>'+esc(e.label)+'</strong><small>'+
 esc(e.category)+' · '+esc(expenseMethods[e.method]||e.method||'Não indicado')+
 (mzDate(e.date)?' · '+esc(mzDate(e.date)):'')+'</small>'+
 '<small>IVA: '+fmt(e.vat)+' · Dedutível: '+fmt(e.deductibleVat)+'</small></div><strong>'+fmt(e.amount)+'</strong></article>';
export function expenseCategorySummary(expenses){
 const groups=new Map();
 for(const e of expenses){const key=e.category||'Sem categoria';const entry=groups.get(key)||{category:key,count:0,total:0};entry.count++;entry.total+=e.amount;groups.set(key,entry);}
 return [...groups.values()].sort((a,b)=>b.total-a.total||a.category.localeCompare(b.category));
}
function purchaseCard(p){
 const open=p.balance>0;
 return '<article class="pronto-commercial-card"><div class="pronto-commercial-heading"><strong>'+esc(p.supplier)+'</strong>'+
 '<span class="finance-state" data-tone="'+(open?'warning':'success')+'">'+(open?'Por liquidar':'Liquidada')+'</span></div>'+
 '<p class="shop-help">'+esc(mzDate(p.date)||'Data não indicada')+(p.documentNumber?' · Documento '+esc(p.documentNumber):'')+'</p>'+
 prontoKPIGroup({items:[['Total da compra',fmt(p.total)],['Por pagar',fmt(p.balance),open?'warning':'neutral']]})+
 '<p class="shop-help">IVA: '+fmt(p.vat)+' · Dedutível: '+fmt(p.deductibleVat)+'</p></article>';
}
function scheduleCard(x,today){
 const due=x.active&&x.nextDue&&x.nextDue<=today;
 return '<article class="pronto-commercial-card"><div class="pronto-commercial-heading"><strong>'+esc(x.label)+'</strong>'+
 '<span class="finance-state" data-tone="'+(due?'warning':'neutral')+'">'+(!x.active?'Inactivo':due?'Data atingida':'Programado')+'</span></div>'+
 '<strong class="pronto-commercial-amount">'+fmt(x.amount)+'</strong><p class="shop-help">Próxima data: '+esc(x.nextDue||'—')+
 ' · A cada '+esc(x.repeatMonths||'—')+' mês(es) · '+esc(x.category||'Sem categoria')+'</p></article>';
}
export const FINANCE_TABS=['suppliers','purchases','expenses'];
const exactNonnegative=v=>{if(v===null||v===undefined||v===''||typeof v==='boolean')return null;const n=Number(v);return Number.isSafeInteger(n)&&n>=0?n:null;};
export function supplierFinancialSummary(s){
 const fields=['purchaseCount','purchaseTotal','payableBalance','openPurchaseCount'];
 return fields.every(k=>exactNonnegative(s[k])!==null)?Object.fromEntries(fields.map(k=>[k,Number(s[k])])):null;
}
function supplierFinancialProfile(chosen,finance){
 const summary=supplierFinancialSummary(chosen);
 const history=finance.purchases.filter(p=>p.supplierId===chosen.id);
 return '<section class="pronto-commercial-card"><h4>Compras e saldo do fornecedor</h4>'+
 (summary?prontoKPIGroup({items:[['Compras na filial',summary.purchaseCount],['Total de compras',fmt(summary.purchaseTotal)],['Saldo por pagar',fmt(summary.payableBalance),summary.payableBalance>0?'warning':'neutral'],['Compras por liquidar',summary.openPurchaseCount]]})+
 '<p class="shop-help">Totais calculados no servidor sobre todas as compras associadas ao identificador deste fornecedor na filial actual.</p>':'<p role="status">Totais indisponíveis. Actualize os dados ou confirme a versão do servidor.</p>')+
 '<h4>Histórico disponível na consulta</h4>'+prontoTable({columns:['Data','Documento','Total','Por pagar'],rows:history.map(p=>[mzDate(p.date)||'—',p.documentNumber||'—',fmt(p.total),fmt(p.balance)]),label:'Compras deste fornecedor',emptyText:'Sem compras associadas na lista carregada.'})+
 '<p class="shop-help">O histórico mostra apenas as compras carregadas; os indicadores do servidor não têm esse limite. Compras sem identificador não são atribuídas pelo nome.</p></section>';
}
export function normalizeFinanceSnapshot(raw){
 if(!raw||!['suppliers','purchases','expenses','schedules'].every(key=>Array.isArray(raw[key])))throw Error('finance_snapshot_invalid');
 return {
  suppliers:raw.suppliers.map(s=>({id:s.id,name:String(s.name||''),phone:String(s.phone||''),address:String(s.address||''),active:s.active===true,purchaseCount:exactNonnegative(s.purchase_count),purchaseTotal:exactNonnegative(s.purchase_total_cents),payableBalance:exactNonnegative(s.payable_balance_cents),openPurchaseCount:exactNonnegative(s.open_purchase_count)})),
  purchases:raw.purchases.map(p=>({id:p.id,supplierId:typeof p.supplier_id==='string'?p.supplier_id:null,supplier:String(p.supplier||''),total:Number(p.total_cents)||0,balance:Number(p.balance_cents)||0,net:Number(p.net_amount_cents)||0,vat:Number(p.vat_amount_cents)||0,deductibleVat:Number(p.deductible_vat_cents)||0,supplierNuit:p.supplier_nuit||'',documentNumber:p.document_number||'',items:Array.isArray(p.items)?p.items:[],date:p.created_at})),
  expenses:raw.expenses.map(e=>({id:e.id,label:String(e.label||''),category:String(e.category||''),amount:Number(e.amount_cents)||0,net:Number(e.net_amount_cents)||0,vat:Number(e.vat_amount_cents)||0,deductibleVat:Number(e.deductible_vat_cents)||0,supplierNuit:e.supplier_nuit||'',documentNumber:e.document_number||'',method:e.method,date:e.created_at})),
  schedules:raw.schedules.map(s=>({id:s.id,label:String(s.label||''),amount:Number(s.amount_cents)||0,nextDue:s.next_due_on,category:s.category,repeatMonths:s.repeat_months,active:s.active===true})),
  generatedAt:raw.generated_at
 };
}
const payMethods='<option value="cash">Dinheiro</option><option value="mpesa">M-Pesa</option><option value="emola">e-Mola</option><option value="transfer">Transferência</option><option value="bank">Banco</option>';
export function renderFinanceView({view,finance,products=[],supplierId='',lines=1,role='',session=null,today=mzDate(new Date())}){
 if(!finance)return section('Compras e despesas','','');
 if(view==='suppliers'){
  const chosen=finance.suppliers.find(x=>x.id===supplierId);
  return financeSummary('Fornecedores',[
   ['Registos carregados',finance.suppliers.length],['Activos',finance.suppliers.filter(s=>s.active).length],['Inactivos',finance.suppliers.filter(s=>!s.active).length]
  ],'Resumo dos fornecedores disponíveis na consulta.')+'<div class="shop-two finance-workspace pronto-commercial-workspace">'+section('Fornecedores','Consulte os fornecedores registados no seu negócio.',
   '<button type="button" class="pronto-button" data-variant="secondary" data-finance-supplier="">Novo fornecedor</button>'+
   '<div class="credit-list pronto-supplier-list">'+(finance.suppliers.length?finance.suppliers.map(s=>
    '<button type="button" data-finance-supplier="'+esc(s.id)+'" class="credit-list-item" aria-pressed="'+(s.id===supplierId)+'"><strong>'+esc(s.name)+'</strong>'+
    '<small>'+esc(s.phone||'Sem contacto')+' · '+(s.active?'Activo':'Inactivo')+'</small></button>').join(''):
    '<p class="shop-help">Sem fornecedores registados.</p>')+'</div>')+
   section(chosen?'Editar fornecedor':'Novo fornecedor',
    'Dados acessíveis apenas aos membros autorizados da empresa.',
    (chosen?'<div class="pronto-commercial-card"><div class="pronto-commercial-heading"><h4>'+esc(chosen.name)+'</h4>'+
    '<span class="finance-state" data-tone="'+(chosen.active?'success':'neutral')+'">'+(chosen.active?'Activo':'Inactivo')+'</span></div>'+
    '<p>Contacto: '+esc(chosen.phone||'Não indicado')+'</p><p>Localização: '+esc(chosen.address||'Não indicada')+'</p></div>'+supplierFinancialProfile(chosen,finance):'')+
    '<form data-shop-form="supplier_save" class="shop-form">'+
    (chosen?'<input type="hidden" name="supplier_id" value="'+esc(chosen.id)+'">':'')+
    f('name','Nome','text','maxlength="160"',chosen?.name||'')+
    f('phone','Contacto','tel','maxlength="60"',chosen?.phone||'').replace(' required>','>')+
    f('address','Localização','text','maxlength="250"',chosen?.address||'').replace(' required>','>')+
    (chosen?'<label><input name="active" type="checkbox" '+(chosen.active?'checked':'')+'> Activo</label>':'')+
    '<button type="submit" class="shop-submit">Guardar fornecedor</button></form>'+
    (chosen&&['owner','manager'].includes(role)?catalogControls({kind:'supplier',id:chosen.id,active:chosen.active}):''))+'</div>';
 }
 if(view==='purchases'){
  const productRows=Array.from({length:Math.max(1,Math.min(15,lines))},(_,i)=>
   '<div class="finance-purchase-line"><strong>Artigo '+(i+1)+'</strong>'+
   '<label>Produto<select name="product_id_'+i+'" required>'+options(products)+'</select></label>'+
   f('quantity_'+i,'Quantidade','number','min="0.001" step="0.001"')+
   f('cost_'+i,'Custo unitário (MT)','number','min="0" step="0.01"')+
   f('lot_'+i,'Lote','text','maxlength="100"').replace(' required>','>')+
   '<label>Validade (opcional)<input name="expiry_'+i+'" type="date"></label></div>').join('');
  const purchases=finance.purchases.slice(0,30);
  const unpaid=finance.purchases.filter(p=>p.balance>0);
  return financeSummary('Compras e contas a pagar',[
   ['Compras carregadas',finance.purchases.length],['Total das compras carregadas',fmt(finance.purchases.reduce((sum,p)=>sum+p.total,0))],
   ['Saldo a fornecedores na lista',fmt(finance.purchases.reduce((sum,p)=>sum+p.balance,0))],
   ['Compras por liquidar na lista',finance.purchases.filter(p=>p.balance>0).length]
  ],'Totais dos registos carregados, não um saldo contabilístico global.')+'<div class="shop-two finance-workspace pronto-commercial-workspace">'+section('Registar compra e entrada de stock',
   'A compra cria lotes, movimentos de stock e dívida ao fornecedor numa única transacção. É necessário cadastrar o fornecedor e os artigos primeiro.',
   '<form data-shop-form="purchase_receive" class="shop-form">'+
   '<label>Fornecedor<select name="supplier_id" required>'+options(finance.suppliers.filter(x=>x.active))+'</select></label>'+
   f('invoice_ref','Referência da factura','text','maxlength="120"').replace(' required>','>')+
   f('supplier_nuit','NUIT do fornecedor','text','maxlength="9" pattern="[0-9]{9}"').replace(' required>','>')+
   f('net_amount','Valor sem IVA (MT)','number','min="0" step="0.01"').replace(' required>','>')+
   f('vat_amount','IVA da compra (MT)','number','min="0" step="0.01"').replace(' required>','>')+
   f('deductible_vat','IVA dedutível (MT)','number','min="0" step="0.01"').replace(' required>','>')+
   '<label>Vencimento da conta a pagar (opcional)<input name="due_on" type="date"></label>'+
   '<div class="finance-purchase-lines">'+productRows+'</div>'+
   '<p class="shop-help">'+Math.max(1,Math.min(15,lines))+' de 15 artigos por compra.</p>'+
   '<button type="button" data-finance-add-line'+(lines>=15?' disabled':'')+'>+ Adicionar artigo</button>'+
   '<button class="shop-submit" type="submit">Registar compra e receber stock</button></form>')+
   section('Contas a fornecedores',
   'Pagamentos registados manualmente, com valores em meticais. Não se efectuam transferências automáticas.',
   '<form data-shop-form="purchase_payment" class="shop-form">'+
   '<label>Compra em aberto<select name="purchase_id" required>'+
   options(finance.purchases.filter(p=>p.balance>0).map(p=>({id:p.id,name:p.supplier+' · '+fmt(p.balance)})))+'</select></label>'+
   f('amount','Montante a pagar (MT)','number','min="0.01" step="0.01"')+
   '<label>Pagamento<select name="method">'+payMethods+'</select></label>'+
   f('reference','Referência digital','text','maxlength="128"').replace(' required>','>')+
   '<label><input type="checkbox" name="confirmed" required> Confirmo que efectuei o pagamento</label>'+
   '<button type="submit" class="shop-submit">Registar pagamento</button></form>'+
   '<h4>Contas por liquidar</h4>'+
   prontoTable({columns:['Fornecedor','Documento','Por pagar'],rows:unpaid.map(p=>[p.supplier,p.documentNumber||'—',fmt(p.balance)]),label:'Compras por liquidar',emptyText:'Sem compras por liquidar nesta consulta.'})+
   '<h4>Últimas compras</h4><div class="pronto-commercial-list">'+(purchases.length?purchases.map(purchaseCard).join(''):'<p class="shop-help">Sem compras registadas nesta consulta.</p>')+'</div>')+'</div>';
 }
 const expenses=finance.expenses.slice(0,300);
 const todayExpenses=expenses.filter(e=>mzDate(e.date)===today);
 const earlierExpenses=expenses.filter(e=>mzDate(e.date)!==today).slice(0,40);
 const todayTotal=todayExpenses.reduce((sum,e)=>sum+e.amount,0);
 const due=finance.schedules.filter(x=>x.active&&x.nextDue<=today);
 return financeSummary('Despesas e compromissos',[
  ['Despesas de hoje na lista',fmt(todayTotal)],['Registos de hoje',todayExpenses.length],
  ['Lembretes activos',finance.schedules.filter(x=>x.active).length],['Lembretes vencidos',due.length,due.length?'warning':'neutral']
 ],'Resumo das despesas carregadas e dos lembretes. Não efectua pagamentos.')+'<div class="shop-two finance-workspace pronto-commercial-workspace">'+section('Registar despesa diária',
  'Registe despesas do funcionamento da loja, como sabão para limpar o balcão, transporte, embalagens ou energia. A data é registada automaticamente.',
  '<form class="shop-form" data-shop-form="expense_add">'+
  f('label','O que foi comprado / motivo','text','maxlength="180" placeholder="Ex.: Sabão para limpar o balcão"')+
  f('category','Categoria','text','maxlength="80" list="expense-category-suggestions" placeholder="Seleccione ou escreva"')+
  '<datalist id="expense-category-suggestions">'+
  ['Limpeza e higiene','Transporte','Água e energia','Embalagens','Manutenção','Renda','Salários','Internet e comunicações','Alimentação','Outras'].map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist>'+
  f('amount','Valor total (MT)','number','min="0.01" step="0.01"')+
  f('supplier_nuit','NUIT do fornecedor (se aplicável)','text','maxlength="9" pattern="[0-9]{9}"').replace(' required>','>')+
  f('document_number','Número do documento','text','maxlength="120"').replace(' required>','>')+
  f('net_amount','Valor sem IVA (MT)','number','min="0" step="0.01"').replace(' required>','>')+
  f('vat_amount','IVA da despesa (MT)','number','min="0" step="0.01"').replace(' required>','>')+
  f('deductible_vat','IVA dedutível (MT)','number','min="0" step="0.01"').replace(' required>','>')+
  '<label>Meio de pagamento<select name="method">'+payMethods+'</select></label>'+
  f('reference','Referência (se não for em dinheiro)','text','maxlength="128"').replace(' required>','>')+
  '<p class="shop-help">Pagamentos em dinheiro são debitados no caixa aberto do operador; os restantes meios devem ser confirmados manualmente.</p>'+
  '<label><input type="checkbox" name="confirmed" required> Confirmo que a despesa foi paga</label>'+
  '<button class="shop-submit" type="submit">Registar despesa</button></form>'+
  '<h4>Despesas de hoje</h4><div class="expense-daily-summary"><small>'+esc(today)+'</small><strong>'+fmt(todayTotal)+'</strong><span>'+todayExpenses.length+' registo(s) entre as despesas carregadas</span></div>'+
  (todayExpenses.length?todayExpenses.map(expenseRow).join(''):'<p class="shop-help">Ainda não há despesas registadas hoje.</p>')+
  '<h4>Despesas de hoje por categoria</h4>'+prontoTable({columns:['Categoria','Registos','Total'],rows:expenseCategorySummary(todayExpenses).map(x=>[x.category,x.count,fmt(x.total)]),label:'Despesas de hoje por categoria',emptyText:'Sem despesas por categoria hoje.'})+
  '<h4>Despesas anteriores</h4>'+
  (earlierExpenses.length?earlierExpenses.map(expenseRow).join(''):'<p class="shop-help">Sem despesas anteriores neste histórico.</p>')+
  (expenses.length>=300?'<p class="shop-help">Histórico limitado às 300 despesas mais recentes. Consulte os relatórios para períodos anteriores.</p>':''))+
  section('Despesas recorrentes',
   'Registe lembretes de despesas periódicas. Os pagamentos NÃO são efectuados automaticamente; precisam de confirmação.',
   (due.length?'<p class="credit-warning">'+due.length+' despesa(s) recorrente(s) vencida(s) para confirmar.</p>':'')+
   '<form data-shop-form="expense_schedule_save" class="shop-form">'+
   f('label','Descrição da despesa','text','maxlength="180"')+
   f('category','Categoria','text','maxlength="80"','Outras')+
   f('amount','Valor previsto (MT)','number','min="0.01" step="0.01"')+
   '<label>Repetir de quantos em quantos meses<input name="repeat_months" type="number" min="1" max="12" value="1" required></label>'+
   f('next_due_on','Próxima data prevista','date')+
   '<button class="shop-submit" type="submit">Guardar lembrete recorrente</button></form>'+
   '<h4>Próximos lembretes</h4><div class="pronto-commercial-list">'+(finance.schedules.length?finance.schedules.slice().sort((a,b)=>Number(b.active)-Number(a.active)||String(a.nextDue||'9999').localeCompare(String(b.nextDue||'9999'))).map(x=>scheduleCard(x,today)).join(''):'<p class="shop-help">Sem lembretes registados.</p>')+'</div>')+'</div>';
}
