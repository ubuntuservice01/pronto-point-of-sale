import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReports,renderReportsView,reportDocumentData,reportsCSV,reportProfitAvailable} from '../src/supabase-reports-ui.js';
const report=normalizeReports({totals:{sales_count:1,gross_sales_cents:10000,net_sales_cents:10000,cogs_missing_lines:1,gross_profit_estimated_cents:5000,net_profit_estimated_cents:4000},by_method:[],by_seller:[],by_product:[],by_branch:[],expenses_by_category:[],start:'2026-12-01',end:'2026-12-03',branch_id:'b'});
test('reports with missing costs withhold estimated profit in display and export',()=>{
 assert.equal(reportProfitAvailable(report.totals,4000),false);
 assert.match(renderReportsView({report}),/Indisponível/);
 assert.match(reportsCSV(report),/"Lucro líquido estimado";"";"Indisponível"/);
 assert.equal(reportDocumentData(report).summary.find(x=>x[0]==='Lucro líquido estimado')[1],'Indisponível');
});
test('loaded report context and accessible empty tables preserve export hooks',()=>{
 const html=renderReportsView({report});
 assert.match(html,/Consulta apresentada/);assert.match(html,/2026-12-01 a 2026-12-03/);
 assert.match(html,/Sem registos no período/);assert.match(html,/data-report-xlsx/);
});
