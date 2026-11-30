import {cartTotal,esc,MONEY,toCents} from '../supabase-shop-core.js';

export function customerDisplay(win=globalThis.window){
 const bridge=win?.prontoCustomerDisplay;
 return ['settings','save','publish','clear'].every(key=>typeof bridge?.[key]==='function')?bridge:null;
}

export function clearCustomerDisplay(win){
 void customerDisplay(win)?.clear().catch(()=>{});
}

export function customerBasket({name,logo,cart,products,discount,cash}){
 const brand={name,logo};
 if(!cart.length)return {phase:'idle',...brand};
 const catalog=new Map(products.map(product=>[product.id,product]));
 try{
  const discountCents=toCents(discount);
  const {total}=cartTotal(cart,products,discountCents);
  const items=cart.map(({productId,quantity})=>{
   const {name,priceCents:unit}=catalog.get(productId);
   return {name,quantity:Number(quantity),unit,total:Math.round(unit*quantity)};
  });
  return {phase:'cart',...brand,items,total,discount:discountCents,
   received:cash?.received??null,change:cash?.change??null};
 }catch{return {phase:'idle',...brand};}
}

export function renderCustomerDisplaySettings({businessName,logoUrl}){
 return '<section class="shop-box"><h3>Ecrã do cliente</h3>'+
  '<p class="shop-help">Mostre os artigos, o total e o troco no segundo monitor deste computador. No Windows, use o modo Expandir.</p>'+
  (customerDisplay()?'<div class="shop-form" data-customer-display-settings><p role="status">A consultar os monitores…</p></div>':
   '<p class="shop-help">Para seleccionar um monitor, abra a versão actualizada da aplicação Pronto POS para Windows no computador do caixa.</p>')+
  '<p class="shop-help">Esta função usa um segundo monitor reconhecido pelo Windows. Um visor numérico que só mostra 0.00 pode precisar de integração própria.</p>'+
  '<h4>Pré-visualização · Exemplo de venda</h4><div class="shop-customer-preview">'+
  '<header>'+(logoUrl?'<img src="'+esc(logoUrl)+'" alt="">':'')+'<strong>'+esc(businessName||'Pronto POS')+'</strong></header>'+
  '<h4>A sua compra</h4><div><span>2 × Produto de exemplo</span><strong>'+MONEY(30000)+'</strong></div>'+
  '<div class="shop-customer-preview-total"><span>Total</span><strong>'+MONEY(30000)+'</strong></div>'+
  '<div><span>Valor recebido</span><strong>'+MONEY(50000)+'</strong></div>'+
  '<div><span>Troco</span><strong>'+MONEY(20000)+'</strong></div></div></section>';
}

export async function mountCustomerDisplaySettings(host,bridge=customerDisplay()){
 if(!host||!bridge)return;
 const initial=host.querySelector('[role="status"]');
 try{
  const result=await bridge.settings();
  if(!host.isConnected)return;
  if(!result.ok)throw Error();
  const {target,displays}=result;
  const missing=target!==null&&!displays.some(display=>display.id===target);
  host.innerHTML='<label>Monitor do cliente<select data-customer-monitor><option value="">Desactivado</option>'+
   displays.map(({id,label,width,height},index)=>'<option value="'+id+'"'+(id===target?' selected':'')+'>'+
    esc((label||'Monitor secundário '+(index+1))+' · '+width+' × '+height)+'</option>').join('')+
   '</select></label><button type="button" data-customer-monitor-save>Guardar neste computador</button>'+
   '<p class="shop-help" role="status"></p>';
  const status=host.querySelector('[role="status"]');
  if(missing)status.textContent='O monitor guardado está indisponível. Ligue-o novamente ou escolha outro.';
  else if(!displays.length)status.textContent='Confirme em Definições do Windows → Sistema → Ecrã que há dois monitores no modo Expandir. Depois volte a abrir estas definições.';
  const button=host.querySelector('button');
  button.onclick=async()=>{
   const selected=host.querySelector('select').value;
   button.disabled=true;
   try{
    const saved=await bridge.save(selected===''?null:Number(selected));
    if(!saved.ok){
     status.textContent=saved.code==='display_missing'?'O monitor ficou indisponível. Volte a abrir as definições.':'Não foi possível guardar. Tente novamente.';
     return;
    }
    status.textContent=selected?'Ecrã do cliente activado.':'Ecrã do cliente desactivado.';
   }catch{status.textContent='Não foi possível guardar. Tente novamente.';}
   finally{button.disabled=false;}
  };
 }catch{if(initial)initial.textContent='Não foi possível consultar os monitores. Volte a abrir as definições.';}
}
