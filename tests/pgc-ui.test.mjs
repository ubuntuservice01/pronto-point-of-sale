import test from 'node:test';
import assert from 'node:assert/strict';
import {filterPGCAccounts,renderPGC} from '../src/supabase-fiscal-ui.js';
const accounts=[{code:'1',name:'Meios financeiros',official:true,active:true,postable:false},{code:'1.1',name:'Caixa',parent_code:'1',official:true,active:true,postable:true},{code:'4.4.3.3.1',name:'Operações gerais',parent_code:'4.4.3.3',official:true,active:true,postable:true}];
test('search ignores accents and filters classes',()=>{assert.equal(filterPGCAccounts(accounts,'operacoes','4').length,1);assert.equal(filterPGCAccounts(accounts,'caixa','4').length,0);});
test('requires explicit regime selection',()=>assert.match(renderPGC({pgc:{plan:null,accounts:[]}}),/name="confirmed" required/));
test('PGC table and subaccount form present for owner',()=>{const h=renderPGC({pgc:{plan:{regime:'PGC-PE'},accounts}});assert.match(h,/Caixa/);assert.match(h,/shop-pgc-subaccount/);assert.equal(renderPGC({pgc:{plan:{regime:'PGC-PE'},accounts}},'cashier'),'');});
test('account name escaped',()=>{const h=renderPGC({pgc:{plan:{regime:'PGC-PE'},accounts:[{code:'1.1',name:'<script>bad</script>',official:true,active:true,postable:true}]}});assert.doesNotMatch(h,/<script>/);assert.match(h,/&lt;script&gt;/);});
