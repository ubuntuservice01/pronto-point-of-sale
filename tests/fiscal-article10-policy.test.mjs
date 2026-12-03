import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateArticle10Scenario} from '../server/fiscal-article10-policy.mjs';
const ok={action:'sale',connectedFiscalMachine:true,paperReady:true,electronicJournalReady:true,standardAuditFileGenerated:true,linkedFiscalDocument:true,itemBreakdownComplete:true};
test('each prerequisite fails closed; no simulated success authorizes production',()=>{
 for(const [key,code] of [['connectedFiscalMachine','10.2'],['paperReady','10.3.a'],['electronicJournalReady','10.3.b'],['standardAuditFileGenerated','10.3.c'],['linkedFiscalDocument','10.3.d'],['itemBreakdownComplete','10.3.h']]){
  assert.ok(evaluateArticle10Scenario({...ok,[key]:false}).blocked.includes(code));
  assert.ok(evaluateArticle10Scenario({...ok,[key]:undefined}).blocked.includes(code));
 }
 assert.equal(evaluateArticle10Scenario(ok).scenario_passes,true);
 assert.equal(evaluateArticle10Scenario(ok).production_allowed,false);
});
test('copy restrictions and cancelled-state print event',()=>{
 const c={...ok,action:'copy',originalPrintConfirmed:false,confirmedOrPendingCopies:1};
 assert.ok(evaluateArticle10Scenario(c).blocked.includes('10.3.f'));
 assert.ok(evaluateArticle10Scenario(c).blocked.includes('10.3.g'));
 assert.ok(evaluateArticle10Scenario({...ok,action:'cancel_state_change'}).blocked.includes('10.3.i'));
});
test('customer change and unrecognized action',()=>{
 assert.ok(evaluateArticle10Scenario({action:'customer_nuit_change'}).blocked.includes('10.3.e'));
 assert.equal(evaluateArticle10Scenario({action:'customer_nuit_change',previousCustomerDataRemoved:true}).scenario_passes,true);
 assert.equal(evaluateArticle10Scenario({action:'unknown'}).scenario_passes,false);
});
