// Small payment contracts: a response must identify the selected tab and
// operation before the interface can announce a confirmed payment.
export const RESTAURANT_PAYMENT_METHODS=Object.freeze(['cash','mpesa','emola','transfer']);
export const RESTAURANT_PAYMENT_BLOCKERS=Object.freeze([
 'restaurant_empty','restaurant_kitchen_pending','restaurant_counter_pending','restaurant_guest_orders_pending'
]);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const sameId=(value,expected)=>expected==null||uuid(expected)&&value.toLowerCase()===expected.toLowerCase();
const money=value=>Number.isSafeInteger(value)&&value>=0;
const stamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const fingerprint=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const fail=()=>{throw Error('restaurant_checkout_response');};
const invalid=()=>{throw Error('restaurant_checkout_invalid');};

export function restaurantCheckoutPaymentData(value){
 if(!object(value)||!uuid(value.operation_id)||!RESTAURANT_PAYMENT_METHODS.includes(value.method)||
  typeof value.confirmed!=='boolean'||(value.method!=='cash'&&!value.confirmed)||
  !(value.session_id==null||uuid(value.session_id))||!money(value.cash_received_cents)||
  !money(value.expected_total_cents)||value.expected_total_cents<1||!fingerprint(value.quote_fingerprint)||
  typeof value.reference!=='string'||Array.from(value.reference.trim()).length>128||
  (value.method==='cash'?value.cash_received_cents<value.expected_total_cents:value.cash_received_cents!==0))invalid();
 return {operation_id:value.operation_id.toLowerCase(),method:value.method,confirmed:value.confirmed,
  session_id:value.session_id?.toLowerCase()??null,cash_received_cents:value.cash_received_cents,
  expected_total_cents:value.expected_total_cents,reference:value.reference.trim(),quote_fingerprint:value.quote_fingerprint};
}

export function normalizeRestaurantCheckoutQuote(value,{tabId=null}={}){
 if(!object(value)||!uuid(value.tab_id)||!sameId(value.tab_id,tabId)||
  !['open','paid','cancelled'].includes(value.state)||!money(value.total_cents)||!fingerprint(value.fingerprint)||
  !Array.isArray(value.items)||!Array.isArray(value.blockers)||typeof value.can_pay!=='boolean'||!stamp(value.quoted_at))fail();
 const items=value.items.map(item=>{
  if(!object(item)||!uuid(item.product_id)||typeof item.snapshot_name!=='string'||!item.snapshot_name.trim()||
   Array.from(item.snapshot_name).length>3000||typeof item.quantity!=='string'||item.quantity.length>40||
   !/^\d+(?:\.\d+)?$/.test(item.quantity)||!Number.isFinite(Number(item.quantity))||Number(item.quantity)<=0||
   !money(item.unit_price_cents)||!money(item.line_total_cents))fail();
  return {product_id:item.product_id.toLowerCase(),snapshot_name:item.snapshot_name,quantity:item.quantity,
   unit_price_cents:item.unit_price_cents,line_total_cents:item.line_total_cents};
 });
 const blockers=value.blockers.map(item=>{
  if(!object(item)||!RESTAURANT_PAYMENT_BLOCKERS.includes(item.code)||
   !Number.isSafeInteger(item.count)||item.count<1)fail();
  return {code:item.code,count:item.count};
 });
 const subtotal=items.reduce((sum,item)=>sum+item.line_total_cents,0);
 const discount=value.discount_cents??0,financial=value.financial_reward??null;
 if(!money(subtotal)||!money(discount)||discount>subtotal||(value.subtotal_cents!=null&&value.subtotal_cents!==subtotal))fail();
 if(value.state==='open'&&(discount>0)!==(financial!==null))fail();
 if(financial!==null&&(!object(financial)||!uuid(financial.redemption_id)||!uuid(financial.reward_id)||
  typeof financial.name!=='string'||!['fixed_discount','percent_discount'].includes(financial.kind)||
  !Number.isSafeInteger(financial.points_cost)||financial.points_cost<1||financial.discount_cents!==discount||!stamp(financial.expires_at)))fail();
 const total=subtotal-discount;
 if(!Number.isSafeInteger(total)||total!==value.total_cents||
  new Set(blockers.map(item=>item.code)).size!==blockers.length||
  value.can_pay!==(value.state==='open'&&blockers.length===0&&items.length>0&&total>0)||
  value.state==='cancelled'&&(items.length!==0||total!==0))fail();
 return {tab_id:value.tab_id.toLowerCase(),state:value.state,total_cents:value.total_cents,
  fingerprint:value.fingerprint,items,blockers,can_pay:value.can_pay,quoted_at:value.quoted_at,
  ...(value.subtotal_cents!=null||discount>0?{subtotal_cents:subtotal,discount_cents:discount,financial_reward:financial===null?null:{redemption_id:financial.redemption_id.toLowerCase(),reward_id:financial.reward_id.toLowerCase(),name:financial.name,kind:financial.kind,points_cost:financial.points_cost,expires_at:financial.expires_at,discount_cents:discount}}: {})};
}

export function normalizeRestaurantCheckoutResult(value,{tabId=null,operationId=null,payment=null}={}){
 if(!object(value)||!uuid(value.tab_id)||!sameId(value.tab_id,tabId)||
  !uuid(value.operation_id)||!sameId(value.operation_id,operationId)||!uuid(value.sale_id)||
  !money(value.total_cents)||value.total_cents<1||!money(value.change_cents)||!stamp(value.paid_at)||
  !RESTAURANT_PAYMENT_METHODS.includes(value.method)||typeof value.duplicate!=='boolean'||
  (value.method!=='cash'&&value.change_cents!==0))fail();
 if(payment&&(value.total_cents!==payment.expected_total_cents||value.method!==payment.method||
  value.change_cents!==(payment.method==='cash'?payment.cash_received_cents-value.total_cents:0)))fail();
 return {tab_id:value.tab_id.toLowerCase(),operation_id:value.operation_id.toLowerCase(),sale_id:value.sale_id.toLowerCase(),
  total_cents:value.total_cents,change_cents:value.change_cents,paid_at:value.paid_at,method:value.method,duplicate:value.duplicate};
}

export function normalizeRestaurantCheckoutLookup(value,{tabId=null,operationId=null}={}){
 if(!object(value)||!uuid(value.tab_id)||!sameId(value.tab_id,tabId)||
  !uuid(value.operation_id)||!sameId(value.operation_id,operationId)||
  !['open','paid','cancelled'].includes(value.state)||
  !['not_found','paid','paid_elsewhere','closed'].includes(value.status)||typeof value.found!=='boolean'||
  value.found!==(value.status==='paid'))fail();
 const expectedState={not_found:'open',paid:'paid',paid_elsewhere:'paid',closed:'cancelled'}[value.status];
 if(value.state!==expectedState||(!value.found&&value.result!==null))fail();
 const result=value.found?normalizeRestaurantCheckoutResult(value.result,{tabId:value.tab_id,operationId:value.operation_id}):null;
 if(result&&result.duplicate!==true)fail();
 return {tab_id:value.tab_id.toLowerCase(),state:value.state,operation_id:value.operation_id.toLowerCase(),
  status:value.status,found:value.found,result};
}
