import {esc,MONEY} from './supabase-shop-core.js';

const kitchenLabels={queued:'Na fila',preparing:'Em preparação',ready:'Pronto'};
const dateTime=new Intl.DateTimeFormat('pt-MZ',{
 timeZone:'Africa/Maputo',dateStyle:'short',timeStyle:'short'
});
const time=s=>esc(dateTime.format(new Date(s)));
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
const label=t=>esc(t.label)+(t.customer_label&&t.customer_label!==t.label?' · '+esc(t.customer_label):'');

export function renderRestaurantTabs({snapshot,products,role,session,openingRequired,view}){
 const kitchen=view==='kitchen';
 const header='<section class="shop-box"><h3>'+(kitchen?'Pedidos da cozinha':'Mesas e comandas')+'</h3>'+
  '<div class="credit-debt-actions"><button type="button" data-shop-view="'+(kitchen?'restaurant':'kitchen')+'">'+
  (kitchen?'Voltar às comandas':'Abrir cozinha')+'</button>'+
  '<button type="button" data-restaurant-refresh>Actualizar</button></div></section>';
 if(!snapshot)return header+'<section class="shop-box"><p class="shop-help">Actualize para consultar este balcão.</p></section>';
 const open=snapshot.tabs.filter(t=>t.state==='open');
 if(kitchen){
  const queue=open.flatMap(t=>t.items.filter(i=>i.kitchen_status).map(i=>({t,i})))
   .sort((a,b)=>Number(a.i.kitchen_status==='ready')-Number(b.i.kitchen_status==='ready')||
    Date.parse(a.i.added_at)-Date.parse(b.i.added_at));
  return header+'<section class="shop-box"><h3>Fila deste balcão</h3>'+
   (queue.map(({t,i})=>'<article class="credit-debt-item"><strong>'+label(t)+' · '+esc(i.quantity)+' '+esc(i.unit)+' · '+esc(i.product_name)+'</strong>'+
    '<span class="credit-tag">'+esc(kitchenLabels[i.kitchen_status])+'</span>'+
    '<p>Enviado em '+time(i.added_at)+'</p>'+
    (i.kitchen_note?'<p>'+esc(i.kitchen_note)+'</p>':'')+
    (i.kitchen_status==='ready'?'':'<form class="shop-form" data-shop-form="restaurant_kitchen_update">'+
     hidden('tab_id',t.id)+hidden('item_id',i.id)+hidden('status',i.kitchen_status==='queued'?'preparing':'ready')+
     '<button type="submit">'+(i.kitchen_status==='queued'?'Começar preparação':'Marcar como pronto')+'</button></form>')+
    '</article>').join('')||'<p class="shop-help">Não há pedidos de cozinha para mostrar.</p>')+'</section>';
 }

 const tables='<section class="shop-box"><h3>Mesas deste balcão</h3>'+
  (snapshot.tables.map(t=>'<p><strong>'+esc(t.name)+'</strong> · '+(t.occupied?'Ocupada':'Livre')+'</p>').join('')||
    '<p class="shop-help">Ainda não há mesas configuradas.</p>')+
  (role==='cashier'?'':'<form data-shop-form="restaurant_table_create" class="shop-form">'+
   '<label>Nome da mesa<input name="name" maxlength="60" required placeholder="Mesa 1"></label>'+
   '<button type="submit">Adicionar mesa</button></form>')+'</section>';
 const start='<section class="shop-box"><h3>Abrir comanda</h3>'+
  '<form data-shop-form="restaurant_tab_open" class="shop-form">'+
  '<label>Mesa<select name="table_id"><option value="">Sem mesa</option>'+
  snapshot.tables.filter(t=>!t.occupied).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join('')+
  '</select></label><label>Cliente ou referência<input name="customer_label" maxlength="60" '+
  'placeholder="Obrigatório quando não há mesa"></label><button type="submit">Abrir comanda</button></form></section>';
 const orders='<section class="shop-box"><h3>Comandas abertas</h3>'+
  (open.map(t=>{
   const preparing=t.items.some(i=>['queued','preparing'].includes(i.kitchen_status));
   const lines=t.items.map(i=>'<li>'+esc(i.quantity)+' '+esc(i.unit)+' · '+esc(i.product_name)+
    (i.kitchen_status?' · '+esc(kitchenLabels[i.kitchen_status]):'')+'</li>').join('');
   const add='<form class="shop-form" data-shop-form="restaurant_item_add">'+hidden('tab_id',t.id)+
    '<label>Produto<select name="product_id" required><option value="">Seleccione</option>'+
    products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.unit)+'</option>').join('')+'</select></label>'+
    '<label>Quantidade<input name="quantity" inputmode="decimal" value="1" required></label>'+
    '<label><input type="checkbox" name="send_to_kitchen"> Enviar à cozinha</label>'+
    '<label>Observação para a cozinha<input name="kitchen_note" maxlength="180"></label>'+
    '<button type="submit">Adicionar pedido</button></form>';
   const close=!t.items.length?'<form class="shop-form" data-shop-form="restaurant_tab_cancel">'+hidden('tab_id',t.id)+
    '<button type="submit">Cancelar comanda vazia</button></form>':
    preparing?'<p class="shop-help">Aguarda pedidos da cozinha.</p>':
    !session&&openingRequired?'<p class="shop-help">Abra o caixa para cobrar esta comanda.</p>':
    '<details><summary>Cobrar e fechar</summary><form data-shop-form="restaurant_tab_pay" class="shop-form">'+
    hidden('tab_id',t.id)+
    '<label>Meio de pagamento<select name="method" required><option value="cash">Dinheiro</option>'+
    '<option value="mpesa">M-Pesa</option><option value="emola">e-Mola</option><option value="transfer">Transferência</option></select></label>'+
    '<label>Dinheiro recebido (MT)<input name="cash_received" inputmode="decimal" value="'+(t.total_cents/100).toFixed(2)+'"></label>'+
    '<label>Referência do pagamento digital<input name="reference" maxlength="128"></label>'+
    '<label><input type="checkbox" name="confirmed"> Confirmei o recebimento digital</label>'+
    '<button type="submit">Cobrar e fechar comanda</button></form></details>';
   return '<article class="cash-session-card"><strong>'+label(t)+' · '+MONEY(t.total_cents)+'</strong>'+
    '<p>Aberta em '+time(t.opened_at)+'</p>'+(lines?'<ul>'+lines+'</ul>':'')+add+close+'</article>';
  }).join('')||'<p class="shop-help">Sem comandas abertas.</p>')+'</section>';
 const paid=snapshot.tabs.filter(t=>t.state==='paid');
 return header+'<div class="shop-two">'+tables+start+'</div>'+orders+
  (paid.length?'<section class="shop-box"><h3>Comandas pagas recentes</h3>'+
   paid.map(t=>'<p>'+label(t)+' · '+MONEY(t.total_cents)+' · '+time(t.closed_at)+
    ' · Venda '+esc(t.sale_id?.slice(0,8))+'</p>').join('')+'</section>':'');
}
