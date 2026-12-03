// QA contract only. No transport, credentials, official commands or production writes.
// A regular thermal printer must never be accepted as a fiscal machine.
import {createHash} from 'node:crypto';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS=new Set(['receipt','return','copy','journal','report_x','report_z']);
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const required=['device_registration','software_certification','official_protocol','transport_authentication','clock_policy','signed_document','journal_capacity','paper_ready','fiscal_memory_ready'];
export function fiscalMachineReadiness(evidence={}){
 // Deliberately impossible to enable official issuance with this module.
 // These are evidence references for QA, not assertions of AT approval.
 const missing=required.filter(k=>typeof evidence[k]!=='string'||!evidence[k].trim());
 return Object.freeze({environment:'qa',official_fiscal:false,production_ready:false,missing,qa_evidence_complete:missing.length===0});
}
export function createFiscalMachineSimulator({businessId,branchId,deviceId,maxOperations=1000}={}){
 if(!UUID.test(businessId||'')||!UUID.test(branchId||'')||typeof deviceId!=='string'||!/^QA-[A-Z0-9-]{3,40}$/.test(deviceId)||!Number.isInteger(maxOperations)||maxOperations<1||maxOperations>10000)throw Error('qa_device_scope');
 const journal=new Map();
 let connected=true,paper=true,capacity=true,clock=true,locked=false;
 function status(){return Object.freeze({environment:'qa',official_fiscal:false,businessId,branchId,deviceId,connected,paper,journal_available:capacity,clock_valid:clock,locked,remaining:maxOperations-journal.size});}
 function setFaults(faults={}){
  for(const k of Object.keys(faults))if(!['connected','paper','capacity','clock'].includes(k)||typeof faults[k]!=='boolean')throw Error('qa_fault_invalid');
  if(Object.hasOwn(faults,'connected'))connected=faults.connected;
  if(Object.hasOwn(faults,'paper'))paper=faults.paper;
  if(Object.hasOwn(faults,'capacity'))capacity=faults.capacity;
  if(Object.hasOwn(faults,'clock'))clock=faults.clock;
 }
 function validate(req){
  // Reject actual document fields, arbitrary payload, official mode and wrong tenant.
  if(!req||Object.keys(req).sort().join(',')!=='action,branchId,businessId,deviceId,environment,fixtureId,operationId'||req.environment!=='qa'||req.businessId!==businessId||req.branchId!==branchId||req.deviceId!==deviceId||!ACTIONS.has(req.action)||!UUID.test(req.operationId||'')||typeof req.fixtureId!=='string'||!/^QA-[A-Z0-9-]{3,40}$/.test(req.fixtureId))throw Error('qa_request_invalid');
  return sha(JSON.stringify([req.businessId,req.branchId,req.deviceId,req.action,req.fixtureId,req.operationId]));
 }
 function submit(req,{simulateLostResponse=false}={}){
  const fingerprint=validate(req),prior=journal.get(req.operationId);
  if(prior){
   if(prior.fingerprint!==fingerprint)throw Error('qa_idempotency_conflict');
   return prior.result; // never sends again
  }
  if(locked)throw Error('qa_reconciliation_required');
  if(!connected)throw Error('qa_device_disconnected');
  if(!paper)throw Error('qa_paper_unavailable');
  if(!capacity||journal.size>=maxOperations)throw Error('qa_journal_full');
  if(!clock)throw Error('qa_clock_invalid');
  const result=Object.freeze({environment:'qa',official_fiscal:false,operationId:req.operationId,deviceId,state:simulateLostResponse?'uncertain':'simulated_acknowledged',reference:simulateLostResponse?null:'QA-'+fingerprint.slice(0,24)});
  journal.set(req.operationId,{fingerprint,result});
  // Never clear an uncertain output automatically. Simulator deliberately
  // requires a new QA instance; production reconciliation is not implemented.
  if(simulateLostResponse)locked=true;
  return result;
 }
 function lookup(operationId){
  if(!UUID.test(operationId||''))throw Error('qa_operation_invalid');
  return journal.get(operationId)?.result??null;
 }
 return Object.freeze({status,setFaults,submit,lookup});
}
