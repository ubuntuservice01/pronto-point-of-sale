import test from 'node:test';
import assert from 'node:assert/strict';
import {hrOverview,renderHrContent,hrMonthRange} from '../src/human-resources.js';
test('HR requests preserve owner and staff distinctions with central activation',()=>{
 const rows=[{id:'a',kind:'vacation',status:'pending',start_date:'2026-12-01',end_date:'2026-12-02',reason:'<script>'}];
 assert.deepEqual(hrOverview(rows),{total:1,pending:1,approved:0,rejected:0});
 const owner=renderHrContent({owner:true,enabled:true,month:'2026-12',rows});
 assert.match(owner,/Super Admin/);assert.match(owner,/data-hr-id="a"/);assert.doesNotMatch(owner,/data-hr-enable|<script>/);
 const employee=renderHrContent({owner:false,enabled:true,month:'2026-12',rows});
 assert.match(employee,/Nova solicitação/);assert.doesNotMatch(employee,/data-hr-id|data-hr-enable/);
 assert.doesNotMatch(renderHrContent({owner:true,enabled:false,month:'2026-12',rows}),/data-hr-id/);
 assert.deepEqual(hrMonthRange('2028-02'),{from:'2028-02-01',to:'2028-02-29'});
});
test('salary balances display server values without payment actions',()=>{
 const html=renderHrContent({owner:false,enabled:true,month:'2026-12',rows:[],salaryBalances:[{net_cents:100000,paid_cents:25000,balance_cents:75000,payment_status:'partial'}]});
 assert.match(html,/Parcialmente pago/);assert.match(html,/750,00 MT/);assert.doesNotMatch(html,/data-hr-enable/);
});
