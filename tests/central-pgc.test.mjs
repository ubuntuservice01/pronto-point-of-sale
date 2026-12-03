import test from 'node:test';
import assert from 'node:assert/strict';
import {filterPGC,reviewPGCInput,renderPGCRows} from '../src/central-pgc.js';
const rows=[{code:'1.1',name:'Caixa',source_kind:'official',postable:true},{code:'4.1.1',name:'Clientes c/c',source_kind:'official',postable:true},{code:'2.1',name:'Inventário',source_kind:'technical',postable:false}];
test('search ignores accents and filters class and kind',()=>{assert.deepEqual(filterPGC(rows,'inventario'),[rows[2]]);assert.deepEqual(filterPGC(rows,'','4','postable'),[rows[1]]);});
test('review cannot publish a new catalogue',()=>{const fd=new Map([['stage','review_requested'],['legal','Referência QA'],['version','QA-v2'],['reason','Exemplo de teste sem publicação']]);assert.equal(reviewPGCInput({revision:0},fd).p_stage,'review_requested');fd.set('stage','publish');assert.throws(()=>reviewPGCInput({revision:0},fd));});
test('escape account names',()=>{assert.ok(!renderPGCRows([{...rows[0],name:'<script>bad()</script>'}]).includes('<script>'));});
