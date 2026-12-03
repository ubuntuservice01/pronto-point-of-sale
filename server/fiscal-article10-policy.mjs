// QA matrix ONLY. Boolean inputs are hypothetical evidence, not authorization.
const evidence=['connectedFiscalMachine','paperReady','electronicJournalReady','standardAuditFileGenerated','linkedFiscalDocument','itemBreakdownComplete'];
const codes=['10.2','10.3.a','10.3.b','10.3.c','10.3.d','10.3.h'];
export function evaluateArticle10Scenario(s={}){
 const blocked=[];
 if(['sale','invoice','receipt','copy','cancel_state_change'].includes(s.action)){
  for(let i=0;i<evidence.length;i++)if(s[evidence[i]]!==true)blocked.push(codes[i]);
 }else if(s.action!=='customer_nuit_change')blocked.push('unknown_action');
 if(s.action==='customer_nuit_change'&&s.previousCustomerDataRemoved!==true)blocked.push('10.3.e');
 if(s.action==='copy'){
  if(s.originalPrintConfirmed!==true)blocked.push('10.3.g');
  if(s.confirmedOrPendingCopies!==0)blocked.push('10.3.f');
 }
 if(s.action==='cancel_state_change'&&s.printEventConfirmed!==true)blocked.push('10.3.i');
 return Object.freeze({environment:'qa',official_fiscal:false,production_allowed:false,scenario_passes:blocked.length===0,blocked:Object.freeze(blocked)});
}
