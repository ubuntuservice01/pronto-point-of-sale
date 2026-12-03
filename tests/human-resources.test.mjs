import test from 'node:test';
import assert from 'node:assert/strict';
import {hrMonthRange,hrCalendar,hrRequestFields,hrDecisionFields,renderHrContent} from '../src/human-resources.js';
test('HR request periods and decision validation',()=>{
 assert.deepEqual(hrMonthRange('2028-02'),{from:'2028-02-01',to:'2028-02-29'});
 assert.throws(()=>hrMonthRange('2026-13'));
 assert.throws(()=>hrRequestFields({kind:'vacation',start_date:'2026-02-30',end_date:'2026-03-01',reason:'Teste'}));
 assert.throws(()=>hrRequestFields({kind:'vacation',start_date:'2026-12-02',end_date:'2026-12-01',reason:'Teste'}));
 assert.throws(()=>hrDecisionFields('rejected',''));
 assert.deepEqual(hrDecisionFields('approved',' '),{status:'approved',decision_note:''});
});
test('Calendar overlaps and role-specific request controls',()=>{
 const rows=[{id:'a',requester_id:'b',kind:'vacation',start_date:'2026-11-30',end_date:'2026-12-02',status:'approved',reason:'<script>'},{id:'c',requester_id:'b',kind:'vacation',start_date:'2026-12-02',end_date:'2026-12-03',status:'pending',reason:'Teste'}];
 assert.deepEqual(hrCalendar('2026-12',rows).find(x=>x?.number===2),{date:'2026-12-02',number:2,approved:1,pending:1});
 const html=renderHrContent({owner:true,enabled:true,month:'2026-12',rows,names:{b:'Pessoa'}});
 assert.match(html,/Aprovar/);assert.match(html,/Pessoa/);assert.doesNotMatch(html,/<script>/);assert.doesNotMatch(html,/Nova solicitação/);
 const employee=renderHrContent({owner:false,enabled:true,month:'2026-12',rows});
 assert.match(employee,/Nova solicitação/);assert.doesNotMatch(employee,/data-hr-enable|value="approved"/);
 assert.doesNotMatch(renderHrContent({owner:false,enabled:false,month:'2026-12',rows}),/Nova solicitação/);
});
