import {installation} from './pos-terminals.js';
import {normalizeRestaurantTableQrs,normalizeRestaurantGuestQueue,normalizeRestaurantGuestSession} from './restaurant-guest-admin-model.js';
import {normalizeRestaurantGuestOrders,normalizeRestaurantGuestOrderDecision,normalizeRestaurantGuestOrderLookup} from './restaurant-order-admin.js';
import {normalizeStaffEta,normalizeEtaConfig} from './restaurant-eta-admin.js';
import {normalizeRestaurantServiceQueue,normalizeRestaurantServiceDecision,normalizeRestaurantServiceLookup} from './restaurant-service-model.js';
import {restaurantCheckoutPaymentData,normalizeRestaurantCheckoutQuote,normalizeRestaurantCheckoutResult,normalizeRestaurantCheckoutLookup} from './restaurant-payment-model.js';
import {hrRequestFields,hrDecisionFields} from './human-resources.js';
import {normalizeAnnouncement} from './header-announcements.js';
import {normalizePersonalProfile,PERSONAL_PROFILE_COLUMNS} from './personal-profile.js';
import {normalizeFiscalControl} from './central-fiscal-control.js';
import {normalizePGCCatalog} from './central-pgc.js';
import {normalizeVATCatalog} from './central-vat.js';
import {normalizeFiscalCompliance} from './admin-fiscal-compliance.js';
import {normalizeManualList,normalizeManualChapter} from './software-manual.js';
import {normalizeSoftwareMemory} from './software-memory.js';
// Pronto POS identity: the refresh credential persists locally, but access and roles
// are revalidated against Supabase after every browser restart or page reload.
// No passwords or PINs are stored by the application.
export function normalizeMozambiquePhone(value){
 const digits=String(value||'').replace(/[^0-9]/g,'');
 if(/^0?8[2-7][0-9]{7}$/.test(digits))return '+258'+digits.slice(-9);
 if(/^2588[2-7][0-9]{7}$/.test(digits))return '+'+digits;
 return null;
}
const validEmail = value => typeof value === 'string' && value.length > 3 && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
import {normalizeSaleReceiptPreferences} from './sale-receipt-preferences.js';
import {EMPTY_SALE_CATALOG,normalizeSaleCatalogPreferences} from './sale-catalog-preferences.js';
import {normalizeRoleNavigation} from './shop-navigation.js';
import {normalizeBusinessModules} from './business-modules.js';
import {normalizeAdminOverview} from './supabase-admin-model.js';
import {normalizeMerchantSnapshot} from './supabase-shop-core.js';
import {normalizeCreditSnapshot} from './supabase-credit-ui.js';
import {normalizeFinanceSnapshot} from './supabase-finance-ui.js';
import {normalizeReturnSnapshot} from './supabase-returns-ui.js';
import {normalizeInventorySnapshot} from './supabase-inventory-ui.js';
import {normalizeStockConference} from './stock-conference-ui.js';
import {normalizeReports} from './supabase-reports-ui.js';
import {normalizeDocumentBranding,serializeDocumentBranding,documentLogoIssue,DOCUMENT_LOGO_TYPES} from './supabase-document-branding.js';
import {normalizeTransferSnapshot,normalizeIncomingTransfers} from './supabase-transfers-ui.js';
import {normalizeStaffSnapshot} from './supabase-team-management-ui.js';
import {normalizeSuspendedCash} from './supabase-staff-cash-ui.js';
import {normalizeAuditSnapshot} from './supabase-audit-ui.js';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function createProntoIdentity({ url, publishableKey, fetchImpl = fetch, storage } = {}) {
 const apiURL=new URL(url||'');
 if(apiURL.protocol!=='https:' || apiURL.hostname!=='xgtpvszwzvkwysrswkek.supabase.co' || apiURL.pathname!=='/') throw Error('supabase_project');
 if(typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) throw Error('supabase_publishable_key');
 let session=null;
 let sessionLocked=false;
 let checkoutContextGeneration=0;
 let refreshJob=null;
 // Refresh tokens stay in first-party browser storage, never in URLs or logs.
 // An unavailable/blocked storage provider means the current login still works
 // but cannot persist across a full browser restart.
 let persistent=null;
 try{persistent=storage===undefined?(typeof window!=='undefined'?window.localStorage:null):storage;}
 catch{/* Private browsing or browser policy can disable persistent storage. */}
 const storageKey='pronto.auth.refresh.v1:'+apiURL.hostname;
 const forget=()=>{
  try{persistent?.removeItem(storageKey);}catch{/* storage unavailable */}
 };
 const remember=()=>{
  try{
   if(session?.refresh_token&&uuid(session.user?.id)){
    persistent?.setItem(storageKey,JSON.stringify({
     version:1,user_id:session.user.id,refresh_token:session.refresh_token
    }));
   }
  }catch{/* A full/disabled store must never abort a successful authenticated write. */}
 };
 const clearSession=()=>{checkoutContextGeneration++;session=null;sessionLocked=false;forget();};
 const readSaved=()=>{
  let raw;
  try{raw=persistent?.getItem(storageKey);}catch{return null;}
  if(!raw)return null;
  try{
   if(raw.length>6000)throw Error();
   const value=JSON.parse(raw);
   if(value.version!==1||!uuid(value.user_id)||typeof value.refresh_token!=='string'
     ||value.refresh_token.length<8||value.refresh_token.length>4096)throw Error();
   return value;
  }catch{forget();return null;}
 };
 const expiresAt=data=>Number.isFinite(Number(data?.expires_in))&&Number(data.expires_in)>0?Date.now()+Number(data.expires_in)*1000:0;
 async function ensureFresh(){
  if(!session)throw Error('supabase_unauthorized');
  if(session.access_token&&(!session.expiresAt||session.expiresAt>Date.now()+30000))return;
  if(!session.refresh_token){clearSession();throw Error('supabase_unauthorized');}
  if(!refreshJob){
   refreshJob=(async()=>{
    const previous=session;
    let response;
    try{
     response=await fetchImpl(apiURL.origin+'/auth/v1/token?grant_type=refresh_token',{
      method:'POST',headers:{apikey:publishableKey,Accept:'application/json','Content-Type':'application/json'},
      cache:'no-store',credentials:'omit',redirect:'error',
      body:JSON.stringify({refresh_token:previous.refresh_token})
     });
    }catch{throw Error('supabase_unavailable');}
    // A temporarily unreachable server must not erase a valid saved session.
    if(!response.ok){
     if([400,401,403].includes(response.status)){clearSession();throw Error('supabase_unauthorized');}
     if(response.status===429)throw Error('supabase_rate_limit');
     throw Error('supabase_unavailable');
    }
    let data;try{data=await response.json();}catch{throw Error('supabase_unavailable');}
    if(!data||typeof data.access_token!=='string'||!uuid(data.user?.id)||data.user.id!==previous.user.id){
     clearSession();throw Error('supabase_identity_mismatch');
    }
    session={access_token:data.access_token,refresh_token:data.refresh_token||previous.refresh_token,
     user:{id:data.user.id},expiresAt:expiresAt(data)};
    remember(); // Refresh-token rotation: persist replacement before the next page load.
   })().finally(()=>{refreshJob=null;});
  }
  await refreshJob;
 }
 async function call(endpoint, {method='GET', payload, authenticated=true,allowLocked=false,prefer='',signal}={}) {
  if(authenticated&&sessionLocked&&!allowLocked)throw Error('pin_screen_locked');
  if(authenticated)await ensureFresh();
  const headers={apikey:publishableKey,Accept:'application/json'};
  const saleRequest=endpoint==='/rest/v1/rpc/pronto_merchant_action'&&['cash_open','sale_complete','credit_sale'].includes(payload?.p_action);
  const cashOpening=endpoint==='/rest/v1/rpc/pronto_cash_control'&&payload?.p_action==='open';
  if(authenticated&&(saleRequest||cashOpening||/^\/rest\/v1\/rpc\/pronto_(terminal_manage|restaurant_checkout|restaurant_action)$/.test(endpoint))){
   const device=installation(persistent);
   if(device)headers['X-Client-Info']=device;
  }
  if(payload!==undefined)headers['Content-Type']='application/json';
  if(prefer)headers.Prefer=prefer;
  if(authenticated && session?.access_token)headers.Authorization='Bearer '+session.access_token;
  let response;
  try{response=await fetchImpl(apiURL.origin+endpoint, {
   method,headers,cache:'no-store',credentials:'omit',redirect:'error',signal,
   body:payload===undefined?undefined:JSON.stringify(payload)
  });}catch{throw Error('supabase_unavailable');}
  let data;
  try { data=await response.json(); } catch { throw Error('supabase_unavailable'); }
  if(!response.ok) {
   // Keep the server's short exception code (e.g. 'account_already_registered')
   // as a non-breaking detail; callers that do not inspect it behave as before.
   const fail=code=>{const e=Error(code);const m=data?.message??data?.error;
    if(typeof m==='string'&&/^[a-z_]{3,60}$/.test(m))e.detail=m;return e;};
   if(response.status===401){if(authenticated)clearSession();throw fail('supabase_unauthorized');}
   // A forbidden business action does not mean the person's login has expired.
   if(response.status===403)throw fail('supabase_forbidden');
   if(response.status===429)throw fail('supabase_rate_limit');
   throw fail('supabase_request_failed');
  }
  return data;
 }
 async function personalProfile(){
  if(!session)throw Error('supabase_unauthorized');
  const userId=session.user.id;
  const rows=await call('/rest/v1/pronto_personal_profiles?select='+PERSONAL_PROFILE_COLUMNS+'&user_id=eq.'+encodeURIComponent(userId));
  if(session?.user.id!==userId||sessionLocked||!Array.isArray(rows)||rows.length>1)throw Error('profile_scope');
  return normalizePersonalProfile(rows[0]||{});
 }
 async function savePersonalProfile(value){
  if(!session)throw Error('supabase_unauthorized');
  const userId=session.user.id,profile=normalizePersonalProfile(value,true);
  const rows=await call('/rest/v1/pronto_personal_profiles?on_conflict=user_id&select='+PERSONAL_PROFILE_COLUMNS,{method:'POST',prefer:'resolution=merge-duplicates,return=representation',payload:{user_id:userId,...profile}});
  if(session?.user.id!==userId||sessionLocked||!Array.isArray(rows)||rows.length!==1)throw Error('profile_scope');
  return normalizePersonalProfile(rows[0]);
 }
 async function staffPersonalProfile(businessId,targetUserId){
  if(!session||!uuid(businessId)||!uuid(targetUserId))throw Error('profile_scope');
  const viewer=session.user.id;
  // Explicit selected-company check, in addition to the table's RLS.
  const memberships=await call('/rest/v1/pronto_memberships?select=user_id,role,active&business_id=eq.'+encodeURIComponent(businessId)+'&user_id=in.('+viewer+','+targetUserId+')&active=eq.true');
  if(!Array.isArray(memberships)||!memberships.some(m=>m.user_id===viewer&&m.role==='owner'&&m.active===true)||!memberships.some(m=>m.user_id===targetUserId&&m.active===true&&['manager','cashier','stock','finance','kitchen','comanda'].includes(m.role)))throw Error('profile_scope');
  if(session?.user.id!==viewer||sessionLocked)throw Error('profile_scope');
  const rows=await call('/rest/v1/pronto_personal_profiles?select='+PERSONAL_PROFILE_COLUMNS+'&user_id=eq.'+encodeURIComponent(targetUserId));
  if(session?.user.id!==viewer||sessionLocked||!Array.isArray(rows)||rows.length>1)throw Error('profile_scope');
  return rows.length?normalizePersonalProfile(rows[0]):null;
 }
 async function headerAnnouncements(businessId=null){
  if(businessId!==null&&!uuid(businessId))throw Error('announcement_scope');
  const filter=businessId===null?'scope_key=eq.global':'scope_key=in.(global,'+encodeURIComponent(businessId)+')';
  const rows=await call('/rest/v1/pronto_header_announcements?select=scope_key,message&'+filter);
  if(!Array.isArray(rows)||rows.some(r=>r.scope_key!=='global'&&r.scope_key!==businessId))throw Error('announcement_scope');
  return rows.map(r=>({scope_key:r.scope_key,message:normalizeAnnouncement(r.message)}));
 }
 async function saveHeaderAnnouncement(businessId,value){
  if(businessId!==null&&!uuid(businessId))throw Error('announcement_scope');
  const scope=businessId||'global',message=normalizeAnnouncement(value);
  const rows=await call('/rest/v1/pronto_header_announcements?scope_key=eq.'+encodeURIComponent(scope),{method:'PATCH',prefer:'return=representation',payload:{message}});
  if(!Array.isArray(rows)||rows.length>1)throw Error('announcement_scope');
  if(!rows.length){
   const created=await call('/rest/v1/pronto_header_announcements',{method:'POST',prefer:'return=representation',payload:{scope_key:scope,business_id:businessId,message}});
   if(!Array.isArray(created)||created.length!==1)throw Error('announcement_scope');
  }
  return headerAnnouncements(businessId);
 }
 async function adminHrSettings(){
  if(await call('/rest/v1/rpc/pronto_admin_status',{method:'POST',payload:{}})!==true)throw Error('admin_required');
  const rows=await call('/rest/v1/pronto_hr_settings?select=business_id,enabled&order=business_id&limit=1001');
  if(!Array.isArray(rows)||rows.length>1000||rows.some(r=>!uuid(r.business_id)||typeof r.enabled!=='boolean'))throw Error('hr_scope');
  return rows;
 }
 async function adminSetHrEnabled(businessId,enabled){
  if(!uuid(businessId)||typeof enabled!=='boolean')throw Error('hr_scope');
  if(await call('/rest/v1/rpc/pronto_admin_status',{method:'POST',payload:{}})!==true)throw Error('admin_required');
  const endpoint='/rest/v1/pronto_hr_settings?business_id=eq.'+encodeURIComponent(businessId);
  const updated=await call(endpoint,{method:'PATCH',prefer:'return=representation',payload:{enabled}});
  if(!Array.isArray(updated)||updated.length>1)throw Error('hr_scope');
  if(!updated.length){
   const created=await call('/rest/v1/pronto_hr_settings',{method:'POST',prefer:'return=representation',payload:{business_id:businessId,enabled}});
   if(!Array.isArray(created)||created.length!==1||created[0].business_id!==businessId||created[0].enabled!==enabled)throw Error('hr_scope');
  }else if(updated[0].business_id!==businessId||updated[0].enabled!==enabled)throw Error('hr_scope');
  return adminHrSettings();
 }
 async function hrEnabled(businessId){
  if(!uuid(businessId))throw Error('hr_scope');
  const rows=await call('/rest/v1/pronto_hr_settings?select=enabled&business_id=eq.'+encodeURIComponent(businessId));
  if(!Array.isArray(rows)||rows.length>1)throw Error('hr_scope');
  return rows[0]?.enabled===true;
 }
 async function hrRequests(businessId,from,to){
  if(!uuid(businessId)||!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to))throw Error('hr_scope');
  const rows=await call('/rest/v1/pronto_hr_requests?select=*&business_id=eq.'+encodeURIComponent(businessId)+'&start_date=lte.'+to+'&end_date=gte.'+from+'&order=created_at.desc,id.desc&limit=201');
  if(!Array.isArray(rows)||rows.some(r=>r.business_id!==businessId))throw Error('hr_scope');
  return {rows:rows.slice(0,200),truncated:rows.length>200};
 }
 async function submitHrRequest(businessId,value){
  if(!uuid(businessId))throw Error('hr_scope');
  const rows=await call('/rest/v1/pronto_hr_requests',{method:'POST',prefer:'return=representation',payload:{business_id:businessId,...hrRequestFields(value)}});
  if(!Array.isArray(rows)||rows.length!==1)throw Error('hr_scope');return rows[0];
 }
 async function decideHrRequest(businessId,requestId,value){
  if(!uuid(businessId)||!uuid(requestId))throw Error('hr_scope');
  const rows=await call('/rest/v1/pronto_hr_requests?business_id=eq.'+encodeURIComponent(businessId)+'&id=eq.'+encodeURIComponent(requestId)+'&status=eq.pending',{method:'PATCH',prefer:'return=representation',payload:hrDecisionFields(value.status,value.decision_note)});
  if(!Array.isArray(rows)||rows.length!==1)throw Error('hr_scope');return rows[0];
 }
 async function hrSalaryBalances(businessId,month,ownOnly=true){
  if(!session||!uuid(businessId)||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month))throw Error('hr_scope');
  const rows=await call('/rest/v1/pronto_hr_salary_balances?select=id,business_id,user_id,month,net_cents,paid_cents,balance_cents,payment_status&business_id=eq.'+encodeURIComponent(businessId)+'&month=eq.'+month+(ownOnly?'&user_id=eq.'+encodeURIComponent(session.user.id):'')+'&limit=501');
  if(!Array.isArray(rows)||rows.some(r=>r.business_id!==businessId||r.month!==month||(ownOnly&&r.user_id!==session?.user.id)||!['net_cents','paid_cents','balance_cents'].every(k=>r[k]!==null&&r[k]!==undefined&&Number.isSafeInteger(Number(r[k])))))throw Error('hr_scope');
  if(rows.length>500)throw Error('hr_salary_limit');
  return rows;
 }
 async function account() {
  if(!session)throw Error('supabase_unauthorized');
  const user=await call('/auth/v1/user');
  if(!uuid(user?.id) || user.id!==session.user.id)throw Error('supabase_identity_mismatch');
  // Read-only RPC: verifies the *current token's* UUID against a private admin registry.
  // Never trust user_metadata, a caller-supplied role, or an email string for elevation.
  const [ubuntuAdmin,memberships]=await Promise.all([
   call('/rest/v1/rpc/pronto_admin_status',{method:'POST',payload:{}}),
   call('/rest/v1/pronto_memberships?select=business_id,role,active&user_id=eq.'+encodeURIComponent(user.id)+'&active=eq.true')
  ]);
  if(typeof ubuntuAdmin!=='boolean'||!Array.isArray(memberships))throw Error('supabase_response');
  const safe=memberships.filter(m=>uuid(m.business_id)&&['owner','manager','cashier','stock','finance','kitchen','comanda'].includes(m.role)&&m.active===true);
  const ids=[...new Set(safe.filter(m=>!['kitchen','comanda'].includes(m.role)).map(m=>m.business_id))];
  let businesses=[];
  if(ids.length){
   businesses=await call('/rest/v1/pronto_businesses?select=id,name,status,business_type&id=in.('+ids.join(',')+')');
   if(!Array.isArray(businesses))throw Error('supabase_response');
  }
  for(const role of ['kitchen','comanda']){
   if(!safe.some(m=>m.role===role))continue;
   const scopedBusinesses=await call('/rest/v1/rpc/pronto_'+role+'_businesses',{method:'POST',payload:{}});
   if(!Array.isArray(scopedBusinesses))throw Error('supabase_response');
   businesses.push(...scopedBusinesses.filter(b=>b.business_type==='restaurant'));
  }
  const allowed=new Map(businesses.filter(b=>uuid(b.id)&&b.status==='active').map(b=>[b.id,b]));
  const grants=safe.filter(m=>allowed.has(m.business_id)).map(m=>({
   id:m.business_id,name:allowed.get(m.business_id).name,role:m.role,
   ...(allowed.get(m.business_id).business_type?{businessType:allowed.get(m.business_id).business_type}:{})
  }));
  // Only a privileged Auth administrator can flag provisional credentials.
  const requiresPasswordChange=user.app_metadata?.pronto_password_change_required===true;
  const displayName=user.user_metadata?.display_name;
  return {userId:user.id,email:user.email||'',ubuntuAdmin,grants,
   ...(typeof displayName==='string'&&displayName.trim()?{displayName:displayName.trim().slice(0,120)}:{}),
   ...(requiresPasswordChange?{requiresPasswordChange:true}:{})};
 }
 async function selfServiceSignUp(email,password,ownerName){
  if(!validEmail(email)||typeof password!=='string'||password.length<12||password.length>128||typeof ownerName!=='string'||ownerName.trim().length<2)throw Error('registration_invalid');
  // The public publishable key is permitted; service-role credentials never reach the browser.
  // New registration is a switch of identity: never inherit a previous PIN lock.
  clearSession();
  let response;
  try{response=await fetchImpl(apiURL.origin+'/auth/v1/signup',{
   method:'POST',headers:{apikey:publishableKey,Accept:'application/json','Content-Type':'application/json'},
   cache:'no-store',credentials:'omit',redirect:'error',
   body:JSON.stringify({email,password,data:{display_name:ownerName.trim()}})
  });}catch{throw Error('registration_network');}
  if(response.status===429)throw Error('supabase_rate_limit');
  if(!response.ok){
   // The Supabase gateway can report an Auth code in its response header
   // even when the JSON body is incomplete or uses a different error format.
   let reason=String(response.headers?.get?.('x-sb-error-code')||'').toLowerCase();
   let description='';
   try{
    const payload=await response.json();
    reason=reason||String(payload?.code||payload?.error_code||'').toLowerCase();
    description=String(payload?.msg||payload?.message||payload?.error_description||payload?.error||'');
   }catch{/* Some gateway errors return no usable JSON. */}
   if(!reason&&response.status===422&&/user already registered|already been registered|already exists/i.test(description))
    reason='user_already_exists';
   const known={
    signup_disabled:'registration_disabled',
    email_provider_disabled:'registration_disabled',
    email_exists:'registration_email_exists',
    user_already_exists:'registration_email_exists',
    email_address_invalid:'registration_email_invalid',
    weak_password:'registration_weak_password',
    over_email_send_rate_limit:'supabase_rate_limit',
    email_address_not_authorized:'registration_email_invalid'
   };
   // Some browsers cannot read gateway diagnostic headers because they are
   // not exposed by CORS. An unknown 422 is an identity conflict, not evidence
   // that registration was disabled; direct the customer to existing-account login.
   if(response.status===422&&!known[reason])throw Error('registration_conflict');
   throw Error(known[reason]||'registration_failed');
  }
  const value=await response.json();
  const user=value?.user||value;
  if(!uuid(user?.id))throw Error('registration_response_invalid');
  // A successful signup may already include a session. Reuse it rather than
  // authenticating again before the business and permissions exist.
  if(value.access_token){
   if(typeof value.refresh_token!=='string'||!value.refresh_token)throw Error('registration_response_invalid');
   session={access_token:value.access_token,refresh_token:value.refresh_token,user:{id:user.id},expiresAt:expiresAt(value)};
   remember();
  }
  return {needsEmailConfirmation:!value.access_token};
 }
 async function registerSelfServiceBusiness(data){
  try{return await call('/rest/v1/rpc/pronto_self_service_register',{method:'POST',payload:{p_data:data}});}
  catch(error){
   // Surface the exact onboarding refusal raised by register_self_service_business.
   // invalid_phone / phone_already_registered come from the phone-alias trigger
   // (20261026192000_phone_login_aliases.sql) that runs inside the same RPC.
   const known=['verify_email_first','account_already_registered','trial_unavailable',
    'terms_required','invalid_registration','login_required','invalid_phone','phone_already_registered'];
   if(known.includes(error.detail))throw Error(error.detail);
   throw error;
  }
 }
 async function myTrialStatus(businessId){
  if(!uuid(businessId))throw Error('invalid_business');
  return call('/rest/v1/rpc/pronto_my_trial_status',{method:'POST',payload:{p_business_id:businessId}});
 }
 async function trialOverview(){
  return call('/rest/v1/rpc/pronto_trial_overview',{method:'POST',payload:{}});
 }
 async function signIn(identifier,password){
  const phone=normalizeMozambiquePhone(identifier);
  if((!phone&&!validEmail(identifier))||typeof password!=='string'||password.length<1||password.length>200)
   throw Error('supabase_invalid_credentials');
  clearSession();
  let result;
  if(phone){
   // This endpoint resolves a private alias only inside the Edge Function.
   // It verifies the password with GoTrue and never returns the mapped email.
   let response;
   try{response=await fetchImpl(apiURL.origin+'/functions/v1/pronto-phone-login',{
    method:'POST',headers:{'apikey':publishableKey,'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({phone,password}),cache:'no-store',credentials:'omit',redirect:'error'
   });}catch{throw Error('supabase_unavailable');}
   if(response.status===429)throw Error('supabase_rate_limit');
   if(response.status===401)throw Error('supabase_invalid_credentials');
   if(!response.ok)throw Error('phone_login_unavailable');
   try{result=await response.json();}catch{throw Error('supabase_unavailable');}
  }else{
   result=await call('/auth/v1/token?grant_type=password',{authenticated:false,method:'POST',payload:{email:identifier,password}});
  }
  if(typeof result.access_token!=='string'||!uuid(result.user?.id))throw Error('supabase_response');
  session={access_token:result.access_token,refresh_token:result.refresh_token||null,
   user:{id:result.user.id},expiresAt:expiresAt(result)};
  try{const profile=await account();remember();return profile;}
  catch(error){clearSession();throw error;}
 }
 async function resetMemberPassword({businessId,userId,reason,identityVerified}={}){
  if(!session||sessionLocked)throw Error('pin_screen_locked');
  if(!uuid(businessId)||!uuid(userId)||typeof reason!=='string'||
   reason.trim().length<10||reason.trim().length>500||identityVerified!==true)
   throw Error('recovery_invalid');
  const admin=await account();
  if(admin.ubuntuAdmin!==true||admin.userId===userId)throw Error('admin_required');
  await ensureFresh();
  const response=await fetchImpl(apiURL.origin+'/functions/v1/pronto-password-reset',{
   method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,
    'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({business_id:businessId,user_id:userId,reason:reason.trim(),identity_verified:true}),
   cache:'no-store',credentials:'omit',redirect:'error'
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok){
   if(response.status===401){clearSession();throw Error('supabase_unauthorized');}
   if(response.status===429)throw Error('supabase_rate_limit');
   throw Error(['not_authorized_or_limited','account_unavailable','reset_partial_contact_support','reset_failed']
    .includes(result?.error)?result.error:'recovery_unavailable');
  }
  if(result?.ok!==true||result.recovery!==true||!validEmail(result.email)||
   typeof result.temporary_password!=='string'||result.temporary_password.length<16||
   !uuid(result.user_id)||result.user_id!==userId)throw Error('recovery_unavailable');
  return result;
 }
 // New accounts must replace their provisional password before PIN enrolment.
 async function changeInitialPassword(currentPassword,newPassword){
  if(!session)throw Error('supabase_unauthorized');
  if(typeof currentPassword!=='string'||!currentPassword||currentPassword.length>200||
     typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128)
   throw Error('password_setup_invalid');
  if(newPassword===currentPassword)throw Error('password_setup_same');
  const result=await call('/auth/v1/user',{method:'PUT',allowLocked:true,
   payload:{current_password:currentPassword,password:newPassword}});
  if(!uuid(result?.id)||result.id!==session.user.id)throw Error('supabase_identity_mismatch');
  // The auth.users trigger clears the admin-owned marker only after a real
  // password change; the browser never sets or bypasses that marker.
  const confirmed=await call('/auth/v1/user',{allowLocked:true});
  if(confirmed?.id!==session.user.id||confirmed.app_metadata?.pronto_password_change_required===true)
   throw Error('password_setup_pending');
  return true;
 }
 // An already unlocked super administrator can change ONLY their own password.
 // Verify the present password with Supabase Auth instead of trusting a
 // current_password field that some GoTrue versions may ignore on update.
 async function changeOwnAdminPassword(currentPassword,newPassword){
  if(!session)throw Error('supabase_unauthorized');
  if(sessionLocked)throw Error('pin_screen_locked');
  if(typeof currentPassword!=='string'||currentPassword.length<1||currentPassword.length>200||
   typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128)
   throw Error('admin_password_invalid');
  if(currentPassword===newPassword)throw Error('admin_password_same');
  const profile=await account();
  if(profile.ubuntuAdmin!==true)throw Error('admin_required');
  let verified;
  try{
   verified=await call('/auth/v1/token?grant_type=password',{
    authenticated:false,method:'POST',
    payload:{email:profile.email,password:currentPassword}
   });
  }catch(error){
   if(error.message==='supabase_rate_limit')throw error;
   if(error.message==='supabase_unavailable')throw error;
   throw Error('admin_current_password_invalid');
  }
  if(verified?.user?.id!==session.user.id)throw Error('admin_current_password_invalid');
  const updated=await call('/auth/v1/user',{method:'PUT',payload:{password:newPassword}});
  if(updated?.id!==session.user.id)throw Error('supabase_identity_mismatch');
  return true;
 }
 // Runs only after startup. The saved refresh credential is exchanged with Supabase,
 // then roles and store permissions are fetched afresh; stored roles are never trusted.
 async function restoreSession(){
  if(session){
   const profile=await account();
   sessionLocked=true;
   return profile;
  }
  const saved=readSaved();
  if(!saved)return null;
  session={access_token:null,refresh_token:saved.refresh_token,user:{id:saved.user_id},expiresAt:0};
  try{
   const profile=await account();
   // A restored login requires the PIN gate before it can access merchant operations.
   sessionLocked=true;
   return profile;
  }catch(e){
   if(!['supabase_unavailable','supabase_rate_limit'].includes(e.message))clearSession();
   throw e;
  }
 }
 function unlockReloadedScreen(){
  if(!session)throw Error('supabase_unauthorized');
  sessionLocked=false;
 }
 async function softwareManual(admin=false){
  return normalizeManualList(await call('/rest/v1/rpc/pronto_software_manual_read',{method:'POST',payload:{p_admin:admin===true}}),admin===true);
 }
 async function saveSoftwareManual(chapter,revision,title,audience,body,publish=false){
  if(!/^[a-z][a-z0-9_]{1,39}$/.test(chapter)||!Number.isSafeInteger(revision)||revision<1||typeof title!=='string'||title.trim().length<3||title.length>200||typeof audience!=='string'||audience.trim().length<3||audience.length>200||typeof body!=='string'||body.trim().length<20||body.length>30000)throw Error('manual_invalid');
  const r=normalizeManualChapter(await call('/rest/v1/rpc/pronto_software_manual_save',{method:'POST',payload:{p_chapter:chapter,p_expected:revision,p_title:title,p_audience:audience,p_body:body,p_publish:publish===true}}),true);
  if(r.chapter_key!==chapter||r.revision<=revision||r.state!==(publish?'published':'draft'))throw Error('manual_response_invalid');
  return r;
 }
 async function taxProcessCall(action,business,payload){
  if(!uuid(business)||!session||sessionLocked)throw Error('tax_process_forbidden');
  const user=session.user.id;
  const r=await call('/rest/v1/rpc/pronto_tax_process_'+action,{method:'POST',payload:{p_business:business,...payload}});
  if(session?.user.id!==user||sessionLocked)throw Error('tax_process_forbidden');
  return r;
 }

 async function inspectionAdmin(business,action,inspector=null,reference=null,hours=null){
  if(!uuid(business)||!['list','grant','revoke'].includes(action)
    ||(action!=='list'&&!uuid(inspector))
    ||(action==='grant'&&(typeof reference!=='string'||reference.trim().length<5||reference.length>200||!Number.isInteger(hours)||hours<1||hours>24)))throw Error('inspection_invalid');
  const r=await call('/rest/v1/rpc/pronto_inspection_admin',{method:'POST',payload:{p_business:business,p_action:action,p_inspector:inspector,p_reference:reference,p_hours:hours}});
  if(r?.business_id!==business||typeof r.enabled!=='boolean'||!Array.isArray(r.grants)||!Array.isArray(r.recent_log)||r.recent_log.length>100
    ||r.grants.some(g=>g.business_id!==business||!uuid(g.inspector_id)))throw Error('inspection_response_invalid');
  return r;
 }
 async function inspectionRead(section,from=null,to=null,exportRequested=false){
  if(!['open','documents','series','journal','ledger','trial_balance','vat','audit'].includes(section)||typeof exportRequested!=='boolean'
    ||(section==='open'?(from!==null||to!==null||exportRequested):(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to)))throw Error('inspection_invalid');
  const r=await call('/rest/v1/rpc/pronto_inspection_read',{method:'POST',payload:{p_section:section,p_from:from,p_to:to,p_export:exportRequested}});
  if(!uuid(r?.business_id)||r.section!==section||r.from!==from||r.to!==to||r.read_only!==true||r.currency!=='MZN'||!Number.isFinite(Date.parse(r.expires_at))||Date.parse(r.expires_at)<=Date.now()||typeof r.data_json!=='string'||r.data_json.length>30000000)throw Error('inspection_response_invalid');
  return r;
 }
 async function taxProcessRead(business,admin=false){return taxProcessCall('read',business,{p_admin:admin===true});}
 async function taxProcessDownload(business,admin,revision){
  if(!Number.isSafeInteger(revision)||revision<1)throw Error('tax_process_invalid');
  return taxProcessCall('download',business,{p_admin:admin===true,p_revision:revision});
 }
 async function taxProcessUpload(business,expected,kind,reference,base64){
  if(!Number.isSafeInteger(expected)||expected<0||typeof base64!=='string'||base64.length>2796204)throw Error('tax_process_invalid');
  const r=await taxProcessCall('upload',business,{p_expected:expected,p_kind:kind,p_reference:reference,p_base64:base64});
  if(!Number.isSafeInteger(r)||r<=expected)throw Error('tax_process_response_invalid');return r;
 }
 async function taxProcessReview(business,expected,decision,reference,reason){
  if(!Number.isSafeInteger(expected)||expected<1)throw Error('tax_process_invalid');
  const r=await taxProcessCall('review',business,{p_expected:expected,p_decision:decision,p_reference:reference,p_reason:reason});
  if(!Number.isSafeInteger(r)||r<=expected)throw Error('tax_process_response_invalid');return r;
 }
 async function trainingProgress(business,{lesson=null,answers=null,team=false}={},signal){
  if(!uuid(business))throw Error('training_business_invalid');
  return call('/rest/v1/rpc/pronto_training_progress',{method:'POST',signal,
   payload:{p_business:business,p_lesson:lesson,p_answers:answers,p_team:team}});
 }
 async function softwareMemory(admin=false){
  return normalizeSoftwareMemory(await call('/rest/v1/rpc/pronto_software_memory_read',{method:'POST',payload:{p_admin:admin===true}}),admin===true);
 }
 async function saveSoftwareMemory(revision,title,body,publish=false){
  if(!Number.isSafeInteger(revision)||revision<1||typeof title!=='string'||title.trim().length<3||title.length>200||typeof body!=='string'||body.trim().length<20||body.length>100000)throw Error('memory_invalid');
  const r=normalizeSoftwareMemory(await call('/rest/v1/rpc/pronto_software_memory_save',{method:'POST',payload:{p_expected:revision,p_title:title,p_body:body,p_publish:publish===true}}),true);
  if(r.revision<=revision||r.state!==(publish?'published':'draft'))throw Error('memory_response_invalid');
  return r;
 }
 async function adminFiscalCompliance(page=0){
  if(!Number.isSafeInteger(page)||page<0||page>100000)throw Error('compliance_invalid_page');
  const r=normalizeFiscalCompliance(await call('/rest/v1/rpc/pronto_admin_fiscal_compliance_snapshot',{method:'POST',payload:{p_page:page}}));
  if(r.page!==page)throw Error('compliance_response_invalid');
  return r;
 }
 async function recordAdminFiscalCompliance(payload){
  const revision=await call('/rest/v1/rpc/pronto_admin_fiscal_compliance_record',{method:'POST',payload});
  if(!Number.isSafeInteger(revision)||revision<=payload.p_expected)throw Error('compliance_response_invalid');
  return revision;
 }
 async function adminOverview(){
  if(!session)throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_admin_overview',{method:'POST',payload:{}});
  return normalizeAdminOverview(result);
 }
 async function adminCritical(action,data){
  if(!session)throw Error('supabase_unauthorized');
  if(!['business_suspend','business_activate','license_cancel','member_deactivate'].includes(action)
   ||!data||typeof data!=='object'||Array.isArray(data)||
   typeof data.reason!=='string'||data.reason.trim().length<10)throw Error('admin_invalid_action');
  return call('/rest/v1/rpc/pronto_ubuntu_admin_critical',{method:'POST',
   payload:{p_action:action,p_data:data}});
 }
 async function adminControl(action,data){
  if(!session)throw Error('supabase_unauthorized');
  return call('/rest/v1/rpc/pronto_ubuntu_admin_control',{method:'POST',payload:{p_action:action,p_data:data}});
 }
 async function adminInsights(){
  if(!session)throw Error('supabase_unauthorized');
  return call('/rest/v1/rpc/pronto_ubuntu_admin_insights',{method:'POST',payload:{}});
 }
 async function adminMutate(action,data){
  if(!session)throw Error('supabase_unauthorized');
  const allowed=['plan_create','business_create','member_assign','member_deactivate','license_assign','license_renew','license_cancel','business_suspend','business_activate'];
  if(!allowed.includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('admin_invalid_action');
  return call('/rest/v1/rpc/pronto_admin_mutation',{method:'POST',payload:{p_action:action,p_data:data}});
 }
 async function provisionAccount({businessId,email,name,role,scope,branchIds=null}){
  if(sessionLocked)throw Error('pin_screen_locked');
  if(!session)throw Error('supabase_unauthorized');
  if(!uuid(businessId)||!validEmail(email)||typeof name!=='string'||name.trim().length<2||name.trim().length>120||
   !['owner','manager','cashier','stock','finance','kitchen','comanda'].includes(role)||(['kitchen','comanda'].includes(role)&&scope!=='owner')||
   (branchIds!==null&&(!Array.isArray(branchIds)||!branchIds.length||branchIds.length>(['kitchen','comanda'].includes(role)?500:40)||!branchIds.every(uuid)||new Set(branchIds).size!==branchIds.length))||
   !['admin','owner'].includes(scope)||(scope==='owner'&&role==='owner'))throw Error('account_invalid');
  await ensureFresh();
  const response=await fetchImpl(apiURL.origin+'/functions/v1/pronto-credentials',{
   method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,
    Accept:'application/json','Content-Type':'application/json'},
   cache:'no-store',credentials:'omit',redirect:'error',
   body:JSON.stringify({business_id:businessId,email:email.trim().toLowerCase(),
    display_name:name.trim(),role,scope,...(branchIds===null?{}:{branch_ids:branchIds})})
  });
  let result;try{result=await response.json();}catch{throw Error('account_unavailable');}
  if(!response.ok){
   if(response.status===401){clearSession();throw Error('supabase_unauthorized');}
   const known=['account_exists','not_authorized','invalid_input','association_failed','provision_partial_contact_support'];
   if(known.includes(result?.error))throw Error(result.error);
   throw Error('account_unavailable');
  }
  if(result?.ok!==true||result.email!==email.trim().toLowerCase()||
   typeof result.temporary_password!=='string'||result.temporary_password.length<16||
   typeof result.account_code!=='string'||!uuid(result.user_id))throw Error('account_response_invalid');
  if(branchIds!==null&&(!Array.isArray(result.branch_ids)||result.branch_ids.length!==branchIds.length||
   !branchIds.every(id=>result.branch_ids.includes(id))))throw Error('provision_partial_contact_support');
  return result;
 }
 async function provisionMember({email,display_name,role,business_id}){
  return provisionAccount({businessId:business_id,email,name:display_name,role,scope:'admin'});
 }
 async function provisionShopStaff({businessId,email,name,role,branchIds=null}){
  return provisionAccount({businessId,email,name,role,scope:'owner',branchIds});
 }

 async function saleCatalogPreferences(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('sale_catalog_scope');
  const rows=await call('/rest/v1/pronto_sale_catalog_preferences?select=favorite_product_ids,category_order&business_id=eq.'+businessId+'&branch_id=eq.'+branchId);
  if(!Array.isArray(rows)||rows.length>1)throw Error('sale_catalog_response');
  return rows.length?normalizeSaleCatalogPreferences(rows[0]):EMPTY_SALE_CATALOG;
 }
 async function saveSaleCatalogPreferences(businessId,branchId,preferences){
  if(!uuid(businessId)||!uuid(branchId))throw Error('sale_catalog_scope');
  const values={favorite_product_ids:preferences.favoriteProductIds,category_order:preferences.categoryOrder};
  normalizeSaleCatalogPreferences(values);
  const rows=await call('/rest/v1/pronto_sale_catalog_preferences?on_conflict=business_id,branch_id',{
   method:'POST',prefer:'resolution=merge-duplicates,return=representation',
   payload:{business_id:businessId,branch_id:branchId,...values}
  });
  if(!Array.isArray(rows)||rows.length!==1)throw Error('sale_catalog_save_failed');
  return normalizeSaleCatalogPreferences(rows[0]);
 }
 async function shopNavigationPreferences(businessId){
  if(!uuid(businessId))throw Error('shop_navigation_scope');
  const rows=await call('/rest/v1/pronto_shop_navigation_preferences?select=role,start_view,shortcut_views&business_id=eq.'+businessId);
  if(!Array.isArray(rows))throw Error('shop_navigation_response');
  return rows.map(normalizeRoleNavigation);
 }
 async function saveShopNavigation(businessId,role,start,shortcuts){
  if(!uuid(businessId))throw Error('shop_navigation_scope');
  const settings=normalizeRoleNavigation({role,start_view:start,shortcut_views:shortcuts});
  const rows=await call('/rest/v1/pronto_shop_navigation_preferences?on_conflict=business_id,role',{
   method:'POST',prefer:'resolution=merge-duplicates,return=representation',
   payload:{business_id:businessId,role:settings.role,start_view:settings.startView,shortcut_views:settings.shortcutViews}
  });
  if(!Array.isArray(rows)||rows.length!==1)throw Error('shop_navigation_save_failed');
  return normalizeRoleNavigation(rows[0]);
 }
 async function businessModules(businessId){
  if(!uuid(businessId))throw Error('business_modules_scope');
  const rows=await call('/rest/v1/pronto_business_module_preferences?select=enabled_modules&business_id=eq.'+businessId);
  if(!Array.isArray(rows)||rows.length>1)throw Error('business_modules_response');
  return rows.length?normalizeBusinessModules(rows[0].enabled_modules):null;
 }
 async function saveBusinessModules(businessId,enabledModules){
  if(!uuid(businessId))throw Error('business_modules_scope');
  const rows=await call('/rest/v1/pronto_business_module_preferences?on_conflict=business_id',{
   method:'POST',prefer:'resolution=merge-duplicates,return=representation',
   payload:{business_id:businessId,enabled_modules:normalizeBusinessModules(enabledModules)}
  });
  if(!Array.isArray(rows)||rows.length!==1)throw Error('business_modules_save_failed');
  return normalizeBusinessModules(rows[0].enabled_modules);
 }
 async function saleForRequest({business_id:businessId,branch_id:branchId,idempotency_key:key}){
  if(!session)throw Error('supabase_unauthorized');
  const sellerId=session.user.id;
  if(![businessId,branchId,key,sellerId].every(uuid))throw Error('sale_receipt_scope');
  const rows=await call('/rest/v1/pronto_sales?select=id&business_id=eq.'+businessId+
   '&branch_id=eq.'+branchId+'&seller_id=eq.'+sellerId+'&idempotency_key=eq.'+key,
   {signal:AbortSignal.timeout?.(15000)});
  if(!Array.isArray(rows)||rows.length>1||rows.length===1&&!uuid(rows[0]?.id))
   throw Error('sale_receipt_unavailable');
  return rows[0]?.id??null;
 }
 async function saleCreatedAt(businessId,branchId,saleId){
  if(![businessId,branchId,saleId].every(uuid))throw Error('sale_receipt_scope');
  const rows=await call('/rest/v1/pronto_sales?select=created_at&id=eq.'+saleId+
   '&business_id=eq.'+businessId+'&branch_id=eq.'+branchId);
  if(!Array.isArray(rows)||rows.length!==1||!Number.isFinite(Date.parse(rows[0]?.created_at)))
   throw Error('sale_receipt_unavailable');
  return rows[0].created_at;
 }
 async function saleReceiptInfo(businessId,branchId,saleId,{signal,retail=false}={}){
  if(![businessId,branchId,saleId].every(uuid))throw Error('sale_receipt_scope');
  const fields='id,created_at,seller_id,subtotal_cents,discount_cents,total_cents,method,status'+
   (retail?',customer_id,customer_name_snapshot,net_subtotal_cents,vat_amount_cents':'');
  const rows=await call('/rest/v1/pronto_sales?select='+fields+'&id=eq.'+saleId+
   '&business_id=eq.'+businessId+'&branch_id=eq.'+branchId,{signal});
  if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==saleId)throw Error('sale_receipt_unavailable');
  return rows[0];
 }
 async function saleReceipt(businessId,branchId,saleId,{signal,retail=false}={}){
  if(![businessId,branchId,saleId].every(uuid))throw Error('sale_receipt_scope');
  const scope='&business_id=eq.'+businessId;
  const [sale,items,payments]=await Promise.all([
   saleReceiptInfo(businessId,branchId,saleId,{signal,retail}),
   call('/rest/v1/pronto_sale_items?select=snapshot_name,qty,unit_price_cents,line_total_cents&sale_id=eq.'+saleId+scope+'&order=id',{signal}),
   call('/rest/v1/pronto_payment_allocations?select=method,amount_cents&sale_id=eq.'+saleId+scope+'&order=method',{signal})
  ]);
  if(!Array.isArray(items)||!items.length||!Array.isArray(payments))
   throw Error('sale_receipt_unavailable');
  return {sale,items,payments};
 }
 async function saleReceiptPreferences(businessId){
  if(!uuid(businessId))throw Error('sale_receipt_scope');
  const rows=await call('/rest/v1/pronto_sale_receipt_preferences?select=paper_format,thermal_layout,show_logo,footer_note&business_id=eq.'+businessId);
  if(!Array.isArray(rows)||rows.length>1)throw Error('sale_receipt_response');
  return normalizeSaleReceiptPreferences(rows[0]);
 }
 async function saveSaleReceiptPreferences(businessId,preferences){
  if(!uuid(businessId))throw Error('sale_receipt_scope');
  const {paperFormat,layout,showLogo,footerNote}=normalizeSaleReceiptPreferences(preferences);
  const rows=await call('/rest/v1/pronto_sale_receipt_preferences?on_conflict=business_id',{
   method:'POST',prefer:'resolution=merge-duplicates,return=representation',
   payload:{business_id:businessId,paper_format:paperFormat,thermal_layout:layout,show_logo:showLogo,footer_note:footerNote}
  });
  if(!Array.isArray(rows)||rows.length!==1||rows[0]?.thermal_layout!==layout)throw Error('sale_receipt_save_failed');
  return normalizeSaleReceiptPreferences(rows[0]);
 }
 async function documentSettings(businessId){
  if(!uuid(businessId))throw Error('document_scope');
  const [settings,business]=await Promise.all([
   call('/rest/v1/pronto_document_settings?select=display_name,nuit,phone,address,email,primary_color,secondary_color,template,footer_note,logo_path,app_branding_enabled&business_id=eq.'+businessId),
   call('/rest/v1/pronto_businesses?select=name,phone,address&id=eq.'+businessId)
  ]);
  if(!Array.isArray(settings)||!Array.isArray(business)||!business.length)throw Error('document_scope');
  const company=business[0],row=settings[0]||{display_name:company.name,phone:company.phone||'',address:company.address||''};
  return normalizeDocumentBranding(row,company.name);
 }
 async function saveDocumentSettings(businessId,branding){
  if(!uuid(businessId))throw Error('document_scope');
  const values=serializeDocumentBranding(branding);
  if(values.logo_path&&!values.logo_path.startsWith(businessId+'/'))throw Error('document_logo_scope');
  const rows=await call('/rest/v1/pronto_document_settings?on_conflict=business_id',{
   method:'POST',prefer:'resolution=merge-duplicates,return=representation',
   payload:{business_id:businessId,...values,updated_at:new Date().toISOString()}
  });
  if(!Array.isArray(rows)||rows.length!==1)throw Error('document_save_failed');
  return normalizeDocumentBranding(rows[0]);
 }
 async function uploadDocumentLogo(businessId,file){
  if(!uuid(businessId)||documentLogoIssue(file))throw Error('document_logo_invalid');
  const ext=DOCUMENT_LOGO_TYPES[file.type];
  if(sessionLocked)throw Error('pin_screen_locked');
  if(!session)throw Error('supabase_unauthorized');
  await ensureFresh();
  const path=businessId+'/'+crypto.randomUUID()+'.'+ext;
  const response=await fetchImpl(apiURL.origin+'/storage/v1/object/pronto-document-logos/'+path,{
   method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,
    'Content-Type':file.type,'x-upsert':'false'},
   cache:'no-store',credentials:'omit',redirect:'error',body:file
  });
  if(!response.ok){
   const result=await response.json().catch(()=>null);
   if([401,403].includes(response.status)||/row.level security|accessdenied|unauthorized/i.test(
    String(result?.message||'')+' '+String(result?.error||'')+' '+String(result?.code||'')
   ))throw Error('document_logo_access_denied');
   throw Error('document_logo_upload_failed');
  }
  return path;
 }
 async function documentLogoUrl(path){
  if(typeof path!=='string'||!/^([0-9a-f-]{36})\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(path))
   throw Error('document_logo_path');
  const result=await call('/storage/v1/object/sign/pronto-document-logos/'+path,{
   method:'POST',payload:{expiresIn:300}
  });
  const signed=result?.signedURL||result?.signedUrl;
  if(typeof signed!=='string')throw Error('document_logo_url');
  const normal=signed.startsWith('/object/sign/pronto-document-logos/')?'/storage/v1'+signed:signed;
  const u=new URL(normal,apiURL.origin);
  if(u.origin!==apiURL.origin||!u.pathname.startsWith('/storage/v1/object/sign/pronto-document-logos/'+path))
   throw Error('document_logo_url');
  return u.href;
 }
 async function merchantBranches(businessId,businessType){
  if(!uuid(businessId))throw Error('shop_scope');
  const fields=businessType==='restaurant'?'id,name,restaurant_service':'id,name';
  const items=await call('/rest/v1/pronto_branches?select='+fields+'&active=eq.true&business_id=eq.'+encodeURIComponent(businessId)+'&order=name.asc');
  if(!Array.isArray(items))throw Error('supabase_response');
  return items.filter(b=>uuid(b?.id)).map(b=>({id:b.id,name:String(b.name||'Filial'),
   ...(businessType==='restaurant'?{service:b.restaurant_service==='counter'?'counter':'tables'}:{})}));
 }
 async function saveRestaurantService(businessId,branchId,service){
  if(!uuid(businessId)||!uuid(branchId)||!['tables','counter'].includes(service))throw Error('restaurant_scope');
  return call('/rest/v1/rpc/pronto_set_restaurant_service',{method:'POST',payload:{p_business:businessId,p_branch:branchId,p_service:service}});
 }
 async function ownerCounterShiftSummary(businessId,branchId,from,to,page=0){
  if(!uuid(businessId)||(branchId!==null&&!uuid(branchId))||
   !/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||
   !Number.isSafeInteger(page)||page<0)throw Error('counter_summary_scope');
  const data=await call('/rest/v1/rpc/pronto_owner_counter_shift_summary',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_start:from,p_end:to,p_page:page}
  });
  if(!Array.isArray(data?.branches)||!Array.isArray(data.rows)||
   !Number.isSafeInteger(data.total)||data.total<0||data.page!==page||
   !Number.isSafeInteger(data.page_size)||data.page_size<1||!data.sales_without_shift)
   throw Error('counter_summary_invalid_response');
  return data;
 }
 async function restaurantReports(businessId,branchId,from,to,{signal}={}){
  if(!uuid(businessId)||!uuid(branchId)||!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to)throw Error('restaurant_report_scope');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId)||sessionLocked)throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_restaurant_reports',{method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_start:from,p_end:to}});
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)throw Error('restaurant_report_context');
  if(result?.business_id!==businessId||result?.branch_id!==branchId||result?.start!==from||result?.end!==to)throw Error('restaurant_report_response');
  return result;
 }
 async function reportsSnapshot(businessId,branchId,from,to){
  if(!uuid(businessId)||(branchId!==null&&!uuid(branchId))||!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||''))throw Error('reports_scope');
  return normalizeReports(await call('/rest/v1/rpc/pronto_reports_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_start:from,p_end:to}
  }));
 }
 async function prontoAI(payload){
  if(!payload||!uuid(payload.business_id)||!uuid(payload.branch_id)||
     !/^\d{4}-\d{2}-\d{2}$/.test(payload.from||'')||
     !/^\d{4}-\d{2}-\d{2}$/.test(payload.to||'')||
     typeof payload.question!=='string'||payload.question.trim().length<2||payload.question.length>1200)
   throw Error('pronto_ai_invalid_request');
  return call('/functions/v1/pronto-ai-assistant',{method:'POST',payload});
 }
 async function medicineUpsert(data){
  if(!data||!uuid(data.business_id)||!uuid(data.product_id))throw Error('medicine_scope');
  return call('/rest/v1/rpc/pronto_medicine_upsert',{method:'POST',payload:{p_data:data}});
 }
 async function medicineDetails(businessId){
  if(!uuid(businessId))throw Error('medicine_scope');
  const result=await call('/rest/v1/pronto_medicine_details?select=product_id,active_ingredient,strength,dosage_form,presentation,manufacturer,requires_prescription&business_id=eq.'+businessId);
  if(!Array.isArray(result))throw Error('supabase_response');
  return result;
 }
 async function createProductWithPhoto(data,file,medicine=null){
  if(!data||typeof data!=='object'||!file||typeof file.size!=='number'||
   file.size<1||file.size>3145728||
   !['image/jpeg','image/png','image/webp'].includes(file.type))
   throw Error('photo_invalid');
  const created=await call('/rest/v1/rpc/pronto_product_create_pending_photo',{
   method:'POST',payload:{p_data:data}
  });
  if(!uuid(created?.product_id)||typeof created.code!=='string')throw Error('product_creation_unconfirmed');
  if(medicine){
   try{await medicineUpsert({business_id:data.business_id,product_id:created.product_id,...medicine});}
   catch{throw Error('medicine_details_pending:'+created.code);}
  }
  let attached;
  try{
   attached=await uploadProductPhoto({businessId:data.business_id,branchId:data.branch_id,
    productId:created.product_id,expectedRevision:0,file});
  }catch{
   // The new product remains inactive and may be completed in Inventory.
   throw Error('product_photo_pending:'+created.code);
  }
  return {...created,revision:Number(attached.revision)};
 }
 async function uploadProductPhoto({businessId,branchId,productId,expectedRevision,file}){
  if(sessionLocked)throw Error('pin_screen_locked');
  if(!session)throw Error('supabase_unauthorized');
  if(!uuid(businessId)||!uuid(branchId)||!uuid(productId)||!Number.isInteger(expectedRevision)
   ||expectedRevision<0||!file||typeof file.size!=='number'||file.size<1||file.size>3145728)
   throw Error('photo_invalid');
  const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
  const ext=types[file.type];if(!ext)throw Error('photo_mime');
  await ensureFresh();
  const path=[businessId,branchId,productId,crypto.randomUUID()+'.'+ext].join('/');
  const response=await fetchImpl(apiURL.origin+'/storage/v1/object/pronto-product-photos/'+path,{
   method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,
    'Content-Type':file.type,'x-upsert':'false'},
   cache:'no-store',credentials:'omit',redirect:'error',body:file
  });
  if(!response.ok)throw Error('photo_upload_failed');
  // The DB verifies the uploaded object really belongs to the current business and product.
  return call('/rest/v1/rpc/pronto_product_attach_and_activate',{method:'POST',
   payload:{p_data:{business_id:businessId,branch_id:branchId,product_id:productId,
    photo_path:path,expected_revision:expectedRevision}}});
 }
 async function productPhotoUrl(path){
  if(typeof path!=='string'||path.length>240||
   !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(path))
   throw Error('photo_path');
  const result=await call('/storage/v1/object/sign/pronto-product-photos/'+path,{
   method:'POST',payload:{expiresIn:300}
  });
  const signed=result?.signedURL||result?.signedUrl;
  if(typeof signed!=='string')throw Error('photo_url_invalid');
  const normal=signed.startsWith('/object/sign/pronto-product-photos/')?'/storage/v1'+signed:signed;
  const u=new URL(normal,apiURL.origin);
  if(u.origin!==apiURL.origin||
   !u.pathname.startsWith('/storage/v1/object/sign/pronto-product-photos/'+path))
   throw Error('photo_url_invalid');
  return u.href;
 }
 async function stockConferenceSnapshot(businessId,branchId,from,to){
  if(!uuid(businessId)||!uuid(branchId)||
   !/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)
   throw Error('stock_conference_scope');
  const response=await call('/rest/v1/rpc/pronto_stock_conference_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_start:from,p_end:to}
  });
  return normalizeStockConference(response);
 }
 async function inventorySnapshot(businessId,branchId,businessType='general'){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const result=await call('/rest/v1/rpc/pronto_inventory_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  const [products,details]=await Promise.all([
   withFractionSettings(result.products,businessId,branchId),
   businessType==='pharmacy'?medicineDetails(businessId):Promise.resolve([])
  ]);
  const byProduct=new Map(details.map(item=>[item.product_id,item]));
  return normalizeInventorySnapshot({...result,products:products.map(p=>({...p,medicine:byProduct.get(p.id)||null}))});
 }
 async function productFractionSettings(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const result=await call('/rest/v1/rpc/pronto_product_fraction',{
   method:'POST',payload:{p_action:'list',p_data:{business_id:businessId,branch_id:branchId}}
  });
  if(!Array.isArray(result?.products))throw Error('supabase_response');
  return result.products;
 }
 async function withFractionSettings(products,businessId,branchId){
  let settings;
  try{settings=await productFractionSettings(businessId,branchId);}
  catch(error){
   // Old deployments remain usable until the additive migration is applied.
   if(error.message!=='supabase_request_failed')throw error;
   return products;
  }
  const allowed=new Map(settings.map(s=>[s.id,s.allow_fractional===true]));
  return products.map(p=>allowed.has(p.id)?{...p,allow_fractional:allowed.get(p.id)}:p);
 }
 async function productFractionUpdate({businessId,branchId,productId,allowFractional,expectedRevision}){
  if(!uuid(businessId)||!uuid(branchId)||!uuid(productId)||typeof allowFractional!=='boolean'||
   !Number.isInteger(expectedRevision)||expectedRevision<0)throw Error('fraction_setting_invalid');
  return call('/rest/v1/rpc/pronto_product_fraction',{
   method:'POST',payload:{p_action:'set',p_data:{business_id:businessId,branch_id:branchId,
    product_id:productId,expected_revision:expectedRevision,allow_fractional:allowFractional}}
  });
 }
 async function catalogLifecycle({businessId,branchId,kind,action,recordId,expectedRevision=null}={}){
  if(![businessId,branchId,recordId].every(uuid)||
   !['product','supplier','customer'].includes(kind)||
   !['archive','restore','delete'].includes(action)||
   (kind==='product'&&(!Number.isInteger(expectedRevision)||expectedRevision<0)))
   throw Error('catalog_invalid_request');
  if(sessionLocked)throw Error('pin_screen_locked');
  return call('/rest/v1/rpc/pronto_catalog_lifecycle',{
   method:'POST',payload:{p_business_id:businessId,p_branch_id:branchId,p_kind:kind,
    p_action:action,p_record_id:recordId,p_expected_revision:kind==='product'?expectedRevision:null}
  });
 }
 async function inventoryAction(action,data){
  if(!['product_update','inventory_adjust','inventory_count'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('inventory_action_invalid');
  return call('/rest/v1/rpc/pronto_inventory_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
 }
 async function returnSnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const value=await call('/rest/v1/rpc/pronto_return_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  return normalizeReturnSnapshot(value);
 }
 async function returnAction(action,data){
  if(action!=='return_confirm'||!data||typeof data!=='object'||Array.isArray(data))throw Error('return_action_invalid');
  return call('/rest/v1/rpc/pronto_return_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
 }
 async function holdList(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const rows=await call('/rest/v1/rpc/pronto_hold_list',{method:'POST',
   payload:{p_business:businessId,p_branch:branchId}});
  if(!Array.isArray(rows))throw Error('supabase_response');
  return rows.filter(x=>uuid(x?.id)&&Array.isArray(x.cart)).map(x=>({
   id:x.id,cart:x.cart,customerId:x.customer_id,operatorId:x.operator_id,createdAt:x.created_at
  }));
 }
 async function holdAction(action,data){
  if(!['hold_save','hold_delete','cash_move'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))
   throw Error('hold_action_invalid');
  return call('/rest/v1/rpc/pronto_hold_action',{method:'POST',
   payload:{p_action:action,p_data:data}});
 }
 async function financeSnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const data=await call('/rest/v1/rpc/pronto_finance_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  return normalizeFinanceSnapshot(data);
 }
 async function financeAction(action,data){
  if(!['supplier_save','purchase_receive','purchase_payment','expense_add','expense_schedule_save'].includes(action))throw Error('finance_action_invalid');
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('finance_action_invalid');
  return call('/rest/v1/rpc/pronto_finance_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
 }
 async function fiscalReferenceXML(businessId,month){
  if(!uuid(businessId)||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month))throw Error('fiscal_xml_scope');
  const r=await call('/rest/v1/rpc/pronto_fiscal_experimental_xml',{method:'POST',payload:{p_business:businessId,p_month:month}});
  if(r?.business_id!==businessId||r.kind!=='experimental_fiscal_xml'||r.from!==month||r.official_saft!==false||r.submission_allowed!==false||r.reference_version!=='1.04_01'||r.namespace!=='urn:pronto-pos:experimental:audit:mz:1'||typeof r.xml_text!=='string')throw Error('fiscal_xml_response');
  return r;
 }
 async function fiscalInterchangeSource(businessId,month){
  if(!uuid(businessId)||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month))throw Error('fiscal_source_scope');
  const r=await call('/rest/v1/rpc/pronto_fiscal_interchange_source',{method:'POST',payload:{p_business:businessId,p_month:month}});
  if(r?.business_id!==businessId||r.kind!=='internal_fiscal_source'||r.from!==month||r.official_saft!==false||r.submission_allowed!==false||typeof r.payload_text!=='string')throw Error('fiscal_source_response');
  return r;
 }
 async function fiscalMonthlyMaps(businessId,month){
  if(!uuid(businessId)||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month))throw Error('fiscal_maps_scope');
  const r=await call('/rest/v1/rpc/pronto_fiscal_monthly_maps',{method:'POST',payload:{p_business:businessId,p_month:month}});
  if(r?.business_id!==businessId||r.kind!=='monthly_fiscal_maps'||r.from!==month||!Array.isArray(r.sales)||!Array.isArray(r.inputs)||!Number.isSafeInteger(r.sales_count)||!Number.isSafeInteger(r.input_count)||r.sales.length!==Math.min(r.sales_count,2000)||r.inputs.length!==Math.min(r.input_count,2000))throw Error('fiscal_maps_response');
  return r;
 }
 async function fiscalInvoiceRegister(businessId,f){
  if(!uuid(businessId)||!/^\d{4}-\d{2}-\d{2}$/.test(f?.from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(f?.to||'')||!['all','FT','FR','corrections','NC','ND','RC'].includes(f.type)||(f.branch&&!uuid(f.branch))||(f.series&&!uuid(f.series)))throw Error('invoice_register_scope');
  const correction=['corrections','NC','ND','RC'].includes(f.type),type=f.type==='corrections'?'all':f.type;
  const reconcile=!correction&&f.status!==undefined;
  if(reconcile&&!['all','unpaid','partial','paid','zero','review','full_credit'].includes(f.status))throw Error('invoice_register_scope');
  const r=await call('/rest/v1/rpc/'+(correction?'pronto_fiscal_correction_register':reconcile?'pronto_fiscal_invoice_settlement_register':'pronto_fiscal_invoice_register'),{method:'POST',payload:{p_business:businessId,p_from:f.from,p_to:f.to,p_branch:f.branch||null,p_series:f.series||null,p_type:type,...(reconcile?{p_status:f.status}:{})}});
  if(reconcile&&(r?.settlement_version!==1||r.as_of!==f.to||r.settlement_filter!==f.status))throw Error('invoice_settlement_response');
  if(r?.business_id!==businessId||r.kind!==(correction?'correction_register':'invoice_register')||r.from!==f.from||r.to!==f.to||r.branch_id!==(f.branch||null)||r.series_id!==(f.series||null)||r.type!==type||!Array.isArray(r.rows)||!Number.isSafeInteger(r.row_count)||r.rows.length!==Math.min(r.row_count,2000))throw Error('invoice_register_response');return r;
 }
 async function fiscalExportHistory(businessId,page=0){
  if(!uuid(businessId)||!Number.isSafeInteger(page)||page<0||page>100000)throw Error('fiscal_export_scope');
  const rows=await call('/rest/v1/pronto_fiscal_export_history?select=id,business_id,actor_id,report_kind,period_from,period_to,filename,file_format,hash_scope,sha256,byte_length,recorded_at&business_id=eq.'+businessId+'&order=recorded_at.desc,id.desc&limit=51&offset='+(page*50));
  if(!Array.isArray(rows)||rows.some(r=>r.business_id!==businessId))throw Error('fiscal_export_response');
  return {businessId,page,more:rows.length>50,rows:rows.slice(0,50)};
 }
 async function recordFiscalExport(businessId,m){
  if(!uuid(businessId)||!uuid(m.request_id)||m.business_id!==businessId||!/^[a-f0-9]{64}$/.test(m.sha256||''))throw Error('fiscal_export_scope');
  const r=await call('/rest/v1/rpc/pronto_fiscal_record_export',{method:'POST',payload:{p_business:businessId,p_request:m.request_id,p_kind:m.kind,p_from:m.from,p_to:m.to,p_filename:m.filename,p_format:m.filename.split('.').pop(),p_scope:m.hash_scope,p_hash:m.sha256,p_size:m.byte_length}});
  if(!uuid(r?.id)||r.business_id!==businessId||r.request_id!==m.request_id||r.sha256!==m.sha256||r.hash_scope!==m.hash_scope||r.filename!==m.filename)throw Error('fiscal_export_response');
  return r;
 }
 async function fiscalRuleHistory(businessId,page=0){
  if(!uuid(businessId)||!Number.isSafeInteger(page)||page<0||page>100000)throw Error('fiscal_history_scope');
  const rows=await call('/rest/v1/pronto_fiscal_rule_history?select=id,scope,record_key,action,before_state,after_state,actor_id,changed_at&business_id=eq.'+businessId+'&order=changed_at.desc,id.desc&limit=51&offset='+(page*50));
  if(!Array.isArray(rows))throw Error('fiscal_history_response');
  return {businessId,page,more:rows.length>50,rows:rows.slice(0,50)};
 }
 async function adminFiscalControl(page=0,filter={}){
  if(!Number.isSafeInteger(page)||page<0||page>100000||!['','FT','FR','RC','NC','ND'].includes(filter.type||'')||!['','draft','active','closed'].includes(filter.status||''))throw Error('fiscal_control_invalid_filter');
  const r=normalizeFiscalControl(await call('/rest/v1/rpc/pronto_admin_fiscal_control_snapshot',{method:'POST',payload:{p_page:page,p_type:filter.type||null,p_status:filter.status||null}}));
  if(r.page!==page)throw Error('fiscal_control_response_invalid');return r;
 }
 async function adminFiscalSeriesAction(payload){
  const rev=await call('/rest/v1/rpc/pronto_admin_fiscal_series_action',{method:'POST',payload});
  if(!Number.isSafeInteger(rev)||rev<1)throw Error('fiscal_control_response_invalid');return rev;
 }
 async function adminFiscalModelReview(payload){
  const rev=await call('/rest/v1/rpc/pronto_admin_fiscal_model_review',{method:'POST',payload});
  if(!Number.isSafeInteger(rev)||rev<=payload.p_expected)throw Error('fiscal_control_response_invalid');return rev;
 }
 async function adminPGCCatalog(){
  return normalizePGCCatalog(await call('/rest/v1/rpc/pronto_admin_pgc_catalog_snapshot',{method:'POST',payload:{}}));
 }
 async function recordPGCReview(payload){
  const r=await call('/rest/v1/rpc/pronto_admin_pgc_catalog_review',{method:'POST',payload});
  if(!Number.isSafeInteger(r)||r<=payload.p_expected)throw Error('pgc_catalog_response_invalid');return r;
 }
 async function vatCatalog(admin=false){
  return normalizeVATCatalog(await call('/rest/v1/rpc/pronto_vat_catalog_read',{method:'POST',payload:{p_admin:admin===true}}));
 }
 async function scheduleVATCatalog(payload){
  const rev=await call('/rest/v1/rpc/pronto_vat_catalog_schedule',{method:'POST',payload});
  if(!Number.isSafeInteger(rev)||rev<=payload.p_expected)throw Error('vat_catalog_response_invalid');return rev;
 }
 async function fiscalSnapshot(businessId){
  if(!uuid(businessId))throw Error('shop_scope');
  const [settings,rules,catalog]=await Promise.all([
   call('/rest/v1/pronto_fiscal_settings?select=tax_regime,prices_include_vat,effective_from,default_rate_bps&business_id=eq.'+businessId),
   call('/rest/v1/pronto_fiscal_category_rules?select=category,treatment,rate_bps,exemption_reason&business_id=eq.'+businessId+'&order=category'),vatCatalog()
  ]);
  if(!Array.isArray(settings)||!Array.isArray(rules))throw Error('fiscal_response');
  return {catalog,settings:settings[0]?{taxRegime:settings[0].tax_regime,pricesIncludeVat:settings[0].prices_include_vat===true,effectiveFrom:settings[0].effective_from,defaultRateBps:Number(settings[0].default_rate_bps)||0}:null,rules:rules.map(r=>({category:r.category,treatment:r.treatment,rateBps:Number(r.rate_bps)||0,exemptionReason:r.exemption_reason||''}))};
 }
 async function fiscalSeriesSnapshot(businessId){
  if(!uuid(businessId))throw Error('fiscal_scope');
  const rows=await call('/rest/v1/pronto_fiscal_series?select=id,branch_id,document_type,series_code,fiscal_year,last_number,status,closed_at&business_id=eq.'+businessId+'&order=fiscal_year.desc,document_type,series_code');
  if(!Array.isArray(rows))throw Error('fiscal_series_response');
  return rows;
 }
 async function manageFiscalSeries(businessId,data){
  if(!uuid(businessId)||!data||!['create','activate','close'].includes(data.action))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_series_manage',{method:'POST',payload:{p_data:{...data,business_id:businessId}}});
 }
 async function vatPeriods(businessId){
  if(!uuid(businessId))throw Error('vat_scope');
  const rows=await call('/rest/v1/pronto_gl_vat_periods?select=id,month,prior_credit_cents,payable_cents,credit_cents,closing_entry_id,closed_at&business_id=eq.'+businessId+'&order=month.desc&limit=24');
  if(!Array.isArray(rows))throw Error('vat_period_response');return rows;
 }
 async function closeVATPeriod(businessId,month,reference){
  if(!uuid(businessId)||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month))throw Error('vat_scope');
  return call('/rest/v1/rpc/pronto_gl_vat_close',{method:'POST',payload:{p_business:businessId,p_month:month,p_prior_filing:reference||null,p_confirm:true}});
 }
 async function vatAssessment(businessId,filter){
  if(!uuid(businessId)||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(filter?.month||''))throw Error('vat_report_scope');
  const a=filter.adjustment, payload={p_business:businessId,p_month:filter.month};
  if(a){for(const k of ['prior','imports','increase','decrease'])if(!Number.isSafeInteger(a[k])||a[k]<0||a[k]>999999999999999)throw Error('vat_adjustment_invalid');
   Object.assign(payload,{p_prior_credit:a.prior,p_import_deduction:a.imports,p_increase:a.increase,p_decrease:a.decrease,p_reference:a.reference});}
  const r=await call('/rest/v1/rpc/'+(a?'pronto_gl_vat_preview_adjustment':'pronto_gl_vat_assessment'),{method:'POST',payload});
  if(r?.business_id!==businessId||r.kind!=='vat_assessment'||r.from!==filter.month||r.complete!==true||r.official_submission!==false||Boolean(r.adjustment_preview)!==Boolean(a))throw Error('vat_report_response');
  return r;
 }
 async function glReport(businessId,{kind,from,to,branch=null,account=null,includeZero=false}){
  if(!uuid(businessId)||!['journal','ledger','trial_balance'].includes(kind)||!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||(branch!==null&&!uuid(branch))||(account!==null&&!/^[1-8](\.\d{1,5}){0,6}$/.test(account)))throw Error('gl_report_scope');
  if(kind==='trial_balance'){
   const r=await call('/rest/v1/rpc/pronto_gl_trial_balance',{method:'POST',payload:{p_business:businessId,p_from:from,p_to:to,p_branch:branch,p_include_zero:includeZero===true}});
   if(r?.business_id!==businessId||r.kind!==kind||r.from!==from||r.to!==to||r.branch_id!==branch||r.include_zero!==(includeZero===true)||r.complete!==true||!Number.isSafeInteger(r.row_count)||!Array.isArray(r.rows)||r.rows.length!==r.row_count||!r.totals)throw Error('gl_trial_response');
   return r;
  }
  const r=await call('/rest/v1/rpc/pronto_gl_report',{method:'POST',payload:{p_business:businessId,p_kind:kind,p_from:from,p_to:to,p_branch:branch,p_account:account}});
  if(r?.business_id!==businessId||r.kind!==kind||r.from!==from||r.to!==to||!Array.isArray(r.rows)||!Number.isSafeInteger(r.row_count)||r.rows.length!==Math.min(r.row_count,2000))throw Error('gl_report_response');
  return r;
 }
 async function glSnapshot(businessId){
  if(!uuid(businessId))throw Error('gl_scope');
  const [config,entries]=await Promise.all([
   call('/rest/v1/pronto_gl_posting_config?select=*&business_id=eq.'+businessId+'&limit=1'),
   call('/rest/v1/pronto_gl_entries?select=id,source_kind,description,entry_date,debit_cents,credit_cents&business_id=eq.'+businessId+'&order=posted_at.desc&limit=50')
  ]);
  if(!Array.isArray(config)||!Array.isArray(entries))throw Error('gl_response');
  return {businessId,config:config[0]||null,entries};
 }
 async function saveGLConfig(businessId,data){
  if(!uuid(businessId)||!data)throw Error('gl_scope');
  return call('/rest/v1/rpc/pronto_gl_config_save',{method:'POST',payload:{p_business:businessId,p_revenue:data.revenue,p_cash:data.cash,p_bank:data.bank,p_mpesa:data.mpesa,p_emola:data.emola,p_enabled:data.enabled}});
 }
 async function postGLSource(businessId,kind,source,account,cost,evidence){
  if(!uuid(businessId)||!uuid(source)||!['fiscal','purchase','purchase_payment','expense','expense_reversal','inventory_cost','customer_refund'].includes(kind))throw Error('gl_scope');
  return kind==='fiscal'?call('/rest/v1/rpc/pronto_gl_post_document',{method:'POST',payload:{p_business:businessId,p_document:source}}):call('/rest/v1/rpc/pronto_gl_post_operation',{method:'POST',payload:{p_business:businessId,p_kind:kind,p_source:source,p_account:account||null,p_cost:cost||null,p_evidence:evidence||null}});
 }
 async function pgcSnapshot(businessId){
  if(!uuid(businessId))throw Error('pgc_scope');
  const [plans,accounts]=await Promise.all([
   call('/rest/v1/pronto_accounting_plans?select=business_id,template_version,regime,created_at&business_id=eq.'+businessId+'&limit=1'),
   call('/rest/v1/pronto_gl_accounts?select=code,name,parent_code,official,postable,active&business_id=eq.'+businessId+'&order=code&limit=1000')
  ]);
  if(!Array.isArray(plans)||!Array.isArray(accounts))throw Error('pgc_response');
  return {businessId,plan:plans[0]||null,accounts,possiblyTruncated:accounts.length===1000};
 }
 async function initializePGC(businessId,regime){
  if(!uuid(businessId)||regime!=='PGC-PE')throw Error('pgc_scope');
  return call('/rest/v1/rpc/pronto_pgc_initialize',{method:'POST',payload:{p_business:businessId,p_regime:regime}});
 }
 async function addPGCSubaccount(businessId,parent,name){
  if(!uuid(businessId)||typeof parent!=='string'||typeof name!=='string')throw Error('pgc_scope');
  return call('/rest/v1/rpc/pronto_pgc_subaccount',{method:'POST',payload:{p_business:businessId,p_parent:parent,p_name:name}});
 }
 async function fiscalWorkbench(businessId){
  if(!uuid(businessId))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_workbench',{method:'POST',payload:{p_business:businessId}});
 }
 async function fiscalSaleIdentity(businessId,saleId){
  if(!uuid(businessId)||!uuid(saleId))throw Error('fiscal_scope');
  const rows=await call('/rest/v1/pronto_fiscal_sale_identity?select=customer_name,customer_nuit,customer_address,state_purchase,state_payment_nib,zero_tax_reason&business_id=eq.'+businessId+'&sale_id=eq.'+saleId+'&limit=1');
  if(!Array.isArray(rows))throw Error('fiscal_customer_identity_required');
  return rows[0]||null;
 }
 async function saveFiscalSaleIdentity(businessId,saleId,data){
  if(!uuid(businessId)||!uuid(saleId)||!data)throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_sale_identity_save',{method:'POST',payload:{p_business:businessId,p_sale:saleId,p_name:data.name,p_nuit:data.nuit,p_address:data.address,p_state:data.statePurchase,p_nib:data.nib,p_reason:data.zeroTaxReason}});
 }
 async function fiscalDocumentPreview(businessId,type,sourceId){
  if(!uuid(businessId)||!uuid(sourceId)||!['FT','FR','RC'].includes(type))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_document_preview',{method:'POST',payload:{p_business:businessId,p_type:type,p_sale:type==='RC'?null:sourceId,p_payment:type==='RC'?sourceId:null}});
 }
 async function issueFiscalDocument(businessId,type,sourceId,seriesId){
  if(!uuid(businessId)||!uuid(sourceId)||!uuid(seriesId)||!['FT','FR','RC'].includes(type))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_document_issue',{method:'POST',payload:{p_business:businessId,p_type:type,p_sale:type==='RC'?null:sourceId,p_payment:type==='RC'?sourceId:null,p_series:seriesId,p_key:sourceId}});
 }
 async function fiscalNotePreview(businessId,type,originalId,reason,adjustments){
  if(!uuid(businessId)||!uuid(originalId)||!['NC','ND'].includes(type)||!Array.isArray(adjustments))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_note_preview',{method:'POST',payload:{p_business:businessId,p_type:type,p_original:originalId,p_reason:reason,p_adjustments:adjustments}});
 }
 async function fiscalNoteIssue(businessId,type,originalId,reason,adjustments,seriesId,key){
  if(!uuid(businessId)||!uuid(originalId)||!uuid(seriesId)||!uuid(key)||!['NC','ND'].includes(type)||!Array.isArray(adjustments))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_note_issue',{method:'POST',payload:{p_business:businessId,p_type:type,p_original:originalId,p_reason:reason,p_adjustments:adjustments,p_series:seriesId,p_key:key}});
 }
 async function fiscalIssuedDocument(businessId,documentId){
  if(!uuid(businessId)||!uuid(documentId))throw Error('fiscal_scope');
  const rows=await call('/rest/v1/pronto_issued_fiscal_documents?select=*&business_id=eq.'+businessId+'&id=eq.'+documentId+'&limit=1');
  if(!Array.isArray(rows)||rows.length!==1)throw Error('fiscal_document_unavailable');
  return rows[0];
 }
 async function saveFiscalSettings(businessId,data){
  if(!uuid(businessId)||!data||typeof data!=='object'||Array.isArray(data))throw Error('fiscal_scope');
  return call('/rest/v1/rpc/pronto_fiscal_settings_save',{method:'POST',payload:{p_data:{business_id:businessId,...data}}});
 }
 async function creditSnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const data=await call('/rest/v1/rpc/pronto_credit_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  return normalizeCreditSnapshot(data);
 }
 async function merchantSnapshot(businessId,branchId,businessType='general',{signal}={}){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shop_scope');
  const payload={p_business:businessId,p_branch:branchId};
  const result=await call('/rest/v1/rpc/pronto_merchant_snapshot',{method:'POST',payload,signal});
  const [products,details,lots]=await Promise.all([
   withFractionSettings(result.products,businessId,branchId),
   businessType==='pharmacy'?medicineDetails(businessId):Promise.resolve([]),
   businessType==='pharmacy'&&['owner','manager','cashier'].includes(result.role)?
    call('/rest/v1/rpc/pronto_pharmacy_sale_lots',{method:'POST',payload,signal}):null
  ]);
  const byLot=lots&&new Map(lots.map(row=>[row.product_id,row]));
  const rx=new Map(details.map(d=>[d.product_id,d]));
  return normalizeMerchantSnapshot({...result,products:products.map(p=>({...p,medicine:rx.get(p.id),sale_lot:byLot?byLot.get(p.id)||null:undefined,requires_prescription:rx.get(p.id)?.requires_prescription===true}))});
 }
 async function ownerFiscalJournal(businessId,before=null){
  if(!uuid(businessId)||(before!==null&&(!Number.isSafeInteger(before)||before<1)))throw Error('fiscal_journal_scope');
  return call('/rest/v1/rpc/pronto_owner_fiscal_journal',{method:'POST',payload:{p_business:businessId,p_before:before}});
 }
 async function ownerAuditChainCheck(businessId){
  if(!uuid(businessId))throw Error('audit_chain_scope');
  const r=await call('/rest/v1/rpc/pronto_owner_audit_chain_check',{method:'POST',payload:{p_business:businessId}});
  if(r?.business_id!==businessId||r.algorithm!=='SHA-256'||r.version!==1||typeof r.valid!=='boolean'||typeof r.head_matches!=='boolean'||!/^[0-9a-f]{64}$/.test(r.last_hash||'')||!['event_count','sealed_count','legacy_count','unsealed_count','invalid_count','last_sequence'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||typeof r.checked_at!=='string')throw Error('audit_chain_response');
  if(r.valid!==(r.head_matches&&r.invalid_count===0&&r.unsealed_count===0&&r.event_count===r.sealed_count)||r.legacy_count>r.sealed_count||r.invalid_count>r.sealed_count)throw Error('audit_chain_response');
  return r;
 }
 async function ownerAuditSnapshot(businessId,page=0){
  if(!uuid(businessId)||!Number.isInteger(page)||page<0||page>100)throw Error('audit_scope');
  const value=await call('/rest/v1/rpc/pronto_owner_audit_snapshot',{
   method:'POST',payload:{p_business:businessId,p_page:page,p_limit:50}
  });
  return normalizeAuditSnapshot(value);
 }
 async function ownerSuspendedCash(businessId){
  if(!uuid(businessId))throw Error('cash_scope');
  const value=await call('/rest/v1/rpc/pronto_owner_suspended_cash_snapshot',{
   method:'POST',payload:{p_business:businessId}
  });
  return normalizeSuspendedCash(value);
 }
 async function ownerCloseSuspendedCash(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||!uuid(data.business_id)||!uuid(data.session_id))throw Error('cash_scope');
  if(!Number.isSafeInteger(data.counted_cash_cents)||data.counted_cash_cents<0||
   data.counted_cash_cents>999999999999||typeof data.reason!=='string'||
   data.reason.trim().length<12||data.reason.trim().length>250)
   throw Error('cash_reconciliation_invalid');
  const result=await call('/rest/v1/rpc/pronto_owner_suspended_cash_close',{
   method:'POST',payload:{p_data:data}
  });
  if(!result||result.session_id!==data.session_id||
   typeof result.duplicate!=='boolean'||
   ![result.expected_cents,result.counted_cents,result.difference_cents].every(Number.isSafeInteger)||
   result.counted_cents!==data.counted_cash_cents||
   result.expected_cents+result.difference_cents!==result.counted_cents)
   throw Error('cash_reconciliation_response_invalid');
  return result;
 }
 async function myAccessStatus(businessId=null){
  if(businessId!==null&&!uuid(businessId))throw Error('shop_scope');
  const data=await call('/rest/v1/rpc/pronto_my_access_status',{
   method:'POST',payload:{p_business:businessId}
  });
  if(!data||typeof data.allowed!=='boolean'||typeof data.reason!=='string')
   throw Error('staff_access_response_invalid');
  return data;
 }
 async function ownerStaffAccessAction(action,data){
  if(!['mode','schedule'].includes(action)||!data||typeof data!=='object'||Array.isArray(data)
    ||!uuid(data.business_id)||!uuid(data.user_id))throw Error('staff_access_invalid');
  return call('/rest/v1/rpc/pronto_owner_staff_access_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
 }
 async function ownerStaffSnapshot(businessId){
  if(!uuid(businessId))throw Error('shop_scope');
  const result=await call('/rest/v1/rpc/pronto_owner_staff_snapshot',{
   method:'POST',payload:{p_business:businessId}
  });
  return normalizeStaffSnapshot(result);
 }
 async function ownerSetStaffBranches(businessId,userId,branchIds){
  if(!uuid(businessId)||!uuid(userId)||
   (branchIds!==null&&(!Array.isArray(branchIds)||!branchIds.length||branchIds.length>500||!branchIds.every(uuid)||new Set(branchIds).size!==branchIds.length)))
   throw Error('invalid_staff_branches');
  const result=await call('/rest/v1/rpc/pronto_owner_set_staff_branches',{
   method:'POST',payload:{p_business:businessId,p_user:userId,p_branches:branchIds}
  });
  if(result?.user_id!==userId||(branchIds===null?result.branch_ids!==null:
   !Array.isArray(result.branch_ids)||result.branch_ids.length!==branchIds.length||
   !branchIds.every(id=>result.branch_ids.includes(id))))throw Error('staff_branches_response_invalid');
  return result;
 }
 async function ownerStaffAction(action,data){
  if(!['role_change','suspend','reactivate'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data))throw Error('staff_action_invalid');
  return call('/rest/v1/rpc/pronto_owner_staff_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
 }
 async function operationsDashboard(businessId,{branchId,from,to,category},cursor=null){
  const date=/^\d{4}-\d{2}-\d{2}$/;
  if(!uuid(businessId)||(branchId!==null&&!uuid(branchId))||!date.test(from)||!date.test(to)||
   !['all','sales','cash','stock','finance','restaurant'].includes(category)||
   (cursor&&(!Number.isFinite(Date.parse(cursor.at))||typeof cursor.key!=='string')))throw Error('operations_invalid_filter');
  const result=await call('/rest/v1/rpc/pronto_operations_dashboard',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_start:from,p_end:to,p_category:category,
    p_before_at:cursor?.at??null,p_before_key:cursor?.key??null}
  });
  if(!Array.isArray(result?.branches)||!Array.isArray(result.events)||typeof result.has_more!=='boolean'||
   !Number.isFinite(Date.parse(result.as_of))||!result.pending||
   result.events.some(event=>!uuid(event.id)||typeof event.key!=='string'||!Number.isFinite(Date.parse(event.at))))
   throw Error('operations_response_invalid');
  return result;
 }
 async function kitchenQueue(businessId,branchId,cursor=null,today=false){
  if(!uuid(businessId)||(branchId!==null&&!uuid(branchId))||
   (cursor!==null&&(!uuid(cursor.id)||!Number.isFinite(Date.parse(cursor.time)))))throw Error('kitchen_scope');
  const result=await call(today?'/rest/v1/rpc/pronto_kitchen_today':'/rest/v1/rpc/pronto_kitchen_queue',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_after_time:cursor?.time??null,p_after_id:cursor?.id??null}
  });
  if(!Array.isArray(result?.branches)||!Array.isArray(result.orders)||typeof result.has_more!=='boolean'||
   (today&&(!result.date||!Number.isSafeInteger(result.counts?.total))))
   throw Error('kitchen_invalid_response');
  return result;
 }
 async function kitchenEtaQueue(businessId,branchId,cursor=null,today=false){
  if(today)return kitchenQueue(businessId,branchId,cursor,true);
  const validCursor=value=>value&&uuid(value.id)&&Number.isFinite(Date.parse(value.time))&&
   Number.isInteger(value.priority)&&value.priority>=-10&&value.priority<=10&&
   ['queued','preparing'].includes(value.state)&&(value.state!=='preparing'||value.priority===0);
  if(!uuid(businessId)||(branchId!==null&&!uuid(branchId))||(cursor!==null&&!validCursor(cursor)))throw Error('kitchen_scope');
  const result=await call('/rest/v1/rpc/pronto_kitchen_eta_queue',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_after_time:cursor?.time??null,p_after_id:cursor?.id??null,
    p_after_priority:cursor?.priority??null,p_after_state:cursor?.state??null}
  });
  if(!Array.isArray(result?.branches)||result.branches.some(branch=>!uuid(branch?.id))||!Array.isArray(result.orders)||result.orders.length>50||
   typeof result.has_more!=='boolean'||result.orders.some(order=>!uuid(order?.id)||!uuid(order.tab_id)||
    !result.branches.some(branch=>branch.id===order.branch_id)||(branchId!==null&&order.branch_id!==branchId)||
    !['queued','preparing'].includes(order.kitchen_status)||order.service_sector==='bar'))throw Error('kitchen_invalid_response');
  if(result.has_more){
   const last=result.orders.at(-1),next=result.next_cursor;
   if(result.orders.length!==50||!validCursor(next)||next.id!==last.id||Date.parse(next.time)!==Date.parse(last.added_at)||
    next.state!==last.kitchen_status||next.priority!==(last.kitchen_status==='preparing'?0:last.eta_priority))throw Error('kitchen_invalid_response');
  }else if(result.next_cursor!==null)throw Error('kitchen_invalid_response');
  return result;
 }
 async function kitchenUpdate(businessId,tabId,itemId,status){
  if(![businessId,tabId,itemId].every(uuid)||!['preparing','ready'].includes(status))throw Error('kitchen_scope');
  const result=await call('/rest/v1/rpc/pronto_kitchen_update',{
   method:'POST',payload:{p_business:businessId,p_tab:tabId,p_item:itemId,p_status:status}
  });
  if(result?.id!==itemId||result.status!==status)throw Error('kitchen_invalid_response');
  return result;
 }
 async function kitchenCancel(businessId,branchId,tabId,itemId,reason){
  if(![businessId,branchId,tabId,itemId].every(uuid)||typeof reason!=='string'||
   reason.length<3||reason.length>180)throw Error('kitchen_scope');
  const result=await call('/rest/v1/rpc/pronto_kitchen_cancel',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_tab:tabId,p_item:itemId,p_reason:reason}
  });
  if(result?.id!==itemId)throw Error('kitchen_invalid_response');
  return result;
 }
 async function comandaBranches(businessId){
  if(!uuid(businessId))throw Error('restaurant_scope');
  const result=await call('/rest/v1/rpc/pronto_comanda_branches',{method:'POST',payload:{p_business:businessId}});
  if(!Array.isArray(result)||result.some(b=>!uuid(b?.id)))throw Error('restaurant_invalid_response');
  return result;
 }
 async function adminRestaurantPremium(){
  const result=await call('/rest/v1/rpc/pronto_admin_restaurant_premium',{method:'POST',payload:{}});
  if(!Array.isArray(result?.branches)||!Array.isArray(result?.history))throw Error('supabase_response');
  return result;
 }
 async function adminSetRestaurantPremium(input){
  return call('/rest/v1/rpc/pronto_admin_set_restaurant_premium',{method:'POST',payload:input});
 }
 async function restaurantMenu(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restaurant_scope');
  return call('/rest/v1/rpc/pronto_restaurant_menu',{method:'POST',payload:{p_business:businessId,p_branch:branchId}});
 }
 async function saveRestaurantMenu(businessId,branchId,revision,action,content){
  if(!uuid(businessId)||!uuid(branchId)||!Number.isInteger(revision)||!['save','publish','unpublish'].includes(action))throw Error('menu_invalid');
  return call('/rest/v1/rpc/pronto_restaurant_menu_save',{method:'POST',payload:{p_business:businessId,p_branch:branchId,p_revision:revision,p_action:action,p_content:content}});
 }
 async function restaurantPremiumStatus(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restaurant_scope');
  return call('/rest/v1/rpc/pronto_restaurant_premium_status',{method:'POST',payload:{p_business:businessId,p_branch:branchId}});
 }
 async function restaurantSnapshot(businessId,branchId,{signal}={}){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restaurant_scope');
  const result=await call('/rest/v1/rpc/pronto_restaurant_snapshot',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId}
  });
  if(!Array.isArray(result?.tables)||!Array.isArray(result.tabs))throw Error('restaurant_invalid_response');
  return result;
 }
 async function restaurantEta(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restaurant_scope');
  return normalizeStaffEta(await call('/rest/v1/rpc/pronto_restaurant_eta',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}}));
 }
 async function configureRestaurantEta(businessId,branchId,{sector,revision,config,reason}={}){
  if(!uuid(businessId)||!uuid(branchId)||!['kitchen','bar'].includes(sector)||!Number.isSafeInteger(revision)||revision<0||
   revision>2147483647||typeof reason!=='string'||Array.from(reason.trim()).length<3||Array.from(reason).length>180)throw Error('restaurant_eta_config');
  return normalizeStaffEta(await call('/rest/v1/rpc/pronto_restaurant_eta_configure',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_sector:sector,p_revision:revision,
    p_config:normalizeEtaConfig(config),p_reason:reason.trim()}}));
 }
 async function prioritizeRestaurantEta(businessId,branchId,{itemId,revision,priority,reason}={}){
  if(![businessId,branchId,itemId].every(uuid)||!Number.isSafeInteger(revision)||revision<1||revision>2147483647||
   !Number.isInteger(priority)||priority< -10||priority>10||typeof reason!=='string'||Array.from(reason.trim()).length<3||
   Array.from(reason).length>180)throw Error('restaurant_eta_priority');
  return normalizeStaffEta(await call('/rest/v1/rpc/pronto_restaurant_eta_priority',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_item:itemId,p_revision:revision,p_priority:priority,p_reason:reason.trim()}}));
 }
 async function restaurantTableQr(businessId,branchId,action='list',tableId=null,revision=null){
  if(!uuid(businessId)||!uuid(branchId)||!['list','ensure','enable','disable','rotate'].includes(action)||
   (tableId!==null&&!uuid(tableId))||(['enable','disable','rotate'].includes(action)&&
    (!tableId||!Number.isSafeInteger(revision)||revision<0)))throw Error('restaurant_scope');
  const result=await call('/rest/v1/rpc/pronto_restaurant_table_qr',{method:'POST',payload:{
   p_business:businessId,p_branch:branchId,p_action:action,p_table:tableId,p_revision:revision}});
  return normalizeRestaurantTableQrs(result);
 }
 async function restaurantGuestQueue(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restaurant_scope');
  return normalizeRestaurantGuestQueue(await call('/rest/v1/rpc/pronto_restaurant_guest_queue',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}}));
 }
 async function restaurantGuestOrderQueue(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restaurant_scope');
  return normalizeRestaurantGuestOrders(await call('/rest/v1/rpc/pronto_restaurant_guest_order_queue',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}}));
 }
 async function restaurantGuestDecide(businessId,branchId,{sessionId,action,revision,confirmed=false,reason=''}={}){
  if(!uuid(businessId)||!uuid(branchId)||!uuid(sessionId)||!['approve','reject','revoke','block'].includes(action)||
   !Number.isSafeInteger(revision)||revision<0||typeof confirmed!=='boolean'||typeof reason!=='string'||
   reason.length>180||(action==='approve'&&!confirmed))throw Error('restaurant_guest_decision');
  return normalizeRestaurantGuestSession(await call('/rest/v1/rpc/pronto_restaurant_guest_decide',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_session:sessionId,p_action:action,
    p_revision:revision,p_confirmed:confirmed,p_reason:reason}}));
 }
 async function restaurantGuestOrderDecide(businessId,branchId,{orderId,revision,key,accepted,reason='',confirmed=false}={}){
  if(![businessId,branchId,orderId,key].every(uuid)||!Number.isSafeInteger(revision)||revision<1||
   revision>2147483647||!Array.isArray(accepted)||accepted.length>20||new Set(accepted).size!==accepted.length||
   accepted.some(index=>!Number.isInteger(index)||index<0||index>19)||typeof reason!=='string'||
   Array.from(reason).length>180||typeof confirmed!=='boolean'||(accepted.length&&!confirmed))throw Error('restaurant_order_decision');
  const result=normalizeRestaurantGuestOrderDecision(await call('/rest/v1/rpc/pronto_restaurant_guest_order_decide',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_order:orderId,p_revision:revision,
    p_key:key,p_accepted:accepted,p_reason:reason,p_confirmed:confirmed}}));
  if(result.id!==orderId||result.decision_key!==key||result.revision!==revision+1)throw Error('restaurant_order_response');
  return result;
 }
 async function restaurantGuestOrderLookup(businessId,branchId,{orderId,key}={}){
  if(![businessId,branchId,orderId,key].every(uuid))throw Error('restaurant_order_scope');
  const result=normalizeRestaurantGuestOrderLookup(await call('/rest/v1/rpc/pronto_restaurant_guest_order_lookup',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_order:orderId,p_key:key}}));
  if(result.order.id!==orderId||result.matched!==(result.order.decision_key===key))throw Error('restaurant_order_response');
  return result;
 }
 async function restaurantGuestItemDeliver(businessId,branchId,tabId,itemId){
  if(![businessId,branchId,tabId,itemId].every(uuid))throw Error('restaurant_scope');
  const result=await call('/rest/v1/rpc/pronto_restaurant_guest_item_deliver',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_tab:tabId,p_item:itemId}});
  if(result?.id!==itemId||result.status!=='delivered'||!Number.isFinite(Date.parse(result.delivered_at)))throw Error('restaurant_invalid_response');
  return result;
 }
 async function restaurantServiceQueue(businessId,branchId,{cursor=null,signal}={}){
  if(!uuid(businessId)||!uuid(branchId)||(cursor!==null&&(!uuid(cursor.id)||
   typeof cursor.created_at!=='string'||!Number.isFinite(Date.parse(cursor.created_at)))))throw Error('restaurant_service_invalid');
  return normalizeRestaurantServiceQueue(await call('/rest/v1/rpc/pronto_restaurant_service_queue',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,
    p_after_created_at:cursor?.created_at??null,p_after_id:cursor?.id??null}}));
 }
 async function restaurantServiceDecide(businessId,branchId,{requestId,revision,action,key,reason='',signal}={}){
  if(![businessId,branchId,requestId,key].every(uuid)||!Number.isSafeInteger(revision)||revision<1||revision>2147483647||
   !['acknowledge','resolve','cancel'].includes(action)||typeof reason!=='string'||Array.from(reason).length>180||
   (action==='cancel'&&Array.from(reason.trim()).length<3))throw Error('restaurant_service_invalid');
  const result=normalizeRestaurantServiceDecision(await call('/rest/v1/rpc/pronto_restaurant_service_decide',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_request:requestId,
    p_revision:revision,p_action:action,p_key:key,p_reason:reason.trim()}}),{requestId});
  if(result.request.revision!==revision+1||result.request.status!==
   ({acknowledge:'acknowledged',resolve:'resolved',cancel:'cancelled'})[action])throw Error('restaurant_service_response');
  return result;
 }
 async function restaurantServiceLookup(businessId,branchId,requestId,key,{signal}={}){
  if(![businessId,branchId,requestId,key].every(uuid))throw Error('restaurant_service_invalid');
  return normalizeRestaurantServiceLookup(await call('/rest/v1/rpc/pronto_restaurant_service_lookup',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_request:requestId,p_key:key}}),{requestId});
 }
 async function restaurantLoyaltyDecision(businessId,branchId,action,data={}, {signal}={}){
  if(!uuid(businessId)||!uuid(branchId)||!['queue','approve','reject','fulfill'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data))throw Error('loyalty_decision_invalid');
  if(action!=='queue'&&!uuid(data.request_id))throw Error('loyalty_decision_invalid');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId)||sessionLocked)throw Error('supabase_unauthorized');
  const value=await call('/rest/v1/rpc/pronto_restaurant_loyalty_reward_decision',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_action:action,p_data:data}});
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)
   throw Error('loyalty_decision_context');
  if(!value||!Array.isArray(value.pending)||value.pending.length>50||
   !Array.isArray(value.to_fulfill)||value.to_fulfill.length>50)throw Error('loyalty_decision_response');
  return value;
 }
 async function restaurantLoyalty(businessId,branchId,action,data={}, {signal}={}){
  if(!uuid(businessId)||!uuid(branchId)||!['snapshot','configure','rule','verify','pause','reward_create','reward_toggle'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data))throw Error('loyalty_invalid');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId)||sessionLocked)throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_restaurant_loyalty',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_action:action,p_data:data}});
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)throw Error('loyalty_context');
  if(!result||typeof result!=='object'||Array.isArray(result))throw Error('loyalty_response');
  return result;
 }
 async function restaurantRecipe(businessId,branchId,productId,action='get',data={}, {signal}={}){
  if(![businessId,branchId,productId].every(uuid)||!['get','history','save'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('restaurant_recipe_invalid');
  if(action==='save'&&(!uuid(data.operation_id)||!Number.isSafeInteger(data.expected_revision)||data.expected_revision<0||
   !Number.isFinite(data.yield)||data.yield<=0||!Array.isArray(data.ingredients)||!data.ingredients.length||data.ingredients.length>100||
   data.ingredients.some(x=>!uuid(x.product_id)||typeof x.quantity!=='string'||!Number.isFinite(Number(x.quantity))||Number(x.quantity)<=0||typeof x.unit!=='string')))throw Error('restaurant_recipe_invalid');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId)||sessionLocked)throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_restaurant_recipe',{method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_product:productId,p_action:action,
   ...(action==='save'?{p_expected_revision:data.expected_revision,p_operation:data.operation_id,p_yield:data.yield,p_ingredients:data.ingredients}:{})}});
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)throw Error('restaurant_recipe_context');
  const valid=r=>r&&uuid(r.id)&&r.business_id===businessId&&r.branch_id===branchId&&r.product_id===productId&&Number.isSafeInteger(r.revision)&&Array.isArray(r.ingredients);
  if(action==='history'?(!Array.isArray(result?.versions)||result.versions.length>50||!result.versions.every(valid)):
   (!result||!(action==='get'&&result.recipe===null)&&!valid(result.recipe)))throw Error('restaurant_recipe_response');
  return result;
 }
 async function restaurantLoyaltyReview(businessId,branchId,action='queue',data={}, {signal}={}){
  if(!uuid(businessId)||!uuid(branchId)||!['queue','accept_exception'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data))throw Error('loyalty_review_invalid');
  const reason=typeof data.reason==='string'?data.reason.trim():'';
  if(action==='queue'?Object.keys(data).length!==0:
   !uuid(data.redemption_id)||reason.length<10||reason.length>500||
   Object.keys(data).some(k=>!['redemption_id','reason'].includes(k)))throw Error('loyalty_review_invalid');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId)||sessionLocked)throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_restaurant_loyalty_review',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_action:action,
    p_data:action==='queue'?{}:{redemption_id:data.redemption_id,reason}}});
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)
   throw Error('loyalty_review_context');
  if(action==='queue'){
   if(!Array.isArray(result?.pending)||result.pending.length>100||result.pending.some(r=>
    !r||![r.redemption_id,r.tab_id,r.reward_id].every(uuid)||!Number.isSafeInteger(r.points_cost)||
    r.points_cost<1||typeof r.fulfilled_at!=='string'||!Number.isFinite(Date.parse(r.fulfilled_at))))
    throw Error('loyalty_review_response');
  }else if(result?.resolved!==true||typeof result.duplicate!=='boolean')throw Error('loyalty_review_response');
  return result;
 }
 async function restaurantLoyaltyCampaigns(businessId,branchId,action='list',data={}, {signal}={}){
  if(!uuid(businessId)||!uuid(branchId)||!['list','create','toggle'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data))throw Error('loyalty_campaign_invalid');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId)||sessionLocked)throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_restaurant_campaigns',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_action:action,p_data:data}});
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)
   throw Error('loyalty_campaign_context');
  if(!result||!Array.isArray(result.campaigns)||result.campaigns.length>50)
   throw Error('loyalty_campaign_response');
  return result;
 }
 async function restaurantCheckoutRequest(businessId,branchId,tabId,action,data,signal){
  if(![businessId,branchId,tabId].every(uuid))throw Error('restaurant_checkout_invalid');
  const userId=session?.user?.id,generation=checkoutContextGeneration;
  if(!uuid(userId))throw Error('supabase_unauthorized');
  const result=await call('/rest/v1/rpc/pronto_restaurant_checkout',{
   method:'POST',signal,payload:{p_business:businessId,p_branch:branchId,p_tab:tabId,p_action:action,p_data:data}
  });
  if(signal?.aborted||sessionLocked||session?.user?.id!==userId||generation!==checkoutContextGeneration)throw Error('restaurant_checkout_context');
  return result;
 }
 async function restaurantCheckoutQuote(businessId,branchId,tabId,{signal}={}){
  return normalizeRestaurantCheckoutQuote(await restaurantCheckoutRequest(businessId,branchId,tabId,'quote',{},signal),{tabId});
 }
 async function restaurantCheckoutLookup(businessId,branchId,tabId,operationId,{signal}={}){
  if(![businessId,branchId,tabId,operationId].every(uuid))throw Error('restaurant_checkout_invalid');
  return normalizeRestaurantCheckoutLookup(await restaurantCheckoutRequest(businessId,branchId,tabId,'lookup',{operation_id:operationId},signal),{tabId,operationId});
 }
 async function restaurantCheckoutPay(businessId,branchId,tabId,value,{signal}={}){
  if(![businessId,branchId,tabId].every(uuid))throw Error('restaurant_checkout_invalid');
  const payment=restaurantCheckoutPaymentData(value);
  return normalizeRestaurantCheckoutResult(await restaurantCheckoutRequest(businessId,branchId,tabId,'pay',payment,signal),{tabId,operationId:payment.operation_id,payment});
 }
 async function restaurantAction(action,data){
  if(!['table_create','tab_open','item_add','kitchen_update','tab_cancel','tab_pay','bill_request','bill_resume','counter_deliver','counter_cancel','counter_review'].includes(action)||
   !uuid(data?.business_id)||!uuid(data.branch_id))throw Error('restaurant_scope');
  const result=await call('/rest/v1/rpc/pronto_restaurant_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
  if(action==='tab_pay'?(!uuid(result?.sale_id)||!Number.isSafeInteger(result.total_cents)||
   !Number.isSafeInteger(result.change_cents)):!uuid(result?.id))throw Error('restaurant_invalid_response');
  return result;
 }
 async function stockUsageSnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('stock_usage_scope');
  const result=await call('/rest/v1/rpc/pronto_stock_usage_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  if(!Array.isArray(result?.items))throw Error('stock_usage_invalid_response');
  return result;
 }
 async function stockUsageAction(action,data){
  const statuses={report:['pending','approved','rejected'],approve:['approved'],reject:['rejected']};
  if(!['report','approve','reject'].includes(action)||!uuid(data?.business_id)||
   !uuid(data.branch_id)||!uuid(data.incident_id))throw Error('stock_usage_scope');
  const result=await call('/rest/v1/rpc/pronto_stock_usage_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
  if(result?.incident_id!==data.incident_id||!statuses[action].includes(result.status))
   throw Error('stock_usage_invalid_response');
  return result;
 }
 async function restockSnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('restock_scope');
  const result=await call('/rest/v1/rpc/pronto_restock_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  if(!Array.isArray(result?.sources)||!Array.isArray(result.requests)||
   (result.low_stock!==undefined&&!Array.isArray(result.low_stock)))throw Error('restock_snapshot_invalid');
  return result;
 }
 async function restockDecisionNotices(businessId,branchId,page=0,requestId=null){
  if(!uuid(businessId)||!uuid(branchId)||(requestId!==null&&!uuid(requestId))||
   !Number.isSafeInteger(page)||page<0)throw Error('restock_notice_scope');
  const value=await call('/rest/v1/rpc/pronto_restock_decision_notices',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_page:page,p_request:requestId}
  });
  if(!value||!Number.isSafeInteger(value.total)||value.total<0||value.page!==page||
   !Array.isArray(value.items)||value.items.some(item=>!uuid(item.id))||
   (value.detail&&value.detail.id!==requestId))throw Error('restock_notice_snapshot_invalid');
  return value;
 }
 async function restockAction(action,data){
  const state={request:'recorded',dispatch:'dispatched',reject:'rejected'}[action];
  if(!['request','dispatch','reject'].includes(action)||!uuid(data?.business_id)||
   !uuid(data.branch_id)||!uuid(data.request_id))throw Error('restock_scope');
  const result=await call('/rest/v1/rpc/pronto_restock_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
  if(result?.request_id!==data.request_id||result.state!==state||
   (action==='dispatch'&&!uuid(result.transfer_id)))throw Error('restock_response_invalid');
  return result;
 }
 async function transferSnapshot(businessId){
  if(!uuid(businessId))throw Error('shop_scope');
  const value=await call('/rest/v1/rpc/pronto_transfer_snapshot',{
   method:'POST',payload:{p_business:businessId}
  });
  return normalizeTransferSnapshot(value);
 }
 async function incomingTransfers(businessId,branchId,page=0,transferId=null){
  if(!uuid(businessId)||!uuid(branchId)||(transferId!==null&&!uuid(transferId))||
   !Number.isSafeInteger(page)||page<0)throw Error('incoming_transfer_scope');
  const raw=await call('/rest/v1/rpc/pronto_incoming_transfer_notices',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_page:page,p_transfer:transferId}
  });
  const value=normalizeIncomingTransfers(raw);
  if(value.page!==page||value.items.some(item=>!uuid(item.id))||
   (value.detail&&(value.detail.id!==transferId||value.detail.targetBranchId!==branchId)))
   throw Error('incoming_transfer_snapshot_invalid');
  return value;
 }
 async function transferAction(action,data){
  if(!['send','receive','cancel'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data))throw Error('transfer_action_invalid');
  return call('/rest/v1/rpc/pronto_transfer_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
 }
 async function manageBranch(action,data){
  if(!['list','create','rename','deactivate','reactivate','configure_location'].includes(action)||!data||typeof data!=='object'||Array.isArray(data))throw Error('branch_action_invalid');
  return call('/rest/v1/rpc/pronto_manage_branch',{method:'POST',payload:{p_action:action,p_data:data}});
 }
 async function importProductsCSV(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||!Array.isArray(data.items)||data.items.length>100)
   throw Error('csv_import_invalid');
  return call('/rest/v1/rpc/pronto_import_products_csv',{method:'POST',payload:{p_data:data}});
 }
 async function cashShiftNotices(businessId,branchId,page,sessionId,kind){
  if(!uuid(businessId)||!uuid(branchId)||(sessionId!==null&&!uuid(sessionId))||
   !Number.isSafeInteger(page)||page<0)throw Error('cash_notice_scope');
  const value=await call('/rest/v1/rpc/pronto_cash_shift_notices',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_kind:kind,p_page:page,p_session:sessionId}
  });
  if(!value||!Number.isSafeInteger(value.total)||value.total<0||value.page!==page||
   !Array.isArray(value.items)||value.items.some(item=>!uuid(item.id))||
   (value.detail&&(kind==='shift'?value.detail.session_id:value.detail.id)!==sessionId))
   throw Error('cash_notice_snapshot_invalid');
  return value;
 }
 const cashCloseNotices=(businessId,branchId,page=0,sessionId=null)=>
  cashShiftNotices(businessId,branchId,page,sessionId,'cash');
 const shiftReceiptNotices=(businessId,branchId,page=0,sessionId=null)=>
  cashShiftNotices(businessId,branchId,page,sessionId,'shift');
 async function shiftHandoverSnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('shift_scope');
  const data=await call('/rest/v1/rpc/pronto_shift_handover_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId}
  });
  if(!Array.isArray(data?.products)||!Array.isArray(data.sessions)||!Array.isArray(data.handovers))
   throw Error('shift_snapshot_invalid');
  return data;
 }
 async function shiftHandoverAction(action,data){
  if(!['settings','submit','receive'].includes(action)||!uuid(data?.business_id)||!uuid(data.branch_id))
   throw Error('shift_scope');
  const result=await call('/rest/v1/rpc/pronto_shift_handover_action',{
   method:'POST',payload:{p_action:action,p_data:data}
  });
  if(action==='settings'?!Array.isArray(result?.product_ids):
   result?.session_id!==data.session_id||result.state!==(action==='submit'?'submitted':'received'))
   throw Error('shift_response_invalid');
  return result;
 }
 async function cashControl(action,data,{signal}={}){
  if(!['settings','configure','snapshot','open','request_close','close','block','unblock','admin_close','note_difference'].includes(action)||
   !data||typeof data!=='object'||Array.isArray(data)||!uuid(data.business_id)||!uuid(data.branch_id))
   throw Error('cash_action_invalid');
  return call('/rest/v1/rpc/pronto_cash_control',{method:'POST',signal,payload:{p_action:action,p_data:data}});
 }
 async function pharmacyAction(action,data){
  if(!['request','approve','professional_set'].includes(action)||
    !data||!uuid(data.business_id))throw Error('pharmacy_action_invalid');
  return call('/rest/v1/rpc/pronto_pharmacy_action',{method:'POST',payload:{p_action:action,p_data:data}});
 }

 async function pharmacyTraceSnapshot(businessId,branchId,from,to){
  if(!uuid(businessId)||!uuid(branchId)||
   !/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)
   throw Error('pharmacy_trace_scope');
  const data=await call('/rest/v1/rpc/pronto_pharmacy_trace_snapshot',{
   method:'POST',payload:{p_business:businessId,p_branch:branchId,p_from:from,p_to:to}
  });
  if(!data||typeof data!=='object'||!Array.isArray(data.lots)||
     !Array.isArray(data.dispensations)||!data.totals)throw Error('pharmacy_trace_response');
  return data;
 }
 async function pharmacyLotAction(operation,data){
  if(!['hold','release'].includes(operation)||!data||!uuid(data.business_id)||
    !uuid(data.batch_id)||typeof data.reason!=='string'||
    data.reason.trim().length<12||data.reason.trim().length>500)
   throw Error('pharmacy_lot_invalid_request');
  return call('/rest/v1/rpc/pronto_pharmacy_lot_action',{
   method:'POST',payload:{p_action:operation,p_data:data}
  });
 }
 async function pharmacySnapshot(businessId,branchId){
  if(!uuid(businessId)||!uuid(branchId))throw Error('pharmacy_scope');
  const data=await call('/rest/v1/rpc/pronto_pharmacy_snapshot',
    {method:'POST',payload:{p_business:businessId,p_branch:branchId}});
  if(!data||!Array.isArray(data.requests)||typeof data.can_approve!=='boolean')throw Error('pharmacy_response');
  return data;
 }
 async function terminalManage(business,action,id=null){
  if(!uuid(business)||!['list','remove','restore'].includes(action)||action!=='list'&&!uuid(id))throw Error('terminal_scope');
  return call('/rest/v1/rpc/pronto_terminal_manage',{method:'POST',payload:{p_business:business,p_action:action,p_terminal:id}});
 }
 async function merchantAction(action,data){
  if(!['product_create','stock_receive','cash_open','cash_close','sale_complete','customer_save','credit_policy','credit_sale','debt_payment'].includes(action))
   throw Error('shop_action_invalid');
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('shop_action_invalid');
  const signal=['sale_complete','credit_sale'].includes(action)?AbortSignal.timeout?.(15000):undefined;
  return call('/rest/v1/rpc/pronto_merchant_action',{method:'POST',payload:{p_action:action,p_data:data},signal});
 }
 async function requestPasswordRecovery(email,redirectUrl){
  if(!validEmail(email))throw Error('supabase_invalid_credentials');
  let redirect;
  try{redirect=new URL(redirectUrl);}
  catch{throw Error('recovery_redirect');}
  if(!['https:','http:'].includes(redirect.protocol)||redirect.username||redirect.password||
   (redirect.protocol==='http:'&&!['localhost','127.0.0.1'].includes(redirect.hostname))||
   redirect.hash||redirect.searchParams.get('mode')!=='supabase'||redirect.searchParams.get('reset-password')!=='1')
   throw Error('recovery_redirect');
  // Password reset depends on Supabase Auth approved redirect URLs and SMTP.
  await call('/auth/v1/recover?redirect_to='+encodeURIComponent(redirect.href),{
   authenticated:false,method:'POST',payload:{email}
  });
  return true;
 }
 async function completePasswordRecovery(recoveryAccessToken,newPassword){
  if(typeof recoveryAccessToken!=='string'||recoveryAccessToken.length<20||recoveryAccessToken.length>10000)throw Error('recovery_token');
  if(typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128)throw Error('recovery_password');
  // The token is accepted only by Supabase Auth. It never becomes a merchant session.
  const headers={apikey:publishableKey,Authorization:'Bearer '+recoveryAccessToken,Accept:'application/json'};
  const verify=await fetchImpl(apiURL.origin+'/auth/v1/user',{
   method:'GET',headers,cache:'no-store',credentials:'omit',redirect:'error'
  });
  if(!verify.ok)throw Error('recovery_invalid');
  const user=await verify.json().catch(()=>null);
  if(!uuid(user?.id))throw Error('recovery_invalid');
  const updated=await fetchImpl(apiURL.origin+'/auth/v1/user',{
   method:'PUT',headers:{...headers,'Content-Type':'application/json'},
   body:JSON.stringify({password:newPassword}),
   cache:'no-store',credentials:'omit',redirect:'error'
  });
  if(!updated.ok){
   if(updated.status===401||updated.status===403)throw Error('recovery_invalid');
   throw Error('recovery_rejected');
  }
  clearSession();
  return true;
 }
 async function recoverPinWithPassword({password,pin}){
  if(!session)throw Error('supabase_unauthorized');
  if(typeof password!=='string'||password.length<1||password.length>200||
   typeof pin!=='string'||!/^\d{5}$/.test(pin))throw Error('pin_recovery_invalid');
  await ensureFresh();
  const response=await fetchImpl(apiURL.origin+'/functions/v1/pronto-pin-recovery',{
   method:'POST',
   headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,
    Accept:'application/json','Content-Type':'application/json'},
   cache:'no-store',credentials:'omit',redirect:'error',
   body:JSON.stringify({password,new_pin:pin})
  });
  let result;try{result=await response.json();}catch{throw Error('pin_recovery_unavailable');}
  if(!response.ok){
   if(response.status===401){clearSession();throw Error('supabase_unauthorized');}
   const reason=result?.error;
   if(reason==='incorrect_password')throw Error('pin_recovery_password_incorrect');
   if(reason==='same_pin')throw Error('pin_recovery_same_pin');
   if(reason==='rate_limited'||response.status===429)throw Error('supabase_rate_limit');
   if(reason==='pin_not_configured')throw Error('pin_not_configured');
   throw Error('pin_recovery_unavailable');
  }
  if(result?.ok!==true)throw Error('pin_recovery_unavailable');
  return {ok:true};
 }
 async function sessionPin(action,pin=null,currentPin=null){
  if(!['status','create','verify','change'].includes(action))throw Error('pin_invalid_action');
  if(action!=='status'&&!(typeof pin==='string'&&/^\d{5}$/.test(pin)))throw Error('pin_five_digits');
  if(action==='change'&&!(typeof currentPin==='string'&&/^\d{5}$/.test(currentPin)))throw Error('pin_five_digits');
  const result=await call('/rest/v1/rpc/pronto_session_pin',{method:'POST',allowLocked:true,
   payload:{p_action:action,p_pin:pin,p_current_pin:currentPin}});
  if(!result||typeof result!=='object')throw Error('supabase_response');
  if(action==='verify'&&result.ok===true)sessionLocked=false;
  return result;
 }
 function lockScreen(){
  if(!session)return;
  sessionLocked=true;
  checkoutContextGeneration++;
  // Controllers must invalidate in-flight confirmations immediately, even if
  // the operator unlocks again before their next polling interval.
  const win=globalThis.window;
  if(typeof win?.dispatchEvent==='function'&&typeof win.Event==='function')win.dispatchEvent(new win.Event('pronto-screen-locked'));
 }
 function isScreenLocked(){return sessionLocked;}
 async function signOut(){
  if(session){
   // Log out on the server even when the PIN overlay has locked the UI.
   // The lock must not prevent revocation of the refresh credential.
   try{await call('/auth/v1/logout',{method:'POST',allowLocked:true});}
   catch{/* Clear local token even when service unavailable. */}
  }
  clearSession();
 }
 return {terminalManage,trainingProgress,inspectionAdmin,inspectionRead,selfServiceSignUp,registerSelfServiceBusiness,trialOverview,myTrialStatus,restoreSession,unlockReloadedScreen,changeInitialPassword,changeOwnAdminPassword,resetMemberPassword,recoverPinWithPassword,sessionPin,lockScreen,isScreenLocked,signIn,account,personalProfile,savePersonalProfile,staffPersonalProfile,adminHrSettings,adminSetHrEnabled,hrEnabled,hrRequests,submitHrRequest,decideHrRequest,hrSalaryBalances,headerAnnouncements,saveHeaderAnnouncement,taxProcessRead,taxProcessDownload,taxProcessUpload,taxProcessReview,softwareMemory,saveSoftwareMemory,softwareManual,saveSoftwareManual,adminFiscalCompliance,recordAdminFiscalCompliance,vatCatalog,scheduleVATCatalog,adminPGCCatalog,recordPGCReview,adminFiscalControl,adminFiscalSeriesAction,adminFiscalModelReview,adminOverview,adminMutate,adminControl,adminCritical,adminInsights,provisionMember,provisionShopStaff,merchantBranches,saveRestaurantService,saleCatalogPreferences,saveSaleCatalogPreferences,shopNavigationPreferences,saveShopNavigation,businessModules,saveBusinessModules,saleReceipt,saleForRequest,saleCreatedAt,saleReceiptInfo,saleReceiptPreferences,saveSaleReceiptPreferences,documentSettings,saveDocumentSettings,uploadDocumentLogo,documentLogoUrl,merchantSnapshot,ownerCounterShiftSummary,operationsDashboard,medicineUpsert,medicineDetails,pharmacyAction,pharmacySnapshot,pharmacyTraceSnapshot,pharmacyLotAction,creditSnapshot,fiscalSnapshot,fiscalRuleHistory,fiscalExportHistory,recordFiscalExport,fiscalInvoiceRegister,fiscalMonthlyMaps,fiscalInterchangeSource,fiscalReferenceXML,fiscalSeriesSnapshot,manageFiscalSeries,fiscalWorkbench,pgcSnapshot,initializePGC,addPGCSubaccount,glSnapshot,glReport,vatAssessment,vatPeriods,closeVATPeriod,saveGLConfig,postGLSource,fiscalSaleIdentity,saveFiscalSaleIdentity,fiscalDocumentPreview,issueFiscalDocument,fiscalNotePreview,fiscalNoteIssue,fiscalIssuedDocument,saveFiscalSettings,prontoAI,financeSnapshot,financeAction,holdList,holdAction,returnSnapshot,returnAction,inventorySnapshot,stockConferenceSnapshot,inventoryAction,catalogLifecycle,productFractionSettings,productFractionUpdate,reportsSnapshot,restaurantReports,uploadProductPhoto,productPhotoUrl,createProductWithPhoto,merchantAction,cashControl,shiftHandoverSnapshot,shiftHandoverAction,cashCloseNotices,shiftReceiptNotices,importProductsCSV,manageBranch,transferSnapshot,incomingTransfers,transferAction,restockSnapshot,restockDecisionNotices,restockAction,stockUsageSnapshot,stockUsageAction,adminRestaurantPremium,adminSetRestaurantPremium,restaurantMenu,saveRestaurantMenu,restaurantPremiumStatus,restaurantSnapshot,restaurantEta,configureRestaurantEta,prioritizeRestaurantEta,restaurantTableQr,restaurantGuestQueue,restaurantGuestOrderQueue,restaurantGuestDecide,restaurantGuestOrderDecide,restaurantGuestOrderLookup,restaurantGuestItemDeliver,restaurantServiceQueue,restaurantServiceDecide,restaurantServiceLookup,restaurantCheckoutQuote,restaurantCheckoutLookup,restaurantCheckoutPay,restaurantLoyalty,restaurantLoyaltyDecision,restaurantLoyaltyCampaigns,restaurantLoyaltyReview,restaurantRecipe,restaurantAction,comandaBranches,kitchenQueue,kitchenEtaQueue,kitchenUpdate,kitchenCancel,ownerStaffSnapshot,ownerSetStaffBranches,ownerStaffAction,ownerStaffAccessAction,myAccessStatus,ownerAuditSnapshot,ownerFiscalJournal,ownerAuditChainCheck,ownerSuspendedCash,ownerCloseSuspendedCash,requestPasswordRecovery,completePasswordRecovery,signOut};
}
