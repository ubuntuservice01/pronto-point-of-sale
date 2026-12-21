import test from 'node:test';
import assert from 'node:assert/strict';
import {installation,terminalMessage} from '../src/pos-terminals.js';
import {prepareAdminProvisioning} from '../src/supabase-admin-dashboard.js';

test('Um navegador mantém o mesmo terminal e exige armazenamento persistente',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const first=installation(storage);
 assert.match(first,/^pronto-pos\/[0-9a-f-]{36}$/);
 assert.equal(installation(storage),first);
 assert.equal(installation(null),'');
 assert.equal(installation({getItem(){throw Error()}}),'');
 assert.match(terminalMessage({detail:'terminal_limit'}),/Definições → Terminais/);
 assert.match(terminalMessage({detail:'terminal_revoked'}),/removido/);
});

test('Super Admin define preço, prazo e capacidade de cada variante',()=>{
 const plan=limit=>prepareAdminProvisioning({dataset:{provisionAction:'plan_create'}},
  class {get(key){return {name:'Filiais',price_mzn:'12000,00',duration_days:'90',terminal_limit:limit}[key]}}).data;
 assert.deepEqual(plan('8'),{name:'Personalizado · Filiais · 8 terminais',price_cents:1200000,duration_days:90});
 assert.equal(plan('1').name,'Personalizado · Filiais · 1 terminal');
 for(const n of ['0','-1','0.5','abc','2147483648'])assert.throws(()=>plan(n),/invalid_plan/);
});
