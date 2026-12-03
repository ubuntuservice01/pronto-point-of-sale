import {esc} from './supabase-shop-core.js';
import {stockSummary} from './supabase-inventory-ui.js';

export const stockUsageCategories={
 damaged:'Quebra ou dano',spoiled:'Deteriorado ou vencido',gift:'Oferta',internal:'Consumo interno'
};
const states={pending:'A aguardar aprovação',approved:'Aprovado · baixa registada',rejected:'Recusado'};
const dateTime=new Intl.DateTimeFormat('pt-MZ',{
 dateStyle:'short',timeStyle:'short',timeZone:'Africa/Maputo'
});

export function renderStockUsage({snapshot,products,session,shiftId,businessType}){
 const header='<section class="shop-box"><h3>Perdas, ofertas e consumo interno</h3>'+
  '<p class="shop-help">Registe a ocorrência durante o turno. A baixa de stock só é feita após aprovação do proprietário ou gerente.</p></section>';
 if(!snapshot)return header+'<section class="shop-box"><p class="shop-help">Actualize para consultar as ocorrências neste balcão.</p></section>';
 const categories=Object.entries(stockUsageCategories).filter(([id])=>
  businessType!=='pharmacy'||id==='damaged'||id==='spoiled');
 const form=session&&products.length?'<form data-shop-form="stock_usage_report" class="shop-form">'+
  '<label>Produto<select name="product_id" required><option value="">Seleccione</option>'+
  products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.code)+' · '+esc(p.unit)+'</option>').join('')+
  '</select></label><label>Tipo<select name="category" required><option value="">Seleccione</option>'+
  categories.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
  '<label>Quantidade<input name="quantity" inputmode="decimal" required autocomplete="off"></label>'+
  '<label>Motivo ou descrição<textarea name="note" minlength="3" maxlength="180" required></textarea></label>'+
  '<button type="submit" class="shop-submit">Enviar para aprovação</button></form>':
  '<p class="shop-help">Para registar, precisas de um turno de caixa aberto e produtos activos neste balcão.</p>';
 const shifts=new Map(snapshot.items.map(i=>[i.session_id,i]));
 const filter=shifts.size>1?'<label>Turno<select id="shop-stock-usage-shift"><option value="">Todos os turnos da lista</option>'+
  [...shifts.values()].map(i=>'<option value="'+esc(i.session_id)+'"'+(shiftId===i.session_id?' selected':'')+'>'+
   esc(i.terminal)+' · '+esc(dateTime.format(new Date(i.shift_opened_at)))+'</option>').join('')+'</select></label>':'';
 const rows=snapshot.items.filter(i=>!shiftId||i.session_id===shiftId).map(i=>{
  const hiddenId='<input type="hidden" name="incident_id" value="'+esc(i.id)+'">';
  const review=i.status==='pending'&&i.can_review?'<form data-shop-form="stock_usage_approve" class="shop-form">'+hiddenId+
   '<button type="submit">Aprovar e dar baixa</button></form><details><summary>Recusar</summary>'+
   '<form data-shop-form="stock_usage_reject" class="shop-form">'+hiddenId+
   '<label>Motivo da recusa<textarea name="note" minlength="3" maxlength="180" required></textarea></label>'+
   '<button type="submit">Confirmar recusa</button></form></details>':'';
  return '<article class="credit-debt-item stock-operation-card"><strong>'+esc(i.product_name)+' · '+esc(i.quantity)+' '+esc(i.unit)+'</strong>'+
   '<span class="credit-tag stock-state" data-tone="'+(i.status==='pending'?'warning':i.status==='approved'?'success':i.status==='rejected'?'danger':'neutral')+'">'+esc(states[i.status])+'</span>'+
   '<p>'+esc(stockUsageCategories[i.category])+' · '+esc(i.note)+'</p>'+
   '<p>Turno '+esc(i.terminal)+' de '+esc(dateTime.format(new Date(i.shift_opened_at)))+'</p>'+
   '<small>Registado por '+esc(i.reporter)+' em '+esc(dateTime.format(new Date(i.created_at)))+'</small>'+
   (i.reviewed_at?'<p>Revisto por '+esc(i.reviewer||'Responsável')+' em '+esc(dateTime.format(new Date(i.reviewed_at)))+'</p>':'')+
   (i.review_note?'<p>Motivo da recusa · '+esc(i.review_note)+'</p>':'')+review+'</article>';
 }).join('');
 const visible=snapshot.items.filter(i=>!shiftId||i.session_id===shiftId);
 return header+stockSummary('Ocorrências de stock',[
  ['Registos apresentados',visible.length],
  ['A aguardar aprovação',visible.filter(i=>i.status==='pending').length,'warning'],
  ['Aprovados',visible.filter(i=>i.status==='approved').length,'success'],
  ['Recusados',visible.filter(i=>i.status==='rejected').length,'danger']
 ],'Resumo dos registos carregados para o turno seleccionado.')+'<div class="shop-two stock-workspace"><section class="shop-box"><h3>Registar ocorrência</h3>'+form+
  '</section><section class="shop-box"><h3>Ocorrências deste balcão</h3>'+filter+
  (rows||'<p class="shop-help">Sem ocorrências para apresentar.</p>')+'</section></div>';
}
