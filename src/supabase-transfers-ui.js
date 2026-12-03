// Inventory transfers between branches: dispatched stock becomes "in transit" until
// the destination confirms receipt. No sale/payment is created by this workflow.
import {esc} from './supabase-shop-core.js';
import {stockSummary} from './supabase-inventory-ui.js';
const qty=n=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:3}).format(Number(n)||0);
const formField=(name,label,html)=>'<label>'+esc(label)+html+'</label>';
const opts=items=>'<option value="">Seleccione</option>'+items.map(x=>
 '<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
export const canReceiveTransfer=role=>['owner','manager','stock'].includes(role);
const normalizeTransfer=t=>({
 id:t.id,sourceBranchId:t.source_branch_id,targetBranchId:t.target_branch_id,
 status:t.status,reason:String(t.reason||''),createdAt:t.created_at,receivedAt:t.received_at,
 lines:Array.isArray(t.lines)?t.lines.map(l=>({
  productId:l.product_id,name:String(l.product_name||''),code:String(l.product_code||''),
  quantity:Number(l.quantity)||0,lot:String(l.lot_number||'')
 })):[]
});
export function normalizeTransferSnapshot(raw){
 if(!raw||!Array.isArray(raw.transfers))throw Error('transfer_snapshot_invalid');
 return {transfers:raw.transfers.map(normalizeTransfer)};
}
export function normalizeIncomingTransfers(raw){
 if(!raw||!Number.isSafeInteger(raw.total)||raw.total<0||!Number.isInteger(raw.page)||!Array.isArray(raw.items))
  throw Error('incoming_transfer_snapshot_invalid');
 return {total:raw.total,page:raw.page,items:raw.items.map(t=>({
  id:t.id,sourceName:t.source_name||'Outra filial',createdAt:t.created_at
 })),detail:raw.detail?normalizeTransfer(raw.detail):null};
}
const formatDate=new Intl.DateTimeFormat('pt-MZ',{dateStyle:'short',timeStyle:'short',timeZone:'Africa/Maputo'});
export const transferNoticeText=item=>item.sourceName+' · Ref. '+item.id.slice(0,8)+
 (Number.isFinite(Date.parse(item.createdAt))?' · '+formatDate.format(new Date(item.createdAt)):'');
export function transferFormRows(products,count){
 return Array.from({length:Math.min(10,Math.max(1,count))},(_,i)=>
  '<div class="finance-purchase-line"><strong>Artigo '+(i+1)+'</strong>'+
  formField('product_id_'+i,'Produto de origem',
   '<select name="product_id_'+i+'" required>'+opts(products.map(p=>({
    id:p.id,name:p.name+' · '+p.code+' (disponível '+qty(p.stock)+' '+p.unit+')'
   })))+'</select>')+
  formField('quantity_'+i,'Quantidade a transferir',
   '<input type="number" name="quantity_'+i+'" min="0.001" step="0.001" required>')+
  '</div>').join('');
}
function renderTransferCard(t,branches,branchId,canWrite){
 const source=branches.find(b=>b.id===t.sourceBranchId)?.name||'Filial origem';
 const target=branches.find(b=>b.id===t.targetBranchId)?.name||'Filial destino';
 return '<article class="credit-debt-item stock-operation-card"><strong>'+esc(source)+' → '+esc(target)+'</strong>'+
  '<span class="credit-tag stock-state" data-tone="'+(t.status==='in_transit'?'warning':t.status==='received'?'success':'neutral')+'">'+esc(t.status==='in_transit'?'Em trânsito':t.status==='received'?'Recebida':t.status==='cancelled'?'Cancelada':'Estado não identificado')+'</span>'+
  '<p>'+t.lines.map(l=>esc(l.name)+' · '+qty(l.quantity)).join('; ')+'</p>'+
  '<small>'+esc(t.reason)+' · '+esc(String(t.createdAt||'').slice(0,16))+'</small>'+
  (canWrite&&t.status==='in_transit'?
   '<div class="credit-debt-actions">'+
   (t.targetBranchId===branchId?'<button type="button" data-transfer-receive="'+esc(t.id)+'">Confirmar recepção</button>':'')+
   (t.sourceBranchId===branchId?'<button type="button" data-transfer-cancel="'+esc(t.id)+'">Cancelar expedição</button>':'')+
   '</div>':'')+'</article>';
}

export function renderIncomingTransfers({incoming,selected,branches,branchId}){
 const focus=selected?'<section class="shop-box" aria-label="Transferência seleccionada">'+
  '<h3 tabindex="-1" data-incoming-transfer-heading>Transferência '+esc(selected.id.slice(0,8))+'</h3>'+
  (selected.record?renderTransferCard(selected.record,branches,branchId,true):
   '<p role="status">'+esc(selected.error||'A abrir transferência…')+'</p>')+'</section>':'';
 if(!incoming?.total)return focus;
 const items=incoming.items.map(item=>'<li><button type="button" data-incoming-transfer="'+esc(item.id)+'">'+
  esc(transferNoticeText(item))+'</button></li>').join('');
 return focus+'<section class="shop-box"><h3 tabindex="-1" data-incoming-list-heading>A receber nesta filial ('+incoming.total+')</h3>'+
  (items?'<ul class="incoming-transfer-list">'+items+'</ul>':'')+
  '<div class="credit-debt-actions">'+(incoming.page>0?'<button type="button" data-incoming-page="'+(incoming.page-1)+'">Anterior</button>':'')+
  ((incoming.page+1)*10<incoming.total?'<button type="button" data-incoming-page="'+(incoming.page+1)+'">Seguinte</button>':'')+
  '</div></section>';
}

export function renderTransfersView({snapshot,branches=[],branchId='',products=[],
 role='owner',lineCount=1,pendingTransfer=null,incoming=null,selected=null}={}){
 const canWrite=canReceiveTransfer(role);
 const notices=canWrite?'<div id="shop-incoming-transfers">'+
  renderIncomingTransfers({incoming,selected,branches,branchId})+'</div>':'';
 if(!snapshot)return notices+'<section class="shop-box"><h3>Transferências</h3><p></p></section>';
 const eligible=branches.filter(b=>b.id!==branchId&&b.active!==false);
 const history=snapshot.transfers;
 const outgoing=history.filter(t=>t.status==='in_transit'&&t.sourceBranchId===branchId);
 const pendingTotal=incoming?.total??history.filter(t=>t.status==='in_transit'&&t.targetBranchId===branchId).length;
 return stockSummary('Transferências de stock',[
  ['A receber nesta filial',pendingTotal,'warning'],
  ['Expedidas em trânsito',outgoing.length,'warning'],
  ['Recebidas no histórico',history.filter(t=>t.status==='received').length,'success'],
  ['Canceladas no histórico',history.filter(t=>t.status==='cancelled').length]
 ],'Indicadores da filial seleccionada para pendentes e dos registos carregados para o histórico.')+
 notices+'<div class="shop-two stock-workspace"><section class="shop-box"><h3>Transferir stock</h3>'+
  '<p class="shop-help">O envio retira imediatamente os artigos da origem. O destino só os recebe após confirmação. Não é uma venda e não altera o caixa.</p>'+
  (pendingTransfer?'<div class="shop-pending"><strong>Expedição por confirmar</strong>'+
   '<p>Consulte o histórico. Se precisar reenviar, será usada a mesma referência para evitar duplicação.</p>'+
   '<button type="button" data-transfer-clear>Descartar referência após conferência</button></div>':'')+
  (canWrite?'<form data-shop-form="transfer_send" class="shop-form">'+
   '<label>Filial de destino<select name="target_branch_id" required>'+
   opts(eligible.map(b=>({id:b.id,name:b.name})))+'</select></label>'+
   '<div class="transfer-form-lines">'+transferFormRows(products,lineCount)+'</div>'+
   '<button type="button" data-transfer-add>+ Adicionar artigo</button>'+
   formField('reason','Motivo da transferência',
    '<input name="reason" required minlength="3" maxlength="250" placeholder="Reposição de stock">')+
   '<label><input type="checkbox" name="confirmed" required> Confirmei as quantidades e o destino</label>'+
   '<button class="shop-submit" type="submit" '+(!eligible.length?'disabled':'')+'>Expedir para a outra filial</button></form>':
   '<p class="shop-help">A consulta está disponível. Só proprietário, gerente ou responsável de stock pode expedir e receber.</p>')+
  '</section><section class="shop-box"><h3>Movimentos entre filiais</h3>'+
   '<p class="shop-help">A receber nesta filial: '+pendingTotal+' · A enviar: '+outgoing.length+
    '. Artigos em trânsito não estão disponíveis para venda.</p>'+
   (history.length?history.map(t=>renderTransferCard(t,branches,branchId,canWrite)).join(''):'<p class="shop-help">Ainda não há transferências registadas.</p>')+
  '</section></div>';
}
