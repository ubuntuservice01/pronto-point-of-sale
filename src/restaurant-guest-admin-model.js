const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const statuses=new Set(['pending','authorized','rejected','blocked','expired','revoked','closed']);
const text=(value,max)=>typeof value==='string'&&value.length<=max;
const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
export function normalizeRestaurantTableQrs(value){
 if(!value||!Array.isArray(value.tables)||value.tables.length>1000||typeof value.premium_active!=='boolean'||
  !text(value.business_name,200)||!text(value.branch_name,200))throw Error('restaurant_qr_response');
 const seen=new Set();
 const tables=value.tables.map(row=>{
  if(!uuid(row?.table_id)||seen.has(row.table_id)||!text(row.table_name,120)||
   (row.slug!==null&&!uuid(row.slug))||typeof row.active!=='boolean'||
   !Number.isSafeInteger(row.revision)||row.revision<0)throw Error('restaurant_qr_response');
  seen.add(row.table_id);
  return {table_id:row.table_id,table_name:row.table_name,slug:row.slug,active:row.active,revision:row.revision};
 });
 return {business_name:value.business_name,branch_name:value.branch_name,premium_active:value.premium_active,tables};
}
export function normalizeRestaurantGuestSession(row){
 if(!uuid(row?.id)||!uuid(row.table_id)||!text(row.table_name,120)||!text(row.reference,16)||
  !statuses.has(row.status)||!date(row.created_at)||!date(row.expires_at)||!text(row.device,80)||
  (row.tab_id!==null&&!uuid(row.tab_id))||!Number.isSafeInteger(row.revision)||row.revision<0||
  typeof row.table_occupied!=='boolean')throw Error('restaurant_guest_response');
 return {id:row.id,table_id:row.table_id,table_name:row.table_name,reference:row.reference,status:row.status,
  created_at:row.created_at,expires_at:row.expires_at,device:row.device,tab_id:row.tab_id,revision:row.revision,table_occupied:row.table_occupied};
}
export function normalizeRestaurantGuestQueue(value){
 if(!value||!Array.isArray(value.sessions)||value.sessions.length>1000||typeof value.premium_active!=='boolean'||
  !Number.isSafeInteger(value.pending_count)||value.pending_count<0)throw Error('restaurant_guest_response');
 const sessions=value.sessions.map(normalizeRestaurantGuestSession);
 if(new Set(sessions.map(s=>s.id)).size!==sessions.length)throw Error('restaurant_guest_response');
 return {sessions,pending_count:value.pending_count,premium_active:value.premium_active};
}
export function restaurantGuestDecision(form,action){
 const sessionId=form.get('session_id'),revision=Number(form.get('revision'));
 const reason=String(form.get('reason')||'').trim();
 const confirmed=form.get('confirmed')==='on'||form.get('confirmed')==='true';
 if(!uuid(sessionId)||!Number.isSafeInteger(revision)||revision<0||
  !['approve','reject','revoke','block'].includes(action))throw Error('Actualize a fila antes de decidir.');
 if(action==='approve'&&!confirmed)throw Error('Compare a referência no telemóvel e confirme a presença do cliente.');
 if(action!=='approve'&&reason.length<3)throw Error('Indique um motivo com pelo menos 3 caracteres.');
 if(reason.length>180)throw Error('O motivo deve ter até 180 caracteres.');
 return {sessionId,revision,action,confirmed,reason};
}
export function restaurantGuestTableLabel(queue,tableId){
 const rows=(queue?.sessions||[]).filter(row=>row.table_id===tableId);
 const pending=rows.filter(row=>row.status==='pending').length,authorized=rows.filter(row=>row.status==='authorized').length;
 return [pending?pending+' acesso(s) pendente(s)':'',authorized?authorized+' sessão(ões) autorizada(s)':''].filter(Boolean).join(' · ');
}
