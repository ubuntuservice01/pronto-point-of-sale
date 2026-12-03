import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGLReport,glExactMoney,glReportDocumentData,glReportPrintHTML,renderGLReports} from '../src/supabase-fiscal-ui.js';
const query=[['kind','ledger'],['from','2026-01-01'],['to','2026-01-31'],['account','1.1']];
test('valid ledger filters and invalid date/account rejected',()=>{assert.equal(parseGLReport(query).account,'1.1');assert.throws(()=>parseGLReport(query.filter(([k])=>k!=='account')));assert.throws(()=>parseGLReport(query.map(([k,v])=>[k,k==='from'?'2026-02-30':v])));});
test('exact cents and signed balance',()=>{assert.equal(glExactMoney('900719925474099301'),'9007199254740993,01 MT');assert.equal(glExactMoney('-101'),'-1,01 MT');});
const report={business_id:'qa',kind:'ledger',from:'2026-01-01',to:'2026-01-31',branch_name:'Geral',account:'1.1',account_name:'Caixa',row_count:1,entry_count:1,debit_cents:'10000',credit_cents:'0',opening_cents:'-5000',closing_cents:'5000',complete:true,rows:[{date:'2026-01-01',entry_id:'a',line_no:1,reference:'FT QA/1',branch:'Geral',code:'1.1',name:'<script>QA</script>',debit_cents:'10000',credit_cents:'0',balance_cents:'5000'}]};
test('export exact values and opening/closing direction',()=>{const p=glReportDocumentData(report);assert.deepEqual(p.summary.slice(-2),[['Saldo inicial','50,00 MT C'],['Saldo final','50,00 MT D']]);assert.equal(p.sections[0].rows[0].at(-1),'50,00 MT D');});
test('truncated reports cannot export',()=>assert.throws(()=>glReportDocumentData({...report,complete:false})));
test('PDF escaped, owner-only interface and no export for truncated report',()=>{assert.doesNotMatch(glReportPrintHTML(report),/<script>/);assert.match(glReportPrintHTML(report),/&lt;script&gt;/);assert.equal(renderGLReports({},'cashier'),'');assert.doesNotMatch(renderGLReports({pgc:{businessId:'qa',plan:{},accounts:[]},gl:{businessId:'qa'},glReport:{...report,complete:false}}),/id="shop-gl-report-xlsx"/);});

test('Ledger rejects missing or duplicate line identifiers without weakening export validation',()=>{
 const row={...report.rows[0]};delete row.line_no;
 assert.throws(()=>glReportDocumentData({...report,rows:[row]}),/Linha contabilística inválida/);
 assert.throws(()=>glReportDocumentData({...report,row_count:2,rows:[report.rows[0],report.rows[0]]}),/duplicada/);
});
