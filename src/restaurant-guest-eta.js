const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const reasons=new Set(['unconfigured','disabled','closed','zero_capacity','queue_limit','completed','cancelled']);
const sources=new Set(['base','history','fallback','mixed']);
const date=value=>typeof value==='string'&&value.length<=40&&Number.isFinite(Date.parse(value));
const minute=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000;

function estimate(value){
 if(!value||typeof value.available!=='boolean'||!(value.updated_at===null||date(value.updated_at)))throw Error('restaurant_eta_response');
 if(value.available){
  if(value.reason!==null||!minute(value.lower_minutes)||!minute(value.upper_minutes)||value.upper_minutes<value.lower_minutes||
   !date(value.ready_at)||!date(value.updated_at)||!sources.has(value.source))throw Error('restaurant_eta_response');
 }else if(!reasons.has(value.reason)||value.lower_minutes!==null||value.upper_minutes!==null||value.ready_at!==null||value.source!==null)throw Error('restaurant_eta_response');
 return {available:value.available,reason:value.reason,lower_minutes:value.lower_minutes,upper_minutes:value.upper_minutes,
  ready_at:value.ready_at,updated_at:value.updated_at,source:value.source};
}

function group(value){
 const result=estimate(value);
 if(!Array.isArray(value.items)||value.items.length>20)throw Error('restaurant_eta_response');
 const indices=new Set();
 result.items=value.items.map(item=>{
  if(!Number.isSafeInteger(item?.line_index)||item.line_index<0||item.line_index>19||indices.has(item.line_index))throw Error('restaurant_eta_response');
  indices.add(item.line_index);return {line_index:item.line_index,...estimate(item)};
 });
 return result;
}

// Only the session's own estimates enter the UI; queue contents and internal task
// identifiers are deliberately not retained, even if a server sends extra fields.
export function normalizeRestaurantGuestEta(value,{cartLines=null}={}){
 if(!value||value.version!==1||!date(value.generated_at)||!Array.isArray(value.orders)||value.orders.length>20)throw Error('restaurant_eta_response');
 const cart=value.cart===null?null:group(value.cart);
 if(cartLines!==null){
  if(!Number.isSafeInteger(cartLines)||cartLines<0||cartLines>20||cartLines===0&&cart!==null||cartLines>0&&(!cart||cart.items.length!==cartLines||cart.items.some((item,index)=>item.line_index!==index)))throw Error('restaurant_eta_response');
 }
 const ids=new Set();
 const orders=value.orders.map(order=>{
  if(!uuid.test(order?.order_id||'')||ids.has(order.order_id))throw Error('restaurant_eta_response');
  ids.add(order.order_id);return {order_id:order.order_id,...group(order)};
 });
 return {version:1,generated_at:value.generated_at,cart,orders};
}

export function restaurantEtaText(value,{stale=false}={}){
 if(stale)return 'A previsão precisa de actualização. Confirme o tempo com o balcão.';
 if(!value)return 'A actualizar a previsão de preparação…';
 if(value.available)return 'Preparação estimada: '+value.lower_minutes+'–'+value.upper_minutes+' min.';
 if(value.reason==='completed')return 'Preparação concluída. Consulte o estado dos artigos.';
 if(value.reason==='cancelled')return 'Este artigo foi cancelado.';
 if(value.reason==='closed')return 'Sem previsão neste horário. Consulte o balcão.';
 return 'Previsão de preparação indisponível. Consulte o balcão.';
}
