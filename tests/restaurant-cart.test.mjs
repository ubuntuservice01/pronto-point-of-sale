import test from 'node:test';
import assert from 'node:assert/strict';
import {UNIT_OPTIONS,INTEGER_UNITS} from '../src/supabase-shop-core.js';
import {createRestaurantCart,normalizeRestaurantCart,addRestaurantCartItem,updateRestaurantCartItem,
 removeRestaurantCartItem,restaurantCartPayload,normalizeRestaurantGuestIdentity,RESTAURANT_CART_LIMITS} from '../src/restaurant-cart.js';

const ID=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
const menu={revision:7,items:[
 {product_id:ID[0],name:'Frango grelhado',unit:'un',allow_fractional:false,available:true,price_cents:15000,minutes:12,
  extras:[{index:0,name:'Queijo',price_cents:2500},{index:1,name:'Molho',price_cents:500},{index:2,name:'Salsa',price_cents:0}]},
 {product_id:ID[1],name:'Peixe por peso',unit:'kg',allow_fractional:true,available:true,price_cents:1001,minutes:20,
  extras:[{index:0,name:'Molho',price_cents:99}]},
 {product_id:ID[2],name:'Sumo',unit:'l',allow_fractional:false,available:true,price_cents:100,minutes:3,extras:[]}
]};
const clone=value=>structuredClone(value);
const one=(catalog=menu,item={product_id:ID[0],quantity:'1'})=>addRestaurantCartItem(catalog,createRestaurantCart(catalog),item);
function frozen(value){if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;}

test('Cart totals include extra counts per unit and preserve previous immutable choices',()=>{
 const catalogue=frozen(clone(menu)),empty=frozen(createRestaurantCart(catalogue));
 const choice={product_id:ID[0],quantity:'2',extras:[{index:1,quantity:2},{index:0,quantity:1}],note:' Sem piri-piri '};
 const first=frozen(addRestaurantCartItem(catalogue,empty,choice));
 const cart=addRestaurantCartItem(catalogue,first,{product_id:ID[1],quantity:'0,125',extras:[{index:0,quantity:1}]});
 const result=normalizeRestaurantCart(catalogue,cart);
 assert.equal(empty.items.length,0);assert.equal(first.items.length,1);
 assert.deepEqual(choice.extras,[{index:1,quantity:2},{index:0,quantity:1}]);
 assert.deepEqual(result.items[0].extras,[{index:0,quantity:1},{index:1,quantity:2}]);
 assert.equal(result.lines[0].unit_price_cents,18500);assert.equal(result.lines[0].subtotal_cents,37000);
 assert.equal(result.lines[0].note,'Sem piri-piri');
 assert.equal(result.lines[1].quantity,'0.125');assert.equal(result.lines[1].quantity_milli,125);
 assert.equal(result.lines[1].subtotal_cents,138);
 assert.equal(result.base_subtotal_cents,30125);assert.equal(result.extras_subtotal_cents,7013);
 assert.equal(result.total_cents,37138);assert.equal(result.subtotal_cents,37138);assert.equal(result.quantity_milli,2125);
 const changed=updateRestaurantCartItem(catalogue,cart,0,{quantity:'3',extras:[{index:2,quantity:1}],note:'Sem sal'});
 assert.equal(normalizeRestaurantCart(catalogue,changed).lines[0].subtotal_cents,45000);
 assert.equal(cart.items[0].quantity,'2');assert.equal(cart.items[0].note,'Sem piri-piri');
 const removed=removeRestaurantCartItem(changed,0);
 assert.equal(removed.items.length,1);assert.equal(removed.items[0].product_id,ID[1]);assert.equal(changed.items.length,2);
});

test('Fractional money rounds half up once per line using exact decimal quantities',()=>{
 for(const [price,quantity,expected] of [[100,'1.255',126],[1005,'0.1',101],[1001,'0.5',501],[299,'0.005',1],[300,'0.005',2]]){
  const catalogue=clone(menu);catalogue.items[1].price_cents=price;
  assert.equal(normalizeRestaurantCart(catalogue,one(catalogue,{product_id:ID[1],quantity})).total_cents,expected,price+' × '+quantity);
 }
 const catalogue=clone(menu);catalogue.items[1].price_cents=1;catalogue.items[1].extras[0].price_cents=1;
 const result=normalizeRestaurantCart(catalogue,one(catalogue,{product_id:ID[1],quantity:'0.5',extras:[{index:0,quantity:1}]}));
 assert.equal(result.total_cents,1,'Round the combined unit price, matching PostgreSQL numeric');
 assert.equal(result.base_subtotal_cents+result.extras_subtotal_cents,result.total_cents);
});

test('Quantity validation follows real catalogue units and the fractional-sale flag',()=>{
 for(const unit of UNIT_OPTIONS){
  const catalogue=clone(menu);catalogue.items[1].unit=unit;catalogue.items[1].allow_fractional=true;
  const fraction=()=>one(catalogue,{product_id:ID[1],quantity:'0.125'});
  if(INTEGER_UNITS.includes(unit))assert.throws(fraction,/restaurant_cart_quantity_invalid/,unit);
  else assert.equal(fraction().items[0].quantity,'0.125',unit);
 }
 assert.throws(()=>one(menu,{product_id:ID[2],quantity:'0.5'}),/restaurant_cart_quantity_invalid/);
 assert.equal(one(menu,{product_id:ID[1],quantity:'01,250'}).items[0].quantity,'1.25');
 assert.equal(one(menu,{product_id:ID[0],quantity:'20.000'}).items[0].quantity,'20');
 for(const quantity of ['0','0.000','-1','20.001','1.2345','1e1','Infinity','NaN','.5','1,2,3',true,null,0.1+0.2])
  assert.throws(()=>one(menu,{product_id:ID[1],quantity}),/restaurant_cart_quantity_invalid/,String(quantity));
});

test('Cart enforces twenty lines, twenty per line and fifty total units without silent merging',()=>{
 assert.deepEqual(RESTAURANT_CART_LIMITS,{lines:20,quantityPerLine:20,quantityTotal:50,extras:15,extraQuantity:5,noteLength:300});
 let lines=createRestaurantCart(menu);
 for(let i=0;i<20;i++)lines=addRestaurantCartItem(menu,lines,{product_id:ID[0],quantity:'1',note:'Escolha '+i});
 assert.equal(lines.items.length,20);
 assert.throws(()=>addRestaurantCartItem(menu,lines,{product_id:ID[0],quantity:'1'}),/restaurant_cart_line_limit/);
 let quantity=one(menu,{product_id:ID[0],quantity:'20'});
 quantity=addRestaurantCartItem(menu,quantity,{product_id:ID[0],quantity:'20'});
 quantity=addRestaurantCartItem(menu,quantity,{product_id:ID[1],quantity:'10'});
 assert.equal(normalizeRestaurantCart(menu,quantity).quantity_milli,50000);
 assert.throws(()=>addRestaurantCartItem(menu,quantity,{product_id:ID[1],quantity:'0.001'}),/restaurant_cart_quantity_limit/);
 assert.throws(()=>updateRestaurantCartItem(menu,quantity,2,{quantity:'10.001'}),/restaurant_cart_quantity_limit/);
 assert.equal(quantity.items[2].quantity,'10');
});

test('Extras use published indices, positive bounded counts and reject duplicates or unavailable options',()=>{
 for(const extras of [[{index:0,quantity:1},{index:0,quantity:2}],[{index:-1,quantity:1}],[{index:15,quantity:1}],
  [{index:0,quantity:0}],[{index:0,quantity:6}],[{index:0,quantity:1.5}],[{index:0,quantity:'2'}],[0],null])
  assert.throws(()=>one(menu,{product_id:ID[0],extras}),/restaurant_cart_extras_invalid/);
 assert.throws(()=>one(menu,{product_id:ID[0],extras:[{index:9,quantity:1}]}),/restaurant_cart_extra_unavailable/);
 const unavailable=clone(menu);unavailable.items[0].extras[0].available=false;
 assert.throws(()=>one(unavailable,{product_id:ID[0],extras:[{index:0,quantity:1}]}),/restaurant_cart_extra_unavailable/);
 const indexed=clone(menu);indexed.items[0].extras=[{index:7,name:'Extra publicado',price_cents:100}];
 assert.deepEqual(one(indexed,{product_id:ID[0],extras:[{index:7,quantity:5}]}).items[0].extras,[{index:7,quantity:5}]);
 assert.throws(()=>one(indexed,{product_id:ID[0],extras:[{index:0,quantity:1}]}),/restaurant_cart_extra_unavailable/);
});

test('Publication changes and same-revision price, unit or selected-extra changes require reconfirmation',()=>{
 const cart=one(menu,{product_id:ID[0],quantity:'2',extras:[{index:0,quantity:1}]});
 const changedRevision=clone(menu);changedRevision.revision++;
 assert.throws(()=>normalizeRestaurantCart(changedRevision,cart),/restaurant_cart_menu_changed/);
 for(const mutate of [m=>m.items[0].price_cents++,m=>m.items[0].extras[0].price_cents++,
  m=>{m.items[0].unit='kg';m.items[0].allow_fractional=true;},m=>m.items[0].name='Outro prato']){
  const changed=clone(menu);mutate(changed);
  assert.throws(()=>restaurantCartPayload(changed,cart),/restaurant_cart_menu_changed/);
 }
 const unrelated=clone(menu);unrelated.items[1].price_cents++;unrelated.items[0].extras[1].price_cents++;
 assert.equal(normalizeRestaurantCart(unrelated,cart).total_cents,35000,'Unselected choices do not silently alter or unnecessarily invalidate this quote');
 assert.throws(()=>normalizeRestaurantCart(menu,{menu_revision:menu.revision,items:[{product_id:ID[0],quantity:'1',extras:[],note:''}]}),/restaurant_cart_quote_invalid/);
});

test('Unavailable or removed products cannot be submitted, but their cart rows can be removed',()=>{
 const cart=one(menu),unavailable=clone(menu);unavailable.items[0].available=false;
 assert.throws(()=>restaurantCartPayload(unavailable,cart),/restaurant_cart_product_unavailable/);
 const removed=clone(menu);removed.items=removed.items.slice(1);
 assert.throws(()=>normalizeRestaurantCart(removed,cart),/restaurant_cart_product_unavailable/);
 assert.equal(removeRestaurantCartItem(cart,0).items.length,0);
 assert.throws(()=>updateRestaurantCartItem(menu,cart,0,{product_id:ID[1]}),/restaurant_cart_item_invalid/);
});

test('Submission is deterministic and includes only choices, version and an expected total',()=>{
 const cart=one(menu,{product_id:ID[0],quantity:'2',extras:[{index:1,quantity:1},{index:0,quantity:1}],note:'<b>Sem sal</b>',
  price_cents:1,name:'Preço inventado',stock:999999,tax:0,discount_cents:10000,business_id:ID[2]});
 const result=restaurantCartPayload(menu,cart);
 assert.deepEqual(result,{menu_revision:7,expected_total_cents:36000,
  items:[{product_id:ID[0],quantity:'2',extras:[{index:0,quantity:1},{index:1,quantity:1}],note:'<b>Sem sal</b>'}]});
 assert.deepEqual(restaurantCartPayload(menu,cart),result);
 assert.equal(Object.hasOwn(result.items[0],'quote'),false);
 assert.equal(Object.hasOwn(result.items[0],'price_cents'),false);
 assert.equal(Object.hasOwn(result.items[0],'business_id'),false);
 assert.throws(()=>restaurantCartPayload(menu,createRestaurantCart(menu)),/restaurant_cart_empty/);
});

test('Notes have a three-hundred-character bound, preserve plain text and reject control characters',()=>{
 assert.equal(one(menu,{product_id:ID[0],note:'  Sem sal\r\nMolho à parte  '}).items[0].note,'Sem sal\nMolho à parte');
 assert.equal(one(menu,{product_id:ID[0],note:'á'.repeat(300)}).items[0].note.length,300);
 for(const note of ['a'.repeat(301),'Sem\u0000sal',{toString:()=>''}])
  assert.throws(()=>one(menu,{product_id:ID[0],note}),/restaurant_cart_note_invalid/);
});

test('Integer-cent arithmetic rejects malformed money and unsafe totals instead of rounding silently',()=>{
 for(const price of [-1,1.25,Infinity,'15000',Number.MAX_SAFE_INTEGER+1]){
  const catalogue=clone(menu);catalogue.items[0].price_cents=price;
  assert.throws(()=>createRestaurantCart(catalogue),/restaurant_cart_menu_invalid/);
 }
 const large=clone(menu);large.items[0].price_cents=Number.MAX_SAFE_INTEGER;
 assert.equal(normalizeRestaurantCart(large,one(large)).total_cents,Number.MAX_SAFE_INTEGER);
 assert.throws(()=>one(large,{product_id:ID[0],quantity:'2'}),/restaurant_cart_total_invalid/);
 assert.throws(()=>one(large,{product_id:ID[0],quantity:'1',extras:[{index:0,quantity:1}]}),/restaurant_cart_total_invalid/);
});

test('Submission accepts only the server total range, including fractional values rounded to zero',()=>{
 const boundary=clone(menu);boundary.items[0].price_cents=999999999;
 assert.equal(restaurantCartPayload(boundary,one(boundary)).expected_total_cents,999999999);
 boundary.items[0].price_cents=1000000000;
 assert.throws(()=>restaurantCartPayload(boundary,one(boundary)),/restaurant_cart_total_invalid/);
 const small=clone(menu);small.items[1].price_cents=1;
 const zero=one(small,{product_id:ID[1],quantity:'0.001'});
 assert.equal(normalizeRestaurantCart(small,zero).total_cents,0);
 assert.throws(()=>restaurantCartPayload(small,zero),/restaurant_cart_total_invalid/);
 const mixed=addRestaurantCartItem(small,zero,{product_id:ID[0]});
 assert.equal(normalizeRestaurantCart(small,mixed).total_cents,15000);
 assert.throws(()=>restaurantCartPayload(small,mixed),/restaurant_cart_total_invalid/);
 const minimum=one(small,{product_id:ID[1],quantity:'0.5'});
 assert.equal(restaurantCartPayload(small,minimum).expected_total_cents,1);
 assert.equal(normalizeRestaurantCart(small,createRestaurantCart(small)).total_cents,0);
});

test('Invalid or ambiguous catalogue metadata fails closed',()=>{
 for(const mutate of [m=>m.revision=0,m=>m.items.push(clone(m.items[0])),m=>m.items[0].product_id='x',
  m=>m.items[0].unit='unknown',m=>m.items[0].allow_fractional='true',m=>m.items[0].available='true',
  m=>m.items[0].minutes=0,m=>m.items[0].extras.push({index:0,name:'Ambíguo',price_cents:1})]){
  const catalogue=clone(menu);mutate(catalogue);
  assert.throws(()=>createRestaurantCart(catalogue),/restaurant_cart_menu_invalid/);
 }
 assert.throws(()=>createRestaurantCart(null),/restaurant_cart_menu_invalid/);
 assert.throws(()=>removeRestaurantCartItem(createRestaurantCart(menu),0),/restaurant_cart_item_invalid/);
});

test('Base preparation information is the maximum published time, with no invented queue or delivery ETA',()=>{
 let cart=one(menu,{product_id:ID[0],quantity:'5'});
 cart=addRestaurantCartItem(menu,cart,{product_id:ID[1],quantity:'2'});
 const result=normalizeRestaurantCart(menu,cart);
 assert.equal(result.base_estimate_minutes,20);
 assert.deepEqual(result.lines.map(line=>line.base_minutes),[12,20]);
 assert.equal(Object.hasOwn(result,'ready_at'),false);assert.equal(Object.hasOwn(result,'discount_cents'),false);
 const empty=normalizeRestaurantCart(menu,createRestaurantCart(menu));
 assert.equal(empty.total_cents,0);assert.equal(empty.base_estimate_minutes,0);assert.equal(empty.line_count,0);
});

test('Guest identification normalizes international contacts and always remains declared, unverified data',()=>{
 const expected={name:'Ana Maçuácua',phone_normalized:'+258841234567',notice_version:'restaurant-guest-v1',privacy_accepted:true,identity_verified:false};
 assert.deepEqual(normalizeRestaurantGuestIdentity({name:' Ana Maçuácua '.normalize('NFD'),whatsapp:'+258 (84) 123-4567',privacyAccepted:true,identity_verified:true,marketing_consent:true}),expected);
 assert.deepEqual(normalizeRestaurantGuestIdentity({name:'Ana Maçuácua',whatsapp:'00 258 84 123 4567',privacyAccepted:true}),expected);
 assert.equal(normalizeRestaurantGuestIdentity({name:'Li',whatsapp:'+351 912 345 678',privacyAccepted:true}).phone_normalized,'+351912345678');
 assert.equal(Object.hasOwn(expected,'marketing_consent'),false);
});

test('Identification rejects missing consent, invalid names, ambiguous local numbers and malformed international phones',()=>{
 const base={name:'Ana',whatsapp:'+258841234567',privacyAccepted:true};
 for(const name of ['', 'A','a'.repeat(81),'Ana\u0000Silva','Ana\nSilva',null])
  assert.throws(()=>normalizeRestaurantGuestIdentity({...base,name}),/restaurant_guest_name_invalid/);
 for(const whatsapp of ['841234567','+012345678','+1234567','+1234567890123456','++258841234567','+25884ABCD567','+258841234567 ext 1','+258/841234567',null])
  assert.throws(()=>normalizeRestaurantGuestIdentity({...base,whatsapp}),/restaurant_guest_phone_invalid/);
 for(const privacyAccepted of [false,undefined,'true','on',1])
  assert.throws(()=>normalizeRestaurantGuestIdentity({...base,privacyAccepted}),/restaurant_guest_privacy_required/);
});
