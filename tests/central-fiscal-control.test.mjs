import test from 'node:test';
import assert from 'node:assert/strict';
import {seriesCanActivate,fiscalControlInput,fiscalControlSample} from '../src/central-fiscal-control.js';
const row={id:'12345678-1234-1234-1234-123456789abc',status:'draft',last_number:0,docs:0,fiscal_year:2026,scope_active:true,health:{consistent:true}};
test('only eligible draft can be activated',()=>{assert.ok(seriesCanActivate(row,2026));assert.equal(seriesCanActivate({...row,docs:1},2026),false);assert.equal(seriesCanActivate({...row,scope_active:false},2026),false);assert.equal(seriesCanActivate(row,2027),false);});
test('series actions cannot alter counter or reopen series',()=>{const fd=new Map([['action','activate'],['evidence','QA ref'],['reason','QA demonstration only']]);assert.equal(fiscalControlInput(fd,row,'series',2026).p_expected_number,0);assert.throws(()=>fiscalControlInput(fd,{...row,status:'closed'},'series',2026));fd.set('action','reset');assert.throws(()=>fiscalControlInput(fd,row,'series',2026));});
test('all document examples are preview-only, no issued number',()=>{for(const t of ['FT','FR','RC','NC','ND']){const d=fiscalControlSample(t,2026);assert.equal(d.preview,true);assert.equal(d.document_number,null);assert.equal(d.net_cents+d.vat_cents,d.total_cents);}});
test('model review never authorizes certification',()=>{const fd=new Map([['action','approve'],['evidence','QA ref'],['reason','QA demonstration only'],['version','QA-v1']]);assert.throws(()=>fiscalControlInput(fd,{document_type:'FT',revision:0},'model',2026));});
