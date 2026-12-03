import {esc} from './supabase-shop-core.js';
import {stockSummary} from './supabase-inventory-ui.js';

const labels={
 pending:'A aguardar aprovação',in_transit:'Em trânsito',received:'Recebido',
 rejected:'Recusado',cancelled:'Expedição cancelada'
};
const requestTime=new Intl.DateTimeFormat('pt-MZ',{
 dateStyle:'short',timeStyle:'short',timeZone:'Africa/Maputo'
});

export const restockNoticeText=item=>item.target_name+' · '+item.product_name+' · '+item.quantity+' '+item.unit;

function renderRestockCard(r){
 const pending=r.status==='pending';
 const approval=pending&&r.can_dispatch?
  '<form data-shop-form="restock_dispatch" class="shop-form">'+
  '<input type="hidden" name="request_id" value="'+esc(r.id)+'">'+
  '<button type="submit">Aprovar e expedir</button></form>':
  pending&&r.can_reject?'<p class="shop-help">A expedição exige acesso à filial de destino.</p>':'';
 const rejection=pending&&r.can_reject?'<details><summary>Recusar pedido</summary>'+
  '<form data-shop-form="restock_reject" class="shop-form">'+
  '<input type="hidden" name="request_id" value="'+esc(r.id)+'">'+
  '<label>Motivo<input name="reason" required minlength="3" maxlength="250"></label>'+
  '<button type="submit">Confirmar recusa</button></form></details>':'';
 return '<article class="credit-debt-item stock-operation-card"><strong>'+esc(r.product_name)+' · '+esc(r.quantity)+' '+esc(r.unit)+'</strong>'+
  '<span class="credit-tag stock-state" data-tone="'+(['pending','in_transit'].includes(r.status)?'warning':r.status==='received'?'success':r.status==='rejected'?'danger':'neutral')+'">'+esc(labels[r.status]||r.status)+'</span>'+
  '<p>'+esc(r.source_name)+' → '+esc(r.target_name)+' · '+esc(requestTime.format(new Date(r.created_at)))+'</p>'+
  (r.rejection_reason?'<p>Motivo da recusa · '+esc(r.rejection_reason)+'</p>':'')+
  (r.transfer_id?'<p>Transferência '+esc(r.transfer_id.slice(0,8))+'</p>':'')+
  approval+rejection+'</article>';
}

export function renderRestockDecisions({incoming,selected}){
 const detail=selected?'<section class="shop-box" aria-label="Pedido de reposição seleccionado">'+
  '<h3 tabindex="-1" data-notice-detail-heading>Pedido de reposição '+esc(selected.id.slice(0,8))+'</h3>'+
  (selected.record?renderRestockCard(selected.record):
   '<p role="status">'+esc(selected.error||'A abrir pedido…')+'</p>')+'</section>':'';
 if(!incoming?.total)return detail;
 const items=incoming.items.map(item=>'<li><button type="button" data-restock-notice="'+esc(item.id)+'">'+
  esc(restockNoticeText(item))+' · Ref. '+esc(item.id.slice(0,8))+'</button></li>').join('');
 return detail+'<section class="shop-box"><h3 tabindex="-1" data-notice-list-heading>Reposições por decidir ('+
  incoming.total+')</h3>'+(items?'<ul class="restock-decision-list">'+items+'</ul>':'')+
  '<div class="credit-debt-actions">'+(incoming.page>0?'<button type="button" data-restock-notice-page="'+(incoming.page-1)+'">Anterior</button>':'')+
  ((incoming.page+1)*10<incoming.total?'<button type="button" data-restock-notice-page="'+(incoming.page+1)+'">Seguinte</button>':'')+
  '</div></section>';
}

export function renderRestockRequests({snapshot,products,role,incoming=null,decision=null}){
 const decisions=role==='cashier'?'':'<div id="shop-restock-decisions">'+
  renderRestockDecisions({incoming,selected:decision})+'</div>';
 const header='<section class="shop-box"><h3>Pedidos de reposição</h3>'+
  '<p class="shop-help">Peça stock a outra filial. O armazém aprova e expede. A confirmação da recepção é feita em Transferências.</p>'+
  (role==='cashier'?'':'<button type="button" data-shop-view="transfers">Abrir transferências</button>')+'</section>';
 if(!snapshot)return header+decisions+'<section class="shop-box"><p class="shop-help">Actualize para consultar os pedidos deste balcão.</p></section>';
 const {sources,requests,low_stock:lowStock=[]}=snapshot;
 const knownProducts=new Set(products.map(p=>p.id));
 const availableProducts=[...products,...lowStock.filter(p=>!knownProducts.has(p.id))];
 const alerts=lowStock.length?'<section class="shop-box"><h3>Stock abaixo do mínimo</h3>'+
  '<div class="credit-list">'+lowStock.slice(0,100).map(p=>
   '<article class="credit-debt-item"><strong>'+esc(p.name)+' · '+esc(p.code)+'</strong>'+
   '<p>Disponível <strong>'+esc(p.stock)+' '+esc(p.unit)+'</strong> · Mínimo '+esc(p.min_stock)+' '+esc(p.unit)+'</p>'+
   (p.request_status?'<span class="credit-tag">'+esc(labels[p.request_status])+'</span>':
    sources.length?'<button type="button" data-restock-pick="'+esc(p.id)+'">Pedir reposição</button>':'')+
   '</article>').join('')+'</div>'+
  (lowStock.length>100?'<p class="shop-help">A mostrar os 100 produtos com maior falta de stock.</p>':'')+'</section>':'';
 const primary=sources.find(source=>source.id===snapshot.primary_source_id);
 const option=(item,name)=>'<option value="'+esc(item.id)+'">'+esc(name)+'</option>';
 const requestForm=sources.length&&availableProducts.length?
  '<form data-shop-form="restock_request" class="shop-form">'+
  (primary?'<p class="shop-help">Armazém principal · <strong>'+esc(primary.name)+'</strong></p>'+
   '<input type="hidden" name="source_branch_id" value="'+esc(primary.id)+'">':
   '<label>Armazém ou filial de origem<select name="source_branch_id" required><option value="">Seleccione</option>'+
   sources.map(b=>option(b,b.name)).join('')+'</select></label>')+
  '<label>Produto<select name="product_id" required><option value="">Seleccione</option>'+
  availableProducts.map(p=>option(p,p.name+' · '+p.code+' ('+p.stock+' '+p.unit+' no balcão)')).join('')+'</select></label>'+
  '<label>Quantidade<input name="quantity" inputmode="decimal" required autocomplete="off"></label>'+
  '<button class="shop-submit" type="submit">Enviar pedido</button></form>':
  '<p class="shop-help">Para pedir reposição, este balcão precisa de ter produtos cadastrados e outra filial activa na empresa.</p>';
 const history=requests.filter(r=>r.id!==decision?.id).map(renderRestockCard).join('');
 return header+stockSummary('Reposição do balcão',[
  ['Produtos abaixo do mínimo',lowStock.length,'warning'],
  ['Pedidos em aprovação',requests.filter(r=>r.status==='pending').length,'warning'],
  ['Pedidos em trânsito',requests.filter(r=>r.status==='in_transit').length],
  ['Pedidos recebidos',requests.filter(r=>r.status==='received').length,'success']
 ],'Resumo dos registos carregados deste balcão.')+decisions+alerts+'<div class="shop-two stock-workspace"><section class="shop-box"><h3>Pedir reposição</h3>'+requestForm+
  '</section><section class="shop-box"><h3>Pedidos deste balcão</h3>'+
  (history||'<p class="shop-help">Ainda não há pedidos de reposição.</p>')+'</section></div>';
}
