import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFiscalMonitor,renderFiscalMonitor} from '../src/fiscal-monitor.js';
const empty={page:0,total:0,critical:0,high:0,stale:true,items:[],history:[],selected:null,latest_at:null};
test('no scan is not a clean report',()=>{assert.match(renderFiscalMonitor(normalizeFiscalMonitor(empty)),/Não é possível avaliar irregularidades/);assert.throws(()=>normalizeFiscalMonitor({...empty,stale:false}));});
test('stale scan and findings remain visible',()=>{const run={id:1,checked_at:'2026-12-03T00:00:00Z',businesses_checked:1,series_checked:1};const r=normalizeFiscalMonitor({...empty,selected:run,latest_at:run.checked_at,total:1,critical:1,items:[{code:'duplicate_numbers',severity:'critical',occurrences:2,business_name:'<img>',series_label:'FT A'}],history:[{...run,total:1}]});const html=renderFiscalMonitor(r);assert.match(html,/ATENÇÃO/);assert.match(html,/Numeração duplicada/);assert.match(html,/&lt;img&gt;/);assert.doesNotMatch(html,/<img>/);});
test('reject inconsistent counts',()=>assert.throws(()=>normalizeFiscalMonitor({...empty,total:2,critical:1})));
