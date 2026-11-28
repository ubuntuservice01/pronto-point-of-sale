import {esc,MONEY} from './supabase-shop-core.js';

const dayTime=new Intl.DateTimeFormat('pt-MZ',{
 timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'
});
const quantity=new Intl.NumberFormat('pt-MZ',{maximumFractionDigits:3,signDisplay:'exceptZero'});
const handoverLabels={
 unrecorded:'Sem passagem de turno',
 pending:'Aguarda recepção',
 received:'Recepção confirmada',
 issue:'Divergência na recepção'
};
const cashDifference=(counted,expected)=>{
 if(counted===null)return '<span class="shop-help">Sem contagem</span>';
 if(expected===null)return '—';
 const difference=counted-expected;
 const indicator=difference<0?'Falta de ':difference>0?'Sobra de ':'Certo · ';
 const css=difference<0?'cash-short':difference>0?'cash-extra':'cash-match';
 return '<strong class="'+css+'">'+indicator+MONEY(Math.abs(difference))+'</strong>';
};

export function renderCounterShiftSummary({snapshot,filters,branches,today}){
 const options=snapshot?.branches??branches;
 const form='<section class="shop-box"><h3>Resumo dos balcões e turnos</h3>'+
  '<p class="shop-help">O período segue a data de fecho do turno, na hora de Moçambique. As vendas por turno são apresentadas antes de descontar devoluções.</p>'+
  '<form id="shop-counter-summary-form" class="shop-form">'+
  '<label>De<input type="date" name="from" value="'+esc(filters.from)+'" max="'+esc(today)+'" required></label>'+
  '<label>Até<input type="date" name="to" value="'+esc(filters.to)+'" max="'+esc(today)+'" required></label>'+
  '<label>Balcão<select name="branch_id"><option value="">Todos os balcões</option>'+
  options.map(b=>'<option value="'+esc(b.id)+'"'+(b.id===filters.branchId?' selected':'')+'>'+
   esc(b.name)+(b.active===false?' (inactivo)':'')+'</option>').join('')+
  '</select></label><button type="submit">Actualizar resumo</button></form>'+
  '<button type="button" data-shop-view="reports">Voltar aos relatórios</button></section>';
 if(!snapshot)return form;
 const {rows,total,page,page_size:pageSize,sales_without_shift:unassigned}=snapshot;
 const other=unassigned.sales_count>0?'<p class="shop-help">Vendas sem turno no período: <strong>'+
  esc(unassigned.sales_count)+' · '+MONEY(unassigned.sales_cents)+'</strong>. Esses valores não entram nas linhas do quadro.</p>':'';
 const navigation=total>pageSize?
  '<nav class="credit-debt-actions" aria-label="Páginas do resumo">'+
   '<button type="button" data-counter-summary-page="'+(page-1)+'"'+(page===0?' disabled':'')+'>Anterior</button>'+
   '<span>Página '+(page+1)+' de '+Math.ceil(total/pageSize)+'</span>'+
   '<button type="button" data-counter-summary-page="'+(page+1)+'"'+((page+1)*pageSize>=total?' disabled':'')+'>Seguinte</button></nav>':'';
 const table=rows.length?'<div class="counter-summary-table"><table class="shop-table" aria-label="Turnos encerrados por balcão">'+
  '<thead><tr><th scope="col">Balcão e turno</th><th scope="col">Vendas</th>'+
  '<th scope="col">Caixa esperado</th><th scope="col">Caixa contado</th><th scope="col">Diferença de caixa</th>'+
  '<th scope="col">Conferência de stock</th></tr></thead><tbody>'+
  rows.map(row=>{
   const stock=row.stock_differences.length?
    '<ul>'+row.stock_differences.map(p=>'<li>'+esc(p.name)+' <strong>'+
      esc(quantity.format(Math.round((p.counted-p.expected)*1000)/1000))+' '+esc(p.unit)+
      '</strong><br><small>'+esc(p.expected)+' esperado · '+esc(p.counted)+' contado</small></li>').join('')+'</ul>':
    row.handover_status==='unrecorded'?'':'<p class="shop-help">Sem diferença na contagem.</p>';
   return '<tr><th scope="row">'+esc(row.branch_name)+'<br><small>'+esc(row.terminal)+' · '+esc(row.operator_name)+
    '<br>'+esc(dayTime.format(new Date(row.opened_at)))+' → '+esc(dayTime.format(new Date(row.closed_at)))+'</small></th>'+
    '<td>'+MONEY(row.sales_cents)+'<br><small>'+esc(row.sales_count)+' venda(s)</small></td>'+
    '<td>'+(row.expected_cash_cents===null?'—':MONEY(row.expected_cash_cents))+'</td>'+
    '<td>'+(row.counted_cash_cents===null?'—':MONEY(row.counted_cash_cents))+'</td>'+
    '<td>'+cashDifference(row.counted_cash_cents,row.expected_cash_cents)+'</td>'+
    '<td><strong>'+esc(handoverLabels[row.handover_status])+'</strong>'+stock+
     (row.receipt_issue?'<p>'+esc(row.receipt_issue)+'</p>':'')+'</td></tr>';
  }).join('')+'</tbody></table></div>':'<p class="shop-help">Nenhum turno encerrado encontrado para estes filtros.</p>';
 return form+'<section class="shop-box"><h3>Turnos encerrados · '+esc(total)+'</h3>'+other+table+navigation+'</section>';
}
