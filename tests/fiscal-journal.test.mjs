import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFiscalJournal,renderFiscalJournal,journalExport} from '../src/fiscal-journal.js';
const r={format:'pronto-electronic-journal-v1',official_fiscal:false,business_id:'b',before:null,next_before:null,checked_at:'2026-12-03T00:00:00Z',integrity:{business_id:'b',algorithm:'SHA-256',version:1,valid:true,head_matches:true,last_hash:'0'.repeat(64),event_count:0,sealed_count:0,legacy_count:0,unsealed_count:0,invalid_count:0,last_sequence:0},documents:{count:0,missing:0,duplicate:0,mismatch:0,orphan_events:0},rows:[]};
test('empty journal does not claim certification',()=>{assert.match(renderFiscalJournal(normalizeFiscalJournal(r,'b')),/Não é ficheiro oficial/);assert.equal(journalExport(r).partial_page,true);assert.throws(()=>normalizeFiscalJournal({...r,official_fiscal:true},'b'));assert.throws(()=>normalizeFiscalJournal(r,'other'));});
test('missing document event remains visible',()=>{const x=normalizeFiscalJournal({...r,documents:{...r.documents,count:1,missing:1}},'b');assert.match(renderFiscalJournal(x),/divergências detectadas/);});
test('contradictory integrity and pagination rejected',()=>{assert.throws(()=>normalizeFiscalJournal({...r,integrity:{...r.integrity,unsealed_count:1}},'b'));assert.throws(()=>normalizeFiscalJournal({...r,next_before:1},'b'));});
