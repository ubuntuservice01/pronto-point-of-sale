import test from 'node:test';
import assert from 'node:assert/strict';
import {hrOverview,renderHrContent} from '../src/human-resources.js';
const rows=[{id:'a',kind:'vacation',status:'approved',start_date:'2026-12-01',end_date:'2026-12-02',reason:'Aprovada'},{id:'b',kind:'leave',status:'pending',start_date:'2026-12-03',end_date:'2026-12-03',reason:'Pendente'}];
test('HR shows loaded status totals and pending requests first',()=>{
 assert.deepEqual(hrOverview(rows),{total:2,pending:1,approved:1,rejected:0});
 const html=renderHrContent({owner:true,enabled:true,month:'2026-12',rows,truncated:true});
 assert.match(html,/hr-overview/);assert.match(html,/primeiros 200/);
 assert.ok(html.indexOf('data-hr-id="b"')<html.indexOf('hr-state-approved'));
 assert.doesNotMatch(renderHrContent({owner:false,enabled:false,month:'2026-12',rows}),/data-hr-id|data-hr-enable/);
});
