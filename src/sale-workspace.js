// Focused selling view. All product data, prices and actions come from the merchant session.
import {esc,MONEY} from './supabase-shop-core.js';
import {icon} from './icons.js';
import {categoryFilterValue,saleCatalogCategories,saleCategoryLabel} from './sale-catalog-preferences.js';

const paths={
 store:'M3 10v10h18V10M2 8l2-5h16l2 5a3.33 3.33 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.33 3.33 0 0 1 2 8ZM10 20v-6h4v6',
 basket:'M2 9h20M3 9l2 12h14l2-12M6 9l5-6m7 6-5-6M10 13v4m4-4v4',
 delete:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
 search:'M17 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 16l6 6',
 scan:'M2 7V3h4m12 0h4v4M2 17v4h4m12 0h4v-4M6 8v8m3-8v8m3-8v8m4-8v8m3-8v8',
 next:'M3 12h18m-7-7 7 7-7 7',back:'M21 12H3m7 7-7-7 7-7',
 bottle:'M10 2h4v6l3 4v9H7v-9l3-4V2ZM7 12h10M10 5h4',
 loaf:'M2 16c0-6 6-11 12-11 5 0 8 3 8 8 0 4-5 6-13 6-4 0-7-1-7-3ZM6 9l3 4m1-7 3 4m1-5 3 3',
 milk:'M6 8l3-4V2h8v2l2 4v13H6ZM6 8h13M9 4h8m-2 4v13',
 apple:'M12 8c-6-4-11 1-8 8 3 8 6 4 8 4s5 4 8-4c3-7-2-12-8-8Zm0-1c0-3 2-5 5-5m-5 5L9 3',
 heart:'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2.2c-1 .8-2 .8-2 2.8m0 3v.1'
};
const glyph=name=>paths[name]?'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[name]+'"/></svg>':icon(name);
export const saleMoney=MONEY;
const money=saleMoney;
function categoryIcon(label){
 const key=String(label||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/bebida|agua|sumo|refrigerante/.test(key))return 'bottle';
 if(/mercearia|alimento/.test(key))return 'basket';
 if(/padaria|pao|pastelaria/.test(key))return 'loaf';
 if(/laticinio|lacticinio|leite|iogurte/.test(key))return 'milk';
 if(/fruta|legume|vegetal|horticola/.test(key))return 'apple';
 if(/medicamento|farmacia|comprimido|capsula|xarope/.test(key))return 'pharmacy';
 return 'products';
}

export function saleHeader({grant,branch,branches,nav,branding,brandHTML,session,optional,toolbarHTML,actionsHTML,profileHTML,holdHTML,heldCount,hasDraft}){
 const back=nav.find(([key])=>key==='operations')||nav.find(([key])=>key==='cash')||nav.find(([key])=>key!=='sell');
 const backAttr=back?'data-shop-view="'+esc(back[0])+'"':'data-shop-view="history"';
 const logo=branding?.appBrandingEnabled?brandHTML:
  '<svg class="sale-mark" viewBox="0 0 36 36" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 2h20a11.5 11.5 0 0 1 0 23H13L3 35ZM13 10v7h9a3.5 3.5 0 1 0 0-7Z"/></svg><strong>Pronto POS</strong>';
 const title=branches.length>1||branch?.name&&branch.name!=='Principal'?branch?.name:grant.name;
 return '<button type="button" class="sale-home" '+backAttr+' title="Voltar ao menu" ><span class="ui-sr">Voltar ao menu </span>'+logo+'</button>'+
  '<details class="sale-store"><summary title="Opções da loja e da venda">'+glyph('store')+'<strong>'+esc(title||grant.name)+'</strong>'+icon('chevron_down')+'</summary>'+
   '<div class="sale-options"><button type="button" '+backAttr+'>'+glyph('back')+'Voltar ao menu</button>'+
   holdHTML+'<button type="button" data-shop-view="held">'+icon('held')+'Vendas em espera ('+heldCount+')</button>'+
   '<button type="button" data-sale-extras>'+icon('inventory')+'Rascunhos e opções da venda'+(hasDraft?' · 1':'')+'</button>'+
   toolbarHTML+'<div class="sale-tools">'+actionsHTML+'</div></div></details>'+
  '<button type="button" '+(session||optional?'data-shop-view="cash"':'data-sale-open-cash')+' class="sale-shift" data-shift="'+(session?'open':optional?'optional':'closed')+'" title="Ir ao caixa">'+
    '<i></i>'+(session?'Caixa aberto':optional?'Abertura opcional':'Caixa fechado')+'</button>'+profileHTML;
}
export function saleProfileTools(){
 return '<button type="button" data-sale-pin="lock">'+glyph('lock')+'Bloquear</button>'+
  '<button type="button" data-sale-pin="change">'+icon('settings')+'Alterar PIN</button>';
}

export function saleCatalog({products,query,filter,preferences,canCreate,cards,pharmacy=false}){
 const placeholder=pharmacy?'Nome, princípio activo ou código de barras':'Pesquisar produto ou código de barras';
 const chip=(value,name,picture)=>'<button type="button" data-sale-filter="'+esc(value)+'" aria-pressed="'+(filter===value)+'">'+glyph(picture)+'<span>'+esc(name)+'</span></button>';
 const categories=saleCatalogCategories(products,preferences?.categoryOrder);
 const favorites=new Set(preferences?.favoriteProductIds);
 return '<section class="sale-catalog" aria-label="Produtos">'+
  '<div class="shop-search-control sale-search">'+glyph('search')+
  '<input id="shop-search" type="search" aria-label="'+placeholder+'" autocomplete="off"  value="'+esc(query)+'" placeholder="'+placeholder+'" >'+
  '<button type="button" class="shop-scan-launch" data-shop-scan aria-label="Abrir câmara para ler QR code ou código de barras" title="Ler código">'+glyph('scan')+'</button></div>'+
  '<div class="sale-categories" role="group" aria-label="Categorias">'+chip('','Todos','module')+
  (products.some(p=>favorites.has(p.id))?chip('favorites','Favoritos','heart'):'')+
  categories.map(c=>chip(categoryFilterValue(c),saleCategoryLabel(c),categoryIcon(c))).join('')+'</div>'+
  '<div class="sale-products" id="shop-product-results">'+cards+'</div>'+
  (!products.length&&canCreate?'<button type="button" class="sale-create" data-shop-view="products">Adicionar produto</button>':'')+
  '</section>';
}
function picture(p){
 return '<span class="sale-picture" aria-hidden="true">'+glyph(p.medicine&&p.medicine.form!=='Artigo de higiene'?'pharmacy':categoryIcon(p.category))+
  (p.photoPath?'<img data-shop-product-photo="'+esc(p.photoPath)+'" alt="" loading="lazy" decoding="async">':'')+'</span>';
}
export function saleProduct(p,quantity,favorite){
 const stock=(p.availableStock??p.stock)-quantity;
 const med=p.medicine;
 const description=med?[med.active,med.strength,med.form,med.pack].filter(v=>v&&v!=='Não aplicável').join(' · '):'';
 const label=med?'<small class="sale-medicine-info">'+esc(description)+'</small>':'';
 const expiry=p.lot?String(p.lot.expiry).split('-').reverse().join('/'):'';
 const lot=p.lot?'<small class="sale-lot">Lote '+esc(p.lot.number)+' · Val. '+esc(expiry)+
  '<br>Disponível '+esc(stock)+' '+esc(p.unit)+'</small>':'';
 const rx=p.requiresPrescription?'<span class="sale-rx">Sob receita</span>':'';
 const detail=esc(p.code+' · '+p.category+' · '+MONEY(p.priceCents)+' / '+p.unit+' · Disponível: '+(p.availableStock??p.stock)+(description?' · '+description:''));
 return '<article class="shop-product"><button type="button" class="sale-item" data-shop-add="'+esc(p.id)+'"'+
  (stock<=0?' disabled':'')+' title="'+detail+'" ><span class="ui-sr">Adicionar </span>'+
  picture(p)+rx+'<span class="sale-item-info"><strong>'+esc(p.name)+'</strong>'+label+lot+'<b>'+money(p.priceCents)+
  (p.unit&&p.unit!=='un'?'<small> / '+esc(p.unit)+'</small>':'')+'</b></span>'+
  '<span class="sale-add" aria-hidden="true">+</span>'+
  (favorite?'<span class="shop-product-favorite" aria-label="Favorito">★</span>':'')+
  (stock<=0||stock<=p.minStock?'<span class="sale-low">'+(stock<=0?((p.availableStock??p.stock)>0?'Limite atingido':med?'Sem lote disponível':'Sem stock'):'Restam '+esc(stock))+'</span>':'')+
  '</button></article>';
}
export function saleLine({product,amount,controls,byValue,quantityLabel}){
 const id=esc(product.id),name=esc([product.name,product.medicine?.strength,product.medicine?.pack].filter(v=>v&&v!=='Não aplicável').join(' · '));
 return '<div class="shop-cart-row sale-line">'+picture(product)+
  '<details class="sale-line-menu"><summary title="Opções do artigo" aria-label="Opções de '+name+'">'+name+icon('chevron_down')+'</summary>'+
  '<div><small>'+esc(product.code)+' · '+MONEY(product.priceCents)+' / '+esc(product.unit)+'</small>'+
   '<button type="button" data-shop-value-toggle="'+id+'" aria-pressed="'+byValue+'">'+(byValue?'Por quantidade':'Por valor (MT)')+'</button>'+
   '<button type="button" data-remove="'+id+'" aria-label="Remover '+name+'">Remover</button></div></details>'+
  '<div class="shop-cart-qty">'+controls+'</div>'+
  '<strong class="sale-line-price">'+money(amount)+(byValue?'<small>'+esc(quantityLabel)+'</small>':'')+'</strong></div>';
}

export function salePanel({cart,cartHTML,customerHTML,discountHTML,taxesHTML,subtotal,total,blocked,hasError,pendingHTML,paymentHTML,rxLabel=''}){
 const disabled=(!cart.length||hasError||pendingHTML)?' disabled':'';
 const summary='<div class="sale-amount"><span>Total</span><strong>'+money(total)+'</strong></div>';
 const pay=blocked&&cart.length&&!pendingHTML?'<button type="button" data-sale-open-cash data-sale-pay class="sale-pay"'+disabled+'>Abrir caixa '+glyph('next')+'</button>':
  '<button type="button" data-sale-pay class="sale-pay"'+disabled+'>'+(rxLabel||'Pagar '+money(total))+glyph('next')+'</button>';
 return '<section id="shop-checkout-panel" class="sale-basket" aria-label="Venda actual">'+
  '<button type="button" class="sale-cart-open" data-sale-cart>'+glyph('basket')+'Ver venda ('+cart.length+')<strong>'+money(total)+'</strong>'+glyph('next')+'</button>'+
  '<div class="sale-basket-body">'+
   '<div class="sale-heading"><button type="button" data-sale-products aria-label="Voltar aos produtos">'+glyph('back')+'</button>'+
   glyph('basket')+'<h2 tabindex="-1">Venda actual</h2>'+
   (cart.length&&!pendingHTML?'<button type="button" data-sale-quotation title="Imprimir ou guardar cotação" aria-label="Cotação">'+icon('quotation')+'<span>Cotação</span></button>':'')+
   '<button type="button" data-sale-clear title="Limpar venda" aria-label="Limpar venda"'+(!cart.length||pendingHTML?' disabled':'')+'>'+glyph('delete')+'</button></div>'+
   '<div class="sale-client">'+icon('user')+customerHTML+icon('chevron_down')+'</div>'+
   '<div class="shop-cart-list sale-lines">'+(cartHTML||'<p class="sale-empty">'+glyph('basket')+'Escolha um produto para iniciar a venda.</p>')+'</div>'+
   '<div class="sale-totals"><div><span>Subtotal</span><span>'+money(subtotal)+'</span></div>'+taxesHTML+discountHTML+
    (hasError?'<p class="shop-error" role="alert">Confira os artigos, as quantidades e o desconto no carrinho.</p>':'')+summary+pay+'</div>'+
   pendingHTML+'</div>'+
   '<dialog class="sale-dialog sale-payment" aria-labelledby="sale-payment-title">'+
   '<div class="sale-dialog-heading"><h2 id="sale-payment-title">Pagamento</h2>'+
   '<button type="button" data-sale-back aria-label="Voltar à venda">×</button></div>'+
   '<div class="sale-amount"><span>Total a receber</span><strong>'+money(total)+'</strong></div>'+
   paymentHTML+'</dialog></section>';
}

export function cashDialog({grant,branch,cashState,userId}){
 const blocked=cashState?.sessions.some(s=>s.operatorId===userId&&['pending','blocked'].includes(s.status));
 return '<dialog class="sale-dialog sale-opening" aria-labelledby="sale-opening-title">'+
  '<div class="sale-dialog-heading"><h2 id="sale-opening-title">Abrir caixa</h2><button type="button" data-sale-cancel aria-label="Fechar">×</button></div>'+
  '<p class="sale-opening-location">'+esc(grant.name)+' · '+esc(branch?.name)+'</p>'+
  (blocked?'<p class="shop-error">Tem uma sessão bloqueada ou pendente de fecho. Resolva a sessão na área Caixa antes de abrir outra.</p><button type="button" data-sale-cancel>Voltar à venda</button>':
  '<form data-shop-form="cash_open" class="shop-form" data-sale-opening>'+
   '<label>Terminal físico<input name="device_id" value="CAIXA-01" minlength="2" maxlength="100" required></label>'+
   '<label>Fundo inicial de caixa (MT)<input name="opening_cash" type="number" value="0" min="0" step="0.01" inputmode="decimal" required></label>'+
   '<p class="shop-help">Pode abrir com 0,00 MT. O fundo inicial não conta como venda.</p>'+
   '<p data-opening-feedback class="shop-error" role="alert" hidden></p>'+
   '<div class="sale-dialog-actions"><button type="button" data-sale-cancel>Cancelar</button>'+
   '<button class="shop-submit" type="submit">Confirmar abertura</button></div></form>')+'</dialog>';
}

export function openSaleDialog(dialog,onClose){
 if(!dialog)return;
 if(!dialog.hasAttribute('data-close-bound')){
  dialog.setAttribute('data-close-bound','');
  dialog.addEventListener('close',()=>{
   dialog.removeAttribute('data-close-bound');
   if(dialog.isConnected&&!dialog.open)onClose?.();
  },{once:true});
 }
 if(!dialog.open)dialog.showModal();
}

// The stage and scroll position survive a re-render of the sales workspace.
export function showSaleStage(root,stage,focus=true){
 const shell=root.querySelector('.shop-selling:not(.shop-fast-cashier)');
 if(!shell)return;
 const dialog=shell.querySelector('.sale-payment');
 const leaving=stage!=='pay'&&dialog?.open;
 if(leaving)dialog.close();
 shell.dataset.saleStage=stage;
 if(stage==='pay'){
  openSaleDialog(dialog,()=>{
   if(shell.dataset.saleStage!=='pay')return;
   shell.dataset.saleStage='cart';
   shell.querySelector('.sale-pay')?.focus({preventScroll:true});
  });
  if(focus)dialog?.querySelector('[data-shop-method][aria-pressed="true"],[data-shop-credit][aria-pressed="true"]')?.focus({preventScroll:true});
  return;
 }
 if(focus){
  const target=stage==='cart'?(leaving?'.sale-pay':'.sale-heading h2'):'[data-sale-cart]';
  shell.querySelector(target)?.focus({preventScroll:true});
  const panel=shell.querySelector('.sale-basket-body');
  if(panel)panel.scrollTop=0;
 }
}

export function captureSaleView(root){
 const previous=root.querySelector('.shop-selling:not(.shop-fast-cashier)');
 const step=previous?.dataset.saleStage;
 const top=previous?.querySelector('.sale-products')?.scrollTop||0;
 const left=previous?.querySelector('.sale-categories')?.scrollLeft||0;
 const lines=previous?.querySelector('.sale-lines')?.scrollTop||0;
 const count=previous?.querySelectorAll('.sale-line').length||0;
 const focus=previous?.contains(document.activeElement)?document.activeElement:null;
 return ({pending,quantity})=>{
  const grid=root.querySelector('.sale-products');
  if(!grid)return;
  const basket=root.querySelector('.sale-lines');
  const stage=pending?'cart':quantity&&step?step:'catalog';
  showSaleStage(root,stage,false);
  grid.scrollTop=top;
  root.querySelector('.sale-categories').scrollLeft=left;
  basket.scrollTop=quantity>count?basket.scrollHeight:lines;
  if(focus?.matches('[data-shop-add],[data-qty]')){
   const selector=focus.hasAttribute('data-shop-add')?'[data-shop-add]':'[data-qty]';
   const next=[...root.querySelectorAll(selector)].find(el=>el.dataset.shopAdd===focus.dataset.shopAdd&&el.dataset.id===focus.dataset.id&&el.dataset.qty===focus.dataset.qty);
   if(next&&!next.disabled)next.focus({preventScroll:true});
  }
 };
}
