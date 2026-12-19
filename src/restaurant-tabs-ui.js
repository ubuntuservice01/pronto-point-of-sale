import {restaurantGuestTableLabel} from './restaurant-guest-admin-model.js';
import {prontoCard,prontoForm,prontoButton,prontoField} from './ui/pronto-components.js';
import {saleReference} from './sale-reference.js';
import {esc,MONEY,toQuantity} from './supabase-shop-core.js';
import {restaurantPreparationOrder,renderRestaurantEtaPriority,renderRestaurantItemEta} from './restaurant-eta-admin.js';

import {renderKitchenStatus,renderOrderAge,renderOrderBoard,isDigitalRestaurantItem,renderServiceDetails,renderDigitalServiceControls} from './kitchen-timing.js';
const dateTime=new Intl.DateTimeFormat('pt-MZ',{
 timeZone:'Africa/Maputo',dateStyle:'short',timeStyle:'short'
});
const time=s=>esc(dateTime.format(new Date(s)));
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
const label=t=>esc(t.label)+(t.customer_label&&t.customer_label!==t.label?' · '+esc(t.customer_label):'');

const counterLabels={pending:'Por entregar',delivered:'Entregue',cancel_review:'Cancelamento em revisão',cancelled:'Cancelado'};
const reviewLabels={returned:'Devolvido em condições de venda',loss:'Baixa por perda aprovada',reject:'Cancelamento recusado'};
const actionForm=(action,tab,body,item)=>prontoForm({className:'shop-form',attributes:{'data-shop-form':'restaurant_'+action},bodyHTML:hidden('tab_id',tab.id)+(item?hidden('item_id',item.id):'')+body});
const cancelButton=(tab,item)=>'<details><summary>'+(item.counter_status==='pending'?'Cancelar pedido':'Pedir cancelamento')+'</summary>'+
 actionForm('counter_cancel',tab,'<label>Motivo<textarea name="reason" required minlength="3" maxlength="180"></textarea></label>'+
 '<button type="submit">Confirmar pedido de cancelamento</button>',item)+'</details>';
const counterHistory=item=>
 (item.delivered_at?'<p>Entregue por '+esc(item.delivered_by||'Operador')+' em '+time(item.delivered_at)+'</p>':'')+
 (item.cancel_reason?'<p>'+esc(item.cancelled_by||'Operador')+' pediu cancelamento em '+time(item.cancel_requested_at)+
  ' · '+esc(item.cancel_reason)+'</p>':'')+
 (item.cancel_resolution?'<p>'+esc(reviewLabels[item.cancel_resolution])+' por '+esc(item.cancel_reviewed_by||'Responsável')+
  ' em '+time(item.cancel_reviewed_at)+'</p>':'');
export function restaurantServicePayload(command,fields,snapshot,products){
 const value=name=>String(fields.get(name)||'').trim();
 if(command==='tab_open'){
  const table_id=value('table_id'),customer_label=value('customer_label');
  if(!table_id&&!customer_label)throw Error('Seleccione uma mesa ou indique uma referência.');
  return {table_id,customer_label};
 }
 const tab_id=value('tab_id');
 const tab=snapshot.tabs.find(t=>t.id===tab_id&&t.state==='open');
 if(!tab)throw Error('Actualize e seleccione uma comanda aberta.');
 const item=tab.items.find(row=>row.id===value('item_id'));
 if(command==='item_add'){
  const product=products.find(p=>p.id===value('product_id'));
  const quantity=value('quantity').replace(',','.');
  if(!product)throw Error('Seleccione um produto.');
  try{toQuantity(quantity,product.unit);}catch{throw Error('Indique uma quantidade válida.');}
  return {tab_id,product_id:product.id,quantity,send_to_kitchen:fields.has('send_to_kitchen'),kitchen_note:value('kitchen_note')};
 }
 if(command==='counter_cancel'){
  const reason=value('reason');
  if(reason.length<3||reason.length>180)throw Error('Indique o motivo do cancelamento.');
  if(isDigitalRestaurantItem(item)&&item.counter_status!=='delivered')throw Error('O cancelamento deste artigo exige intervenção do responsável. Actualize a comanda.');
  return {tab_id,item_id:value('item_id'),reason};
 }
 if(command==='guest_item_deliver'){
  if(!isDigitalRestaurantItem(item)||item.kitchen_status!=='ready'||item.counter_status!=='pending')throw Error('Actualize a comanda e confirme que o artigo está pronto para entregar.');
  return {tab_id,item_id:item.id};
 }
 if(command==='counter_deliver'){
  if(isDigitalRestaurantItem(item))throw Error('Actualize a comanda para utilizar a entrega do pedido QR.');
  return {tab_id,item_id:value('item_id')};
 }
 if(command==='counter_review')return {tab_id,item_id:value('item_id'),resolution:value('resolution')};
 if(['tab_cancel','bill_request','bill_resume'].includes(command))return {tab_id};
 return null;
}

function renderBarPreparation(snapshot,role){
 const entries=snapshot.tabs.filter(tab=>tab.state==='open').flatMap(t=>t.items.filter(i=>isDigitalRestaurantItem(i)&&i.service_sector==='bar'&&i.counter_status==='pending'&&['queued','preparing'].includes(i.kitchen_status)).map(i=>({t,i})))
  .sort((a,b)=>restaurantPreparationOrder(a.i,b.i));
 return '<section class="shop-box" data-bar-preparation><h3>Preparação do bar</h3><p class="shop-help">Os artigos prontos passam à fila de entregas.</p>'+
  (entries.length?renderOrderBoard(entries,[['queued','Na fila'],['preparing','Em preparação']],entry=>entry.i.kitchen_status,({t,i})=>
   '<article class="credit-debt-item pronto-order-card" data-service-item="'+esc(i.id)+'"><strong>'+esc(t.label)+'</strong><h3>'+esc(i.quantity)+' '+esc(i.unit)+' · '+esc(i.product_name)+'</h3>'+
   renderServiceDetails(i)+renderKitchenStatus(i)+renderOrderAge(i.added_at,i.kitchen_ready_at,{active:true})+
   renderDigitalServiceControls(t,i,{role,preparation:true,delivery:false})+'</article>'):'<p class="shop-help">Não há artigos do bar por preparar.</p>')+'</section>';
}

export function renderCounterQueue({snapshot,role}){
 const header='<section class="shop-box"><h3>Pedidos do balcão</h3><div class="credit-debt-actions">'+
  '<button type="button" data-restaurant-refresh>Actualizar</button>'+
  '<button type="button" data-shop-view="restaurant">Ver comandas</button></div></section>';
 if(!snapshot)return header;
 const priority={pending:0,cancel_review:1,cancelled:2,delivered:3};
 const orders=snapshot.tabs.flatMap(t=>t.items.filter(i=>i.counter_status&&(isDigitalRestaurantItem(i)?i.counter_status!=='pending'||i.kitchen_status==='ready':!i.kitchen_status)).map(i=>({t,i})))
  .sort((a,b)=>priority[a.i.counter_status]-priority[b.i.counter_status]||Date.parse(a.i.added_at)-Date.parse(b.i.added_at));
 const cards=renderOrderBoard(orders,[['pending','Por entregar'],['cancel_review','Em revisão'],['delivered','Entregues'],['cancelled','Cancelados']],entry=>entry.i.counter_status,({t,i})=>{
  const digital=isDigitalRestaurantItem(i);
  const deliver=!digital&&t.state==='open'&&i.counter_status==='pending'?
   actionForm('counter_deliver',t,'<button type="submit">Marcar como entregue</button>',i):'';
  const review=!digital&&t.state==='open'&&i.counter_status==='cancel_review'&&['owner','manager'].includes(role)?
   actionForm('counter_review',t,'<label>Decisão<select name="resolution" required>'+
    '<option value="">Seleccione</option><option value="returned">Devolvido em condições de venda</option>'+
    '<option value="loss">Aprovar e dar baixa por perda</option><option value="reject">Recusar cancelamento</option>'+
    '</select></label><button type="submit">Guardar decisão</button>',i):'';
  const reviewPending=i.counter_status==='cancel_review'&&t.state==='open';
  const waiting=i.counter_status==='pending'&&t.state==='open';
  return '<article class="credit-debt-item pronto-order-card" data-service-item="'+esc(i.id)+'"><strong>'+label(t)+'</strong>'+
   '<h3>'+esc(i.quantity)+' '+esc(i.unit)+' · '+esc(i.product_name)+'</h3>'+
   '<span class="credit-tag">'+esc(counterLabels[i.counter_status])+'</span>'+
   (digital?renderServiceDetails(i)+renderKitchenStatus(i)+(role!=='comanda'&&Number.isSafeInteger(i.unit_total_cents)&&Number.isSafeInteger(i.line_total_cents)?'<p>Preço confirmado por unidade: '+MONEY(i.unit_total_cents)+' · Valor confirmado da linha: '+MONEY(i.line_total_cents)+'</p>':''):'')+
   renderOrderAge(reviewPending?i.cancel_requested_at:i.added_at,i.counter_status==='delivered'?i.delivered_at:i.cancel_reviewed_at||i.cancel_requested_at,{active:waiting||reviewPending,label:reviewPending?'Tempo em revisão':'Tempo desde o pedido'})+
   '<p>Pedido em '+time(i.added_at)+'</p>'+
   counterHistory(i)+deliver+review+(digital?renderDigitalServiceControls(t,i,{role,review:true}):'')+'</article>';
 });
 const bills=snapshot.tabs.filter(t=>t.state==='open'&&t.bill_requested_at);
 const billing=bills.length?'<section class="shop-box"><h3>Aguardam pagamento</h3>'+
  bills.map(t=>'<p><strong>'+label(t)+'</strong> · '+time(t.bill_requested_at)+'</p>').join('')+
  '<button type="button" data-shop-view="restaurant">Ver mesas a cobrar</button></section>':'';
 return header+renderBarPreparation(snapshot,role)+billing+'<section class="shop-box"><h3>Entregas e cancelamentos</h3>'+
  (orders.length?cards:'<p class="shop-help">Ainda não há pedidos neste balcão.</p>')+'</section>';
}

// Legacy snapshots expose the table name but not the tab's table_id.
 // Only link an occupied table when the match is unambiguous. An ambiguous
 // name (including a walk-in reference) must never auto-select a charge.
export function restaurantTableMap(snapshot){
 const open=snapshot.tabs.filter(t=>t.state==='open');
 return snapshot.tables.map(table=>{
  const explicit=open.filter(t=>t.table_id===table.id);
  const legacy=open.filter(t=>!Object.hasOwn(t,'table_id')&&t.label===table.name);
  const uniqueName=snapshot.tables.filter(t=>t.name===table.name).length===1;
  const tab=table.occupied?(explicit.length===1?explicit[0]:explicit.length===0&&uniqueName&&legacy.length===1?legacy[0]:null):null;
  return {table,tab,status:!table.occupied?'free':tab?.bill_requested_at?'bill':'occupied'};
 });
}
export function renderRestaurantTabs({snapshot,products,role,session,openingRequired,view,activeTabId=null,tableMap=false,selection='',guestQueue=null,serviceMode='tables',defaultService='tables'}){
 const kitchen=view==='kitchen';
 const comanda=role==='comanda';
 const atCounter=tableMap&&serviceMode==='counter'&&!comanda;
 const switcher=!tableMap||comanda?'':'<div class="service-mode" role="group" aria-label="Tipo de atendimento">'+
  '<button type="button" data-serve="tables" aria-pressed="'+!atCounter+'">Mesas</button>'+
  '<button type="button" data-serve="counter" aria-pressed="'+atCounter+'">Balcão</button>'+
  (role==='owner'&&defaultService!==serviceMode?'<button type="button" data-serve-default>Usar por defeito nesta filial</button>':'')+'</div>';
 const header=switcher+'<section class="shop-box service-toolbar"><h3>'+(kitchen?'Pedidos da cozinha':atCounter?'Serviço ao balcão':'Mesas e pedidos')+'</h3>'+
  '<div class="credit-debt-actions">'+(comanda?'':'<button type="button" data-shop-view="'+(kitchen?'restaurant':'kitchen')+'">'+
  (kitchen?'Voltar às comandas':'Abrir cozinha')+'</button>'+
  (kitchen?'':'<button type="button" data-shop-view="counter">Pedidos do balcão</button>'))+
  '<button type="button" data-restaurant-refresh>Actualizar</button></div></section>'+
  (!kitchen&&!comanda?'<div data-restaurant-payment-recovery></div>':'');
 if(!snapshot)return header+'<section class="shop-box"><p class="shop-help">Actualize para consultar este balcão.</p></section>';
 const open=snapshot.tabs.filter(t=>t.state==='open')
  .sort((a,b)=>Number(Boolean(b.bill_requested_at))-Number(Boolean(a.bill_requested_at)));
 if(kitchen){
  const queue=open.flatMap(t=>t.items.filter(i=>i.kitchen_status&&i.kitchen_status!=='cancelled'&&i.service_sector!=='bar'&&(!isDigitalRestaurantItem(i)||i.counter_status==='pending')).map(i=>({t,i})))
   .sort((a,b)=>Number(a.i.kitchen_status==='ready')-Number(b.i.kitchen_status==='ready')||
    restaurantPreparationOrder(a.i,b.i));
  return header+'<section class="shop-box"><h3>Fila deste balcão</h3>'+
   (queue.length?renderOrderBoard(queue,[['queued','Na fila'],['preparing','Em preparação'],['ready','Prontos']],entry=>entry.i.kitchen_status,({t,i})=>'<article class="credit-debt-item pronto-order-card" data-service-item="'+esc(i.id)+'"><strong>'+esc(t.label)+'</strong><h3>'+esc(i.quantity)+' '+esc(i.unit)+' · '+esc(i.product_name)+'</h3>'+
    renderKitchenStatus(i)+renderOrderAge(i.added_at,i.kitchen_ready_at,{active:i.kitchen_status!=='ready'})+
    '<p>Enviado em '+time(i.added_at)+'</p>'+
    renderServiceDetails(i)+
    (isDigitalRestaurantItem(i)?renderDigitalServiceControls(t,i,{role,preparation:true,delivery:false}):i.kitchen_status==='ready'?'':'<form class="shop-form" data-shop-form="restaurant_kitchen_update">'+
     hidden('tab_id',t.id)+hidden('item_id',i.id)+hidden('status',i.kitchen_status==='queued'?'preparing':'ready')+
     '<button class="shop-submit" type="submit">'+(i.kitchen_status==='queued'?'Começar preparação':'Marcar como pronto')+'</button></form>')+
    (!isDigitalRestaurantItem(i)?renderRestaurantEtaPriority(i,{role}):'')+
    (!isDigitalRestaurantItem(i)&&['queued','preparing'].includes(i.kitchen_status)&&['owner','manager'].includes(role)?
     '<details><summary>Cancelar pedido da cozinha</summary>'+
     actionForm('kitchen_cancel',t,'<label>Motivo<textarea name="reason" required minlength="3" maxlength="180"></textarea></label>'+
      '<button type="submit">Confirmar cancelamento</button>',i)+'</details>':'')+
    '</article>'):'<p class="shop-help">Não há pedidos de cozinha para mostrar.</p>')+'</section>';
 }

 const mapMode=tableMap&&!comanda;
 const mapped=mapMode?restaurantTableMap(snapshot):[];
 // Keep unmatched legacy tabs accessible by reference even when table_id is absent.
 const visibleTabs=atCounter?open.filter(tab=>!tab.table_id&&!mapped.some(row=>row.tab===tab)):open;
 const currentTable=mapMode&&!atCounter?mapped.find(m=>'table:'+m.table.id===selection):null;
 const currentTab=mapMode?(currentTable?.tab||visibleTabs.find(t=>'tab:'+t.id===selection)):null;
 const tableCreate=['cashier','comanda'].includes(role)?'':prontoForm({className:'shop-form',attributes:{'data-shop-form':'restaurant_table_create'},bodyHTML:prontoField({name:'name',label:'Nome da mesa',required:true,attributes:{maxlength:60,placeholder:'Mesa 1'}})+prontoButton({label:'Adicionar mesa',type:'submit',variant:'primary'})});
 const tables=mapMode?prontoCard({title:atCounter?'Pedidos ao balcão':'Mesas deste balcão',className:'shop-box restaurant-map-card',bodyHTML:
  (atCounter?'<button type="button" class="service-new" data-serve="counter">+ Novo pedido ao balcão</button>':
   '<div class="restaurant-map-legend">'+[['free','Livres'],['occupied','Ocupadas'],['bill','Aguardam pagamento']].map(([key,text])=>'<span data-state="'+key+'"><i aria-hidden="true"></i>'+text+' <strong>'+mapped.filter(m=>m.status===key).length+'</strong></span>').join('')+'</div>'+
  (mapped.length?'<div class="restaurant-table-map">'+mapped.map(({table,tab,status})=>'<button type="button" class="restaurant-table-tile" data-restaurant-select="'+esc('table:'+table.id)+'" data-state="'+status+'" aria-pressed="'+String(currentTable?.table.id===table.id||!!(currentTab&&tab?.id===currentTab.id))+'"><span class="restaurant-tile-state"><i aria-hidden="true"></i>'+({free:'Livre',occupied:'Ocupada',bill:'Aguarda pagamento'}[status])+'</span><strong>'+esc(table.name)+'</strong><span class="restaurant-tile-meta">'+(tab?tab.items.filter(i=>i.counter_status!=='cancelled'&&i.kitchen_status!=='cancelled').length+' artigo(s)':status==='free'?'Abrir atendimento':'Consultar atendimento')+'</span>'+(tab&&Number.isSafeInteger(tab.total_cents)?'<span class="restaurant-tile-total">'+MONEY(tab.total_cents)+'</span>':'')+'<span class="restaurant-tile-guest" data-restaurant-guest-counts="'+esc(table.id)+'"'+(restaurantGuestTableLabel(guestQueue,table.id)?'':' hidden')+'>'+esc(restaurantGuestTableLabel(guestQueue,table.id))+'</span></button>').join('')+'</div>':'<p class="shop-help">Ainda não há mesas configuradas.</p>')+
  (tableCreate?'<details class="restaurant-create-table"><summary>Adicionar mesa</summary>'+tableCreate+'</details>':''))+
  '<div class="restaurant-open-list"><h4>Atendimentos abertos</h4>'+(visibleTabs.length?visibleTabs.map(t=>'<button type="button" class="pronto-button restaurant-open-tab" data-restaurant-select="'+esc('tab:'+t.id)+'" aria-pressed="'+String(currentTab?.id===t.id)+'"><span>'+label(t)+'<small>'+time(t.opened_at)+(t.bill_requested_at?' · Conta pedida':'')+'</small></span><strong>'+MONEY(t.total_cents)+'</strong></button>').join(''):'<p class="shop-help">Sem atendimentos abertos.</p>')+'</div>'}):'<section class="shop-box"><h3>Mesas deste balcão</h3>'+
  (snapshot.tables.map(t=>'<p><strong>'+esc(t.name)+'</strong> · '+(t.occupied?'Ocupada':'Livre')+'</p>').join('')||
    '<p class="shop-help">Ainda não há mesas configuradas.</p>')+
  (['cashier','comanda'].includes(role)?'':prontoForm({className:'shop-form',attributes:{'data-shop-form':'restaurant_table_create'},bodyHTML:prontoField({name:'name',label:'Nome da mesa',required:true,attributes:{maxlength:60,placeholder:'Mesa 1'}})+prontoButton({label:'Adicionar mesa',type:'submit',variant:'primary'})}))+'</section>';
 const start=atCounter?'<section class="shop-box"><h3>Novo pedido ao balcão</h3>'+
  '<form data-shop-form="restaurant_tab_open" class="shop-form">'+
  '<label>Cliente ou referência<input name="customer_label" maxlength="60" required placeholder="Ex. Pedido 12"></label>'+
  '<button type="submit" class="shop-submit">Abrir pedido</button></form></section>':'<section class="shop-box"><h3>'+(currentTable?.status==='free'?'Abrir '+esc(currentTable.table.name):'Abrir mesa')+'</h3>'+
  '<form data-shop-form="restaurant_tab_open" class="shop-form">'+
  '<label>Mesa<select name="table_id"><option value="">Sem mesa</option>'+
  snapshot.tables.filter(t=>!t.occupied).map(t=>'<option value="'+esc(t.id)+'"'+(currentTable?.status==='free'&&currentTable.table.id===t.id?' selected':'')+'>'+esc(t.name)+'</option>').join('')+
  '</select></label><label>Cliente ou referência<input name="customer_label" maxlength="60" '+
  'placeholder="Obrigatório quando não há mesa"></label>'+prontoButton({label:'Abrir mesa',type:'submit',variant:'primary'})+'</form></section>';
 const selected=mapMode?(currentTab?[currentTab]:[]):activeTabId===null?open:open.filter(t=>t.id===activeTabId);
 const picker=comanda&&open.length?'<label>Seleccionar atendimento<select id="comanda-tab">'+
  '<option value="">Seleccione</option>'+open.map(t=>'<option value="'+esc(t.id)+'"'+(activeTabId===t.id?' selected':'')+'>'+
   label(t)+(t.bill_requested_at?' · Aguarda pagamento':'')+'</option>').join('')+'</select></label>':'';
 const orders='<section class="shop-box'+(mapMode?' restaurant-attendance-card':'')+'"><h3>'+(mapMode?'Atendimento e cobrança':'Atendimentos abertos')+'</h3>'+picker+
  (selected.map(t=>{
   const preparing=t.items.some(i=>['queued','preparing'].includes(i.kitchen_status));
   const counterPending=t.items.some(i=>['pending','cancel_review'].includes(i.counter_status));
   const activeItems=t.items.some(i=>i.counter_status!=='cancelled');
   const lines=t.items.map(i=>'<li data-service-item="'+esc(i.id)+'">'+esc(i.quantity)+' '+esc(i.unit)+' · '+esc(i.product_name)+
    (i.kitchen_status?' '+renderKitchenStatus(i)+(!isDigitalRestaurantItem(i)?renderRestaurantItemEta(i):'')+(i.cancel_reason?'<p>Motivo: '+esc(i.cancel_reason)+'</p>':''):'')+
    (isDigitalRestaurantItem(i)?renderServiceDetails(i)+counterHistory(i)+renderDigitalServiceControls(t,i,{role,review:!comanda}):
     (i.counter_status&&!i.kitchen_status?' · '+esc(counterLabels[i.counter_status])+counterHistory(i):'')+
     (['pending','delivered'].includes(i.counter_status)?cancelButton(t,i):''))+'</li>').join('');
   const add=t.bill_requested_at?'':'<form class="shop-form" data-shop-form="restaurant_item_add">'+hidden('tab_id',t.id)+
    '<label>Produto<select name="product_id" required><option value="">Seleccione</option>'+
    products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.unit)+'</option>').join('')+'</select></label>'+
    '<label>Quantidade<input name="quantity" inputmode="decimal" value="1" required></label>'+
    '<label><input type="checkbox" name="send_to_kitchen"> Enviar à cozinha</label>'+
    '<label>Observação para a cozinha<input name="kitchen_note" maxlength="180"></label>'+
    '<button type="submit">Adicionar pedido</button></form>';
   const bill=activeItems?actionForm(t.bill_requested_at?'bill_resume':'bill_request',t,
    '<button type="submit"'+(t.bill_requested_at?' class="secondary"':'')+'>'+(t.bill_requested_at?'Retomar atendimento':'Pedir conta')+'</button>'):'';
   const close=!activeItems?'<form class="shop-form" data-shop-form="restaurant_tab_cancel">'+hidden('tab_id',t.id)+
    '<button type="submit">Cancelar atendimento vazio</button></form>':
    comanda?'':counterPending?'<p class="shop-help">Aguarda entregas ou decisões de cancelamento do balcão.</p>':
    preparing?'<p class="shop-help">Aguarda pedidos da cozinha.</p>':
    !session&&openingRequired?'<p class="shop-help">Abra o caixa para cobrar esta comanda.</p><button type="button" class="shop-submit" data-sale-open-cash>Abrir caixa</button>':
    '<details class="restaurant-checkout"><summary class="restaurant-charge">'+(atCounter||t.customer_label===t.label?'Cobrar pedido':'Cobrar mesa')+' · '+MONEY(t.total_cents)+'</summary>'+
    '<dialog class="sale-dialog service-payment" aria-label="Pagamento da comanda">'+
    '<div class="sale-dialog-heading"><h2>Pagamento</h2><button type="button" data-sale-cancel aria-label="Voltar à comanda">×</button></div>'+
    '<div class="sale-amount"><span>'+label(t)+'</span><strong>'+MONEY(t.total_cents)+'</strong></div>'+
    '<form data-shop-form="restaurant_tab_pay" class="shop-form" data-restaurant-total="'+esc(t.total_cents)+'">'+
    hidden('tab_id',t.id)+
    '<div class="service-methods" role="group" aria-label="Meio de pagamento">'+
     Object.entries({cash:'Dinheiro',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência'}).map(([id,title])=>
      '<button type="button" data-service-method="'+id+'" aria-pressed="'+(id==='cash')+'">'+title+'</button>').join('')+'</div>'+
    '<label hidden>Meio de pagamento<select name="method" required><option value="cash">Dinheiro</option>'+
    '<option value="mpesa">M-Pesa</option><option value="emola">e-Mola</option><option value="transfer">Transferência</option></select></label>'+
    '<label data-restaurant-cash>Dinheiro recebido (MT)<input name="cash_received" inputmode="decimal" required placeholder="Valor entregue pelo cliente"></label>'+
    '<p class="shop-help" data-restaurant-change role="status">Indique o valor recebido para calcular o troco.</p>'+
    '<label data-restaurant-digital hidden>Referência do pagamento digital<input name="reference" maxlength="128"></label>'+
    '<label data-restaurant-digital hidden><input type="checkbox" name="confirmed"> Confirmei o recebimento digital</label>'+
    '<p class="shop-help" data-restaurant-payment-status role="status"></p>'+
    '<p class="shop-error" role="alert" data-service-feedback hidden></p>'+
    '<div class="sale-dialog-actions"><button type="button" data-sale-cancel>Voltar</button>'+
    '<button type="submit" class="shop-submit">Confirmar pagamento e fechar</button></div></form></dialog></details>';
   return '<article class="cash-session-card"><strong>'+label(t)+(comanda?'':' · '+MONEY(t.total_cents))+'</strong>'+
    (t.bill_requested_at?'<span class="credit-tag">Aguarda pagamento</span>':'')+
    '<p>Aberta em '+time(t.opened_at)+'</p>'+(lines?'<ul>'+lines+'</ul>':'')+close+bill+add+'</article>';
  }).join('')||(open.length?'<p class="shop-help">Seleccione uma mesa para atender.</p>':'<p class="shop-help">Sem atendimentos abertos.</p>'))+'</section>';
 const paid=snapshot.tabs.filter(t=>t.state==='paid');
 const mapPanel=currentTab?orders:currentTable&&currentTable.status!=='free'?prontoCard({title:currentTable.table.name,className:'shop-box',description:'Não foi possível identificar esta comanda de forma inequívoca. Escolha o atendimento correcto na lista de atendimentos abertos antes de cobrar.'}):start;
 return header+(mapMode?'<div class="restaurant-map-layout">'+tables+'<aside class="restaurant-detail-panel" aria-label="Atendimento seleccionado">'+mapPanel+'</aside></div>':'<div class="shop-two">'+tables+start+'</div>'+orders)+
  (!comanda&&paid.length?'<section class="shop-box"><h3>Mesas pagas recentemente</h3>'+
   paid.map(t=>'<p>'+label(t)+' · '+MONEY(t.total_cents)+' · '+time(t.closed_at)+
    ' · Venda '+esc(saleReference(t.sale_id,t.closed_at)||'—')+'</p>').join('')+'</section>':'');
}
