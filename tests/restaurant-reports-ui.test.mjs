import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRestaurantReport,renderRestaurantReport,restaurantReportDocumentData,restaurantReportCSV,mountRestaurantReportPanel} from '../src/restaurant-reports-ui.js';
const scope={business:'b',branch:'f',from:'2026-12-01',to:'2026-12-03'};
const fixture=()=>({business_id:'b',branch_id:'f',start:scope.from,end:scope.to,timezone:'Africa/Maputo',scope:'operational_non_fiscal',
 totals:{paid_tabs:1,gross_sales_cents:35000,confirmed_returns_cents:0,average_ticket_cents:35000,opened_tabs:1,cancelled_tabs:0,with_table:1,without_table:0},
 kitchen:{ready_lines:1,timed_lines:1,average_minutes:12.5},
 qr_orders:{submitted:1,accepted:1,partially_accepted:0,rejected:0,pending:0,other:0,timed_decisions:1,average_decision_minutes:2},
 loyalty:{identified_members:1,new_to_branch:1,returning_to_branch:0,repeat_in_period:0,recorded_visits:1,eligible_cents:35000,average_eligible_cents:35000,points_granted:5,points_consumed:0,reward_requests:0,fulfilled_rewards:0,financial_impact_available:false,campaign_attribution_available:false},
 costs:{sales_count:1,complete_cost_sales:0,incomplete_cost_sales:1,known_cost_cents:0,estimated_cost_cents:null,net_sales_before_returns_cents:35000,estimated_contribution_before_returns_cents:null,basis:'current_lot_costs_not_frozen',ingredient_consumption_validated:false},
 by_day:[{day:'2026-12-02',paid_tabs:1,gross_sales_cents:35000}],by_table:[{table_name:'<img src=x onerror=alert(1)>',paid_tabs:1,gross_sales_cents:35000,average_visit_minutes:30}],
 by_hour:[{hour:12,paid_tabs:1,gross_sales_cents:35000}],by_product:[{product_name:'=1+1',quantity:1,gross_line_cents:35000}],
 by_sector:[{sector:'kitchen',ready_lines:1,timed_lines:1,average_minutes:12.5}],
 by_staff:[{staff_name:'Empregado',paid_tabs:1,paid_cents:35000,added_lines:1,delivered_lines:1,cancelled_lines:0}],
 recipe_costs:[{product_name:'Prato',revision:1,saved_at:'2026-12-01T00:00:00Z',selling_price_cents:35000,portion_cost_cents:null,indicative_margin_percent:null}]});
test('report rejects foreign scope and incomplete costs represented as a profit',()=>{
 const r=fixture();assert.equal(validateRestaurantReport(r,scope),r);
 assert.throws(()=>validateRestaurantReport({...r,branch_id:'other'},scope),/restaurant_report_invalid/);
 r.costs.estimated_cost_cents=0;assert.throws(()=>validateRestaurantReport(r,scope),/restaurant_report_invalid/);
});
test('report escapes HTML and CSV formulas, preserves unknown costs across document formats',()=>{
 const r=fixture();validateRestaurantReport(r,scope);
 const html=renderRestaurantReport(r);assert.match(html,/Clientes e fidelização/);assert.match(html,/Custos e contribuição estimada/);
 assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x/);assert.match(html,/data-restaurant-report-export="xlsx"/);
 const doc=restaurantReportDocumentData(r,'Filial A');assert.equal(doc.sections.find(x=>x.title==='Custos estimados').rows.find(x=>x[0]==='Custo estimado total')[1],'Sem dados');
 assert.ok(doc.sections.find(x=>x.title==='Notas de interpretação').rows.some(x=>x[0].includes('não lucro')));
 const csv=restaurantReportCSV(r,'Filial A','Empresa A');assert.match(csv,/"'=1\+1"/);assert.match(csv,/Documento/);assert.match(csv,/Sem dados/);
});
test('late response from a former branch cannot render or be exported',async()=>{
 let submit,click,release,current=true,exports=0;
 const button={disabled:false},status={textContent:''};
 const form={elements:{namedItem:name=>({value:name==='from'?scope.from:scope.to})},querySelector:()=>button,addEventListener:(name,fn)=>{submit=fn;}};
 const result={innerHTML:'',replaceChildren(){this.innerHTML='';},addEventListener:(name,fn)=>{click=fn;}};
 const panel={isConnected:true,querySelector:s=>s.includes('form')?form:s.includes('status')?status:result};
 const client={restaurantReports:()=>new Promise(resolve=>{release=resolve;})};
 mountRestaurantReportPanel(panel,{client,business:'b',branch:'f',isCurrent:()=>current,onExport:async()=>{exports++;}});
 const evt={preventDefault(){},stopPropagation(){}};
 const p=submit(evt);current=false;release(fixture());await p;
 assert.equal(result.innerHTML,'');
 await click({...evt,target:{closest:()=>({dataset:{restaurantReportExport:'xlsx'}})}});
 assert.equal(exports,0);
});
