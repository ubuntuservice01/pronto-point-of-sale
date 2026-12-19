import assert from 'node:assert/strict';
import test from 'node:test';
import {displayDay,searchResults} from '../src/ui/workspace.js';
import {MONEY} from '../src/supabase-shop-core.js';
import {saleMoney} from '../src/sale-workspace.js';
import {renderInventoryResults} from '../src/supabase-inventory-ui.js';

test('Portuguese search matches words, references and accents with a limited result set',()=>{
 const item={name:'Água mineral',hint:'Produto · AG-01',keywords:'Bebidas'};
 assert.deepEqual(searchResults([item],' AGUA ag-01  '),[item]);
 assert.equal(searchResults([item],'água leite').length,0);
 assert.equal(searchResults(new Array(30).fill(item),'bebidas').length,12);
});
test('Catalogue and checkout retain cents and group thousands',()=>{
 assert.match(MONEY(1245000),/^12\s450,00 MT$/);
 assert.match(saleMoney(140099),/^1\s400,99 MT$/);
 assert.equal(displayDay('2026-12-09'),'09/12/2026');
 assert.equal(displayDay(null),'');
});
test('Inventory state and category filters compose before pagination',()=>{
 const products=Array.from({length:60},(_,i)=>({name:'Óleo',code:'PR-'+i,active:true,unit:'l',stock:i%2,minStock:0,priceCents:12900,category:i>30?'Mercearia':'Outros'}));
 const rows=renderInventoryResults({products},'oleo','',{category:'Mercearia',state:'danger',page:1});
 assert.match(rows,/13–14 de 14/);
 assert.match(rows,/PR-58/);
 assert.doesNotMatch(rows,/PR-57|PR-30/);
 assert.match(rows,/data-inventory-page="2" disabled/);
});
