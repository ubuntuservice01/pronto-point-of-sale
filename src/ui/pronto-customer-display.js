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

async function advertisingPhoto(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)
  throw Error('Escolha fotografias JPG, PNG ou WebP com até 20 MB cada.');
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');
  context.fillStyle='#ffffff';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',0.78);
 }finally{bitmap.close();}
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
   '</select></label>'+
   (result.advertising?'<h4>Publicidade entre vendas</h4><label>Substituir fotografias (até 6)<input type="file" multiple accept="image/jpeg,image/png,image/webp" data-photos></label>'+
    '<small data-photo-count></small><label><input type="checkbox" data-remove> Remover as fotografias guardadas</label>'+
    '<label>Informação a apresentar<textarea maxlength="200" data-message></textarea></label>':'')+
   '<button type="button" data-customer-monitor-save>Guardar neste computador</button>'+
   '<p class="shop-help" role="status"></p>';
  const status=host.querySelector('[role="status"]');
  const photos=host.querySelector('[data-photos]');
  const count=host.querySelector('[data-photo-count]');
  const remove=host.querySelector('[data-remove]');
  const message=host.querySelector('[data-message]');
  if(photos){
   count.textContent=result.advertising.count+' fotografia(s) guardada(s).';
   message.value=result.advertising.message;
   remove.onchange=()=>{if(remove.checked)photos.value='';photos.disabled=remove.checked;};
  }
  if(missing)status.textContent='O monitor guardado está indisponível. Ligue-o novamente ou escolha outro.';
  else if(!displays.length)status.textContent='Confirme em Definições do Windows → Sistema → Ecrã que há dois monitores no modo Expandir. Depois volte a abrir estas definições.';
  const button=host.querySelector('button');
  button.onclick=async()=>{
   const selected=host.querySelector('select').value;
   button.disabled=true;
   try{
    const target=selected===''?null:Number(selected);
    const options={target,message:message?.value||''};
    if(photos?.files.length>6){status.textContent='Seleccione até 6 fotografias de cada vez.';return;}
    if(remove?.checked)options.photos=[];
    else if(photos?.files.length){
     status.textContent='A preparar as fotografias…';
     options.photos=[];
     for(const file of Array.from(photos.files)){
      try{options.photos.push(await advertisingPhoto(file));}
      catch{status.textContent='Não foi possível ler a fotografia. Escolha um JPG, PNG ou WebP até 20 MB.';return;}
     }
    }
    const saved=await bridge.save(photos?options:target);
    if(!saved.ok){
     status.textContent=saved.code==='display_missing'?'O monitor ficou indisponível. Volte a abrir as definições.':'Não foi possível guardar. Tente novamente.';
     return;
    }
    if(options.photos){
     count.textContent=options.photos.length+' fotografia(s) guardada(s).';
     remove.checked=false;photos.disabled=false;photos.value='';
    }
    status.textContent=selected?'Ecrã do cliente activado.':'Ecrã do cliente desactivado.';
   }catch{status.textContent='Não foi possível guardar. Tente novamente.';}
   finally{button.disabled=false;}
  };
 }catch{if(initial)initial.textContent='Não foi possível consultar os monitores. Volte a abrir as definições.';}
}
