// QA policy mirror only. No I/O, print, authorization, evidence validation or database writes.
const PENDING=new Set(['original_reserved','original_uncertain','original_recovery_hold','copy_reserved','copy_uncertain','copy_recovery_hold']);
const NEXT=Object.freeze({
 none:['original_reserved'],
 original_reserved:['original_confirmed','original_uncertain','original_recovery_hold'],
 original_uncertain:['original_reconciled_confirmed','original_recovery_hold'],
 original_confirmed:['copy_reserved'],
 original_reconciled_confirmed:['copy_reserved'],
 copy_reserved:['copy_confirmed','copy_uncertain','copy_recovery_hold'],
 copy_uncertain:['copy_reconciled_confirmed','copy_recovery_hold'],
 copy_confirmed:[],copy_reconciled_confirmed:[],original_recovery_hold:[],copy_recovery_hold:[]
});
export function fiscalOutputPolicy({prior=null,action,releaseEnabled=false,otherDevicePending=false,sameDevice=true}={}){
 if(!sameDevice)return {allowed:false,reason:'device_mismatch'};
 const allowed=NEXT[prior??'none'];
 if(!allowed||!allowed.includes(action))return {allowed:false,reason:'invalid_transition'};
 if(action==='original_reserved'||action==='copy_reserved'){
  if(!releaseEnabled)return {allowed:false,reason:'release_required'};
  if(otherDevicePending)return {allowed:false,reason:'device_recovery_required'};
 }
 return {allowed:true,reason:null};
}
export function fiscalRecoveryStatus(action){
 if(!Object.hasOwn(NEXT,action)||action==='none')throw Error('fiscal_output_state_invalid');
 const pending=PENDING.has(action);
 return Object.freeze({pending,automaticRetry:false,requiresTrustedEvidence:pending,
  disposition:action.endsWith('_recovery_hold')?'manual_protocol_required':pending?'reconcile_before_output':'recorded_result'});
}
