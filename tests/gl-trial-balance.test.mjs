import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGLReport,validateTrialBalance,trialBalanceDocumentData,glReportPrintHTML,renderGLReports} from '../src/supabase-fiscal-ui.js';
const cash={code:'1.1',name:'Caixa',opening_debit:'10000',opening_credit:'0',period_debit:'11600',period_credit:'2000',accumulated_debit:'21600',accumulated_credit:'2000',closing_debit:'19600',closing_credit:'0'};
const opposite={code:'7.1.1',name:'Contrapartida',opening_debit:'0',opening_credit:'10000',period_debit:'2000',period_credit:'11600',accumulated_debit:'2000',accumulated_credit:'21600',closing_debit:'0',closing_credit:'19600'};
const totals=Object.fromEntries(Object.keys(cash).filter(k=>!['code','name'].includes(k)).map(k=>[k,String(BigInt(cash[k])+BigInt(opposite[k]))]));
const r={business_id:'qa',kind:'trial_balance',from:'2026-01-01',to:'2026-01-31',branch_name:'Geral',currency:'MZN',regime:'PGC-PE',row_count:2,entry_count:2,complete:true,balanced:true,rows:[cash,opposite],totals};
test('trial filters discard account and include zero',()=>{const f=parseGLReport([['kind','trial_balance'],['from',r.from],['to',r.to],['account','1.1'],['include_zero','on']]);assert.equal(f.account,null);assert.equal(f.includeZero,true);});
test('valid trial balance and Excel numeric values',()=>{assert.equal(validateTrialBalance(r),true);assert.equal(trialBalanceDocumentData(r).sections[0].rows[0][2],100);assert.equal(trialBalanceDocumentData(r).sections[0].rows.at(-1)[8],196);});
test('wrong totals and duplicate accounts rejected',()=>{assert.throws(()=>validateTrialBalance({...r,totals:{...totals,closing_credit:'1'}}));assert.throws(()=>validateTrialBalance({...r,rows:[cash,{...opposite,code:'1.1'}]}));});
test('empty trial clearly labelled',()=>{const z={...r,entry_count:0,row_count:0,rows:[],totals:Object.fromEntries(Object.keys(totals).map(k=>[k,'0']))};assert.match(glReportPrintHTML(z),/Sem lançamentos contabilizados/);});
test('owner trial report renders export controls and totals',()=>{const f={pgc:{businessId:'qa',plan:{},accounts:[]},gl:{businessId:'qa'},glReport:r,glReportFilter:{kind:'trial_balance'}};assert.match(renderGLReports(f),/TOTAL GERAL/);assert.match(renderGLReports(f),/shop-gl-report-xlsx/);assert.equal(renderGLReports(f,'cashier'),'');});

test('balancete displays validated debit and credit totals in the accounting summary',()=>{
 const f={pgc:{businessId:'qa',plan:{},accounts:[]},gl:{businessId:'qa'},glReport:r,glReportFilter:{kind:'trial_balance'}};
 const html=renderGLReports(f);
 assert.match(html,/Totais do balancete/);
 assert.match(html,/Débitos do período<\/dt><dd>136,00 MT/);
 assert.match(html,/Créditos do período<\/dt><dd>136,00 MT/);
 assert.match(html,/fiscal-trial-table/);
 assert.doesNotMatch(renderGLReports(f,'cashier'),/finance-summary/);
});
