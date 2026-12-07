import {UNIT_OPTIONS,INTEGER_UNITS} from './supabase-shop-core.js';

// Client-side estimates only. Submission contains choices and the expected total;
// the server owns catalogue prices, stock, tax, scope and the final calculation.
export const RESTAURANT_CART_LIMITS=Object.freeze({lines:20,quantityPerLine:20,quantityTotal:50,extras:15,extraQuantity:5,noteLength:300});
export const RESTAURANT_GUEST_NOTICE_VERSION='restaurant-guest-v1';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maximumCents=BigInt(Number.MAX_SAFE_INTEGER);
const fail=code=>{throw Error(code);};
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const revision=value=>Number.isSafeInteger(value)&&value>0&&value<=2147483647;
const length=value=>Array.from(value).length;

function boundedText(value,max,code,{empty=true,multiline=false}={}){
 if(typeof value!=='string'||value.length>max*4)fail(code);
 const normalized=value.normalize('NFC').replace(/\r\n?/g,'\n').trim();
 if(length(normalized)>max||(!empty&&!normalized)||
  (multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(normalized))fail(code);
 return normalized;
}
function cents(value){
 if(!Number.isSafeInteger(value)||value<0)fail('restaurant_cart_menu_invalid');
 return value;
}
function numberCents(value){
 if(value<0n||value>maximumCents)fail('restaurant_cart_total_invalid');
 return Number(value);
}
const roundedLine=(unitCents,milli)=>(unitCents*BigInt(milli)+500n)/1000n;

function readMenu(menu){
 if(!isRecord(menu)||!revision(menu.revision)||!Array.isArray(menu.items)||menu.items.length>200)fail('restaurant_cart_menu_invalid');
 const products=new Map();
 for(const item of menu.items){
  if(!isRecord(item)||typeof item.product_id!=='string'||!uuid.test(item.product_id)||
   !UNIT_OPTIONS.includes(item.unit)||typeof item.allow_fractional!=='boolean'||typeof item.available!=='boolean'||
   !Number.isInteger(item.minutes)||item.minutes<1||item.minutes>360||
   !Array.isArray(item.extras)||item.extras.length>RESTAURANT_CART_LIMITS.extras)fail('restaurant_cart_menu_invalid');
  const id=item.product_id.toLowerCase();if(products.has(id))fail('restaurant_cart_menu_invalid');
  const extras=new Map();
  for(let position=0;position<item.extras.length;position++){
   const extra=item.extras[position],index=extra?.index===undefined?position:extra.index;
   if(!isRecord(extra)||!Number.isInteger(index)||index<0||index>=RESTAURANT_CART_LIMITS.extras||extras.has(index)||
    (extra.available!==undefined&&typeof extra.available!=='boolean'))fail('restaurant_cart_menu_invalid');
   extras.set(index,{index,name:boundedText(extra.name,80,'restaurant_cart_menu_invalid',{empty:false}),
    price_cents:cents(extra.price_cents),available:extra.available!==false});
  }
  products.set(id,{product_id:id,name:boundedText(item.name,200,'restaurant_cart_menu_invalid',{empty:false}),unit:item.unit,
   allow_fractional:!INTEGER_UNITS.includes(item.unit)&&item.allow_fractional,available:item.available,
   price_cents:cents(item.price_cents),minutes:item.minutes,extras});
 }
 return {revision:menu.revision,products};
}

function readQuantity(value,product){
 if(!['string','number'].includes(typeof value))fail('restaurant_cart_quantity_invalid');
 const raw=String(value).trim().replace(',','.');
 if(!/^\d{1,6}(?:\.\d{1,3})?$/.test(raw))fail('restaurant_cart_quantity_invalid');
 const [whole,fraction='']=raw.split('.');
 const milli=Number(BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0')));
 if(milli<=0||milli>RESTAURANT_CART_LIMITS.quantityPerLine*1000||
  (!product.allow_fractional&&milli%1000!==0))fail('restaurant_cart_quantity_invalid');
 const remainder=String(milli%1000).padStart(3,'0').replace(/0+$/,'');
 return {quantity:String(Math.floor(milli/1000))+(remainder?'.'+remainder:''),milli};
}

function readExtras(value,product){
 if(!Array.isArray(value)||value.length>RESTAURANT_CART_LIMITS.extras)fail('restaurant_cart_extras_invalid');
 const seen=new Set();
 return value.map(choice=>{
  if(!isRecord(choice)||!Number.isInteger(choice.index)||!Number.isInteger(choice.quantity)||
   choice.index<0||choice.index>=RESTAURANT_CART_LIMITS.extras||choice.quantity<1||
   choice.quantity>RESTAURANT_CART_LIMITS.extraQuantity||seen.has(choice.index))fail('restaurant_cart_extras_invalid');
  seen.add(choice.index);
  const extra=product.extras.get(choice.index);
  if(!extra||!extra.available)fail('restaurant_cart_extra_unavailable');
  return {index:choice.index,quantity:choice.quantity,name:extra.name,price_cents:extra.price_cents};
 }).sort((a,b)=>a.index-b.index);
}

// Kept only in the in-memory cart. Comparing selected conditions also detects
// a changed price/unit when a catalogue refresh retains the publication number.
function quote(product,extras){
 return JSON.stringify([product.product_id,product.name,product.unit,product.allow_fractional,product.price_cents,product.minutes,
  extras.map(extra=>[extra.index,extra.quantity,extra.name,extra.price_cents])]);
}

function readLine(catalog,row,{fresh=false}={}){
 if(!isRecord(row)||typeof row.product_id!=='string'||!uuid.test(row.product_id))fail('restaurant_cart_item_invalid');
 const product=catalog.products.get(row.product_id.toLowerCase());
 if(!product||!product.available)fail('restaurant_cart_product_unavailable');
 const {quantity,milli}=readQuantity(row.quantity===undefined&&fresh?'1':row.quantity,product);
 const extras=readExtras(row.extras===undefined&&fresh?[]:row.extras,product);
 const note=boundedText(row.note===undefined?'':row.note,RESTAURANT_CART_LIMITS.noteLength,'restaurant_cart_note_invalid',{multiline:true});
 const fingerprint=quote(product,extras);
 if(!fresh){
  if(typeof row.quote!=='string'||row.quote.length>5000)fail('restaurant_cart_quote_invalid');
  if(row.quote!==fingerprint)fail('restaurant_cart_menu_changed');
 }
 const extraUnit=extras.reduce((sum,extra)=>sum+BigInt(extra.price_cents)*BigInt(extra.quantity),0n);
 const unit=BigInt(product.price_cents)+extraUnit;
 const subtotal=roundedLine(unit,milli),baseSubtotal=roundedLine(BigInt(product.price_cents),milli);
 return {
  item:{product_id:product.product_id,quantity,extras:extras.map(({index,quantity})=>({index,quantity})),note,quote:fingerprint},
  line:{product_id:product.product_id,name:product.name,unit:product.unit,allow_fractional:product.allow_fractional,
   quantity,quantity_milli:milli,extras:extras.map(extra=>({...extra})),note,
   base_unit_price_cents:product.price_cents,extras_unit_cents:numberCents(extraUnit),unit_price_cents:numberCents(unit),
   subtotal_cents:numberCents(subtotal),base_subtotal_cents:numberCents(baseSubtotal),
   extras_subtotal_cents:numberCents(subtotal-baseSubtotal),base_minutes:product.minutes}
 };
}

function cartShape(cart){
 if(!isRecord(cart)||!revision(cart.menu_revision)||!Array.isArray(cart.items)||cart.items.length>RESTAURANT_CART_LIMITS.lines)fail('restaurant_cart_invalid');
}
const state=summary=>({menu_revision:summary.menu_revision,items:summary.items});

export function createRestaurantCart(menu){
 return {menu_revision:readMenu(menu).revision,items:[]};
}

export function normalizeRestaurantCart(menu,cart){
 const catalog=readMenu(menu);cartShape(cart);
 if(cart.menu_revision!==catalog.revision)fail('restaurant_cart_menu_changed');
 const rows=cart.items.map(row=>readLine(catalog,row)),lines=rows.map(row=>row.line);
 const quantityMilli=lines.reduce((sum,line)=>sum+line.quantity_milli,0);
 if(quantityMilli>RESTAURANT_CART_LIMITS.quantityTotal*1000)fail('restaurant_cart_quantity_limit');
 const total=lines.reduce((sum,line)=>sum+BigInt(line.subtotal_cents),0n);
 const base=lines.reduce((sum,line)=>sum+BigInt(line.base_subtotal_cents),0n);
 return {menu_revision:catalog.revision,items:rows.map(row=>row.item),lines,
  line_count:lines.length,quantity_milli:quantityMilli,subtotal_cents:numberCents(total),total_cents:numberCents(total),
  base_subtotal_cents:numberCents(base),extras_subtotal_cents:numberCents(total-base),
  // Describes published base times only: no queue, capacity or delivery promise.
  base_estimate_minutes:lines.reduce((maximum,line)=>Math.max(maximum,line.base_minutes),0)};
}

export function addRestaurantCartItem(menu,cart,item){
 const current=normalizeRestaurantCart(menu,cart);
 if(current.items.length>=RESTAURANT_CART_LIMITS.lines)fail('restaurant_cart_line_limit');
 const added=readLine(readMenu(menu),item,{fresh:true}).item;
 return state(normalizeRestaurantCart(menu,{menu_revision:current.menu_revision,items:[...current.items,added]}));
}

export function updateRestaurantCartItem(menu,cart,index,patch){
 const current=normalizeRestaurantCart(menu,cart);
 if(!Number.isInteger(index)||index<0||index>=current.items.length||!isRecord(patch))fail('restaurant_cart_item_invalid');
 // A row's product cannot be silently replaced; remove it and add a new choice.
 if(patch.product_id!==undefined&&patch.product_id!==current.items[index].product_id)fail('restaurant_cart_item_invalid');
 const item=current.items[index];
 const changed=readLine(readMenu(menu),{product_id:item.product_id,
  quantity:patch.quantity===undefined?item.quantity:patch.quantity,
  extras:patch.extras===undefined?item.extras:patch.extras,
  note:patch.note===undefined?item.note:patch.note},{fresh:true}).item;
 return state(normalizeRestaurantCart(menu,{menu_revision:current.menu_revision,items:current.items.map((row,i)=>i===index?changed:row)}));
}

export function removeRestaurantCartItem(cart,index){
 cartShape(cart);
 if(!Number.isInteger(index)||index<0||index>=cart.items.length)fail('restaurant_cart_item_invalid');
 // Removal remains possible after availability or publication changes.
 const items=cart.items.filter((_,i)=>i!==index).map(row=>{
  if(!isRecord(row)||!Array.isArray(row.extras))fail('restaurant_cart_invalid');
  return {product_id:row.product_id,quantity:row.quantity,extras:row.extras.map(extra=>({index:extra.index,quantity:extra.quantity})),note:row.note,quote:row.quote};
 });
 return {menu_revision:cart.menu_revision,items};
}

export function restaurantCartPayload(menu,cart){
 const current=normalizeRestaurantCart(menu,cart);
 if(!current.items.length)fail('restaurant_cart_empty');
 if(current.total_cents<1||current.total_cents>999999999||current.lines.some(line=>line.subtotal_cents<1))fail('restaurant_cart_total_invalid');
 return {menu_revision:current.menu_revision,expected_total_cents:current.total_cents,
  items:current.items.map(({product_id,quantity,extras,note})=>({product_id,quantity,extras:extras.map(extra=>({...extra})),note}))};
}

export function normalizeRestaurantGuestIdentity({name,whatsapp,privacyAccepted}={}){
 const normalizedName=boundedText(name,80,'restaurant_guest_name_invalid',{empty:false});
 if(length(normalizedName)<2)fail('restaurant_guest_name_invalid');
 if(typeof whatsapp!=='string'||whatsapp.length>80||!/^[+\d\s().-]+$/.test(whatsapp))fail('restaurant_guest_phone_invalid');
 let phone=whatsapp.replace(/[\s().-]/g,'');
 if(phone.startsWith('00'))phone='+'+phone.slice(2);
 if(!/^\+[1-9]\d{7,14}$/.test(phone))fail('restaurant_guest_phone_invalid');
 if(privacyAccepted!==true)fail('restaurant_guest_privacy_required');
 return {name:normalizedName,phone_normalized:phone,notice_version:RESTAURANT_GUEST_NOTICE_VERSION,
  privacy_accepted:true,identity_verified:false};
}
