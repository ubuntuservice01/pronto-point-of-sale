import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFiscalCounterCheck,renderFiscalCounterCheck} from '../src/fiscal-counter-integrity.js';
const row={id:'s',series_code:'2026A',document_type:'FT',status:'active',fiscal_year:2026,last_number:2,document_count:2,distinct_count:2,first_number:1,max_number:2,mismatches:0,valid:true,outside_exercise:false};
const r={business_id:'b',format:'pronto-fiscal-counter-check-v1',official_fiscal:false,current_year:2026,checked_at:'2026-12-03T00:00:00Z',series_count:1,invalid_count:0,outside_exercise_count:0,orphan_count:0,valid:true,rows:[row]};
test('reconciled report and scope',()=>{assert.match(renderFiscalCounterCheck(normalizeFiscalCounterCheck(r,'b')),/Sequência consistente/);assert.throws(()=>normalizeFiscalCounterCheck(r,'other'));});
test('missing sequence cannot be valid',()=>{assert.throws(()=>normalizeFiscalCounterCheck({...r,rows:[{...row,document_count:1}]},'b'));});
test('expired active series is shown without confusing count integrity',()=>{const x={...r,current_year:2027,outside_exercise_count:1,rows:[{...row,outside_exercise:true}]};assert.match(renderFiscalCounterCheck(normalizeFiscalCounterCheck(x,'b')),/Fora do exercício/);});
