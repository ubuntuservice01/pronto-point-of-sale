// Shared, deliberately small DTOs for customer service requests. Never pass
// database objects, credentials or customer contact fields through these models.
export const RESTAURANT_SERVICE_KINDS=Object.freeze(['waiter','cutlery','napkins','assistance','bill']);
export const RESTAURANT_SERVICE_STATES=Object.freeze(['pending','acknowledged','resolved','cancelled']);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const timestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const optionalTimestamp=value=>value===null||timestamp(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0&&value<=2147483647;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw Error('restaurant_service_response');};

function requestBase(value){
 if(!object(value)||!uuid(value.id)||!RESTAURANT_SERVICE_KINDS.includes(value.kind)||
  !RESTAURANT_SERVICE_STATES.includes(value.status)||!timestamp(value.created_at)||!timestamp(value.updated_at))fail();
 return {id:value.id,kind:value.kind,status:value.status,created_at:value.created_at,updated_at:value.updated_at};
}
function requestState(value){
 if(!integer(value.revision)||value.revision<1||
  !['acknowledged_at','resolved_at','cancelled_at'].every(key=>optionalTimestamp(value[key]))||
  (value.status==='acknowledged'&&!timestamp(value.acknowledged_at))||
  (value.status==='resolved'&&!timestamp(value.resolved_at))||
  (value.status==='cancelled'&&!timestamp(value.cancelled_at)))fail();
 return {revision:value.revision,acknowledged_at:value.acknowledged_at,
  resolved_at:value.resolved_at,cancelled_at:value.cancelled_at};
}
function guestRequest(value,{receipt=false}={}){
 const result=requestBase(value);
 if(!uuid(value.key))fail();
 // A receipt remains useful after a session ends, but must not carry account
 // history or any data from the next occupation of the same permanent QR.
 if(receipt&&value.revision===undefined)return {...result,key:value.key};
 return {...result,key:value.key,...requestState(value)};
}
export function normalizeRestaurantServiceRequest(value){
 const result={...requestBase(value),...requestState(value)};
 if(!uuid(value.tab_id)||!uuid(value.table_id)||typeof value.table_name!=='string'||
  !value.table_name.trim()||value.table_name.length>120||
  !(value.reason===null||typeof value.reason==='string'&&Array.from(value.reason).length<=180))fail();
 return {...result,tab_id:value.tab_id,table_id:value.table_id,table_name:value.table_name,reason:value.reason};
}
function billState(value,{snapshot=false}={}){
 if(!object(value)||typeof value.requested!=='boolean'||!optionalTimestamp(value.requested_at)||
  value.requested!==timestamp(value.requested_at)||(snapshot&&typeof value.can_request!=='boolean'))fail();
 return {requested:value.requested,requested_at:value.requested_at,...(snapshot?{can_request:value.can_request}:{})};
}
export function normalizeGuestServiceResponse(action,value,{key=null,kind=null}={}){
 if(!object(value))fail();
 if(action==='snapshot'){
  if(value.version!==1||!timestamp(value.generated_at)||!uuid(value.session_id)||
   !Array.isArray(value.requests)||value.requests.length>20||value.has_more!==false||
   !Array.isArray(value.allowed_kinds)||value.allowed_kinds.some(kind=>!RESTAURANT_SERVICE_KINDS.includes(kind))||
   new Set(value.allowed_kinds).size!==value.allowed_kinds.length)fail();
  const requests=value.requests.map(item=>guestRequest(item));
  if(new Set(requests.map(item=>item.id)).size!==requests.length)fail();
  return {version:1,generated_at:value.generated_at,session_id:value.session_id,requests,
   bill:billState(value.bill,{snapshot:true}),allowed_kinds:[...value.allowed_kinds],has_more:false};
 }
 if(action==='request'){
  if(typeof value.duplicate!=='boolean')fail();
  const request=guestRequest(value.request,{receipt:value.recovery===true});
  if((key!==null&&request.key!==key)||(kind!==null&&request.kind!==kind))fail();
  if(value.recovery===true){
   if(!value.duplicate)fail();
   return {request,duplicate:true,recovery:true};
  }
  return {request,duplicate:value.duplicate,bill:billState(value.bill)};
 }
 if(action==='lookup'){
  if(typeof value.matched!=='boolean'||(value.matched? !value.request:value.request!==null))fail();
  const request=value.request===null?null:guestRequest(value.request,{receipt:true});
  if(request&&key!==null&&request.key!==key)fail();
  return {matched:value.matched,request};
 }
 fail();
}
export function normalizeRestaurantServiceQueue(value){
 if(!object(value)||value.version!==1||!timestamp(value.generated_at)||!Array.isArray(value.requests)||
  value.requests.length>50||typeof value.has_more!=='boolean'||
  !['pending_count','acknowledged_count','total_count'].every(key=>integer(value[key]))||
  value.pending_count+value.acknowledged_count!==value.total_count)fail();
 const requests=value.requests.map(normalizeRestaurantServiceRequest);
 if(requests.some(item=>!['pending','acknowledged'].includes(item.status))||
  new Set(requests.map(item=>item.id)).size!==requests.length||requests.length>value.total_count)fail();
 let next_cursor=null;
 if(value.has_more){
  if(!object(value.next_cursor)||!uuid(value.next_cursor.id)||!timestamp(value.next_cursor.created_at)||
   !requests.length||value.next_cursor.id!==requests.at(-1).id||value.next_cursor.created_at!==requests.at(-1).created_at)fail();
  next_cursor={id:value.next_cursor.id,created_at:value.next_cursor.created_at};
 }else if(value.next_cursor!==null)fail();
 return {version:1,generated_at:value.generated_at,requests,pending_count:value.pending_count,
  acknowledged_count:value.acknowledged_count,total_count:value.total_count,has_more:value.has_more,next_cursor};
}
export function normalizeRestaurantServiceDecision(value,{requestId=null}={}){
 if(!object(value)||typeof value.duplicate!=='boolean')fail();
 const request=normalizeRestaurantServiceRequest(value.request);
 if(requestId!==null&&request.id!==requestId)fail();
 return {request,duplicate:value.duplicate};
}
export function normalizeRestaurantServiceLookup(value,{requestId=null}={}){
 if(!object(value)||typeof value.matched!=='boolean'||(value.matched?!value.request:value.request!==null))fail();
 const request=value.request===null?null:normalizeRestaurantServiceRequest(value.request);
 if(request&&requestId!==null&&request.id!==requestId)fail();
 return {request,matched:value.matched};
}
