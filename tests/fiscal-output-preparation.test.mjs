import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareProforma,proformaHTML} from '../src/proforma-preparation.js';
import {fiscalDocumentPrintHTML} from '../src/supabase-fiscal-ui.js';
const cart=[{productId:'a',quantity:2}],products=[{id:'a',name:'<script>fake</script>',priceCents:1000,stock:10,unit:'unit'}];
test('issued documents cannot be printed by unrestricted browser route',()=>assert.throws(()=>fiscalDocumentPrintHTML({document_number:'FT A/1',lines_snapshot:[]}),/fiscal_print_requires_authorized_device/));
test('proforma rendering is labelled and escapes product description',()=>{const html=proformaHTML({kind:'proforma_preparation',officialFiscal:false,business:'Loja',branch:'Filial',createdAt:'2026-12-03T00:00:00Z',lines:[{name:'<script>fake</script>',quantity:2,priceCents:1000,totalCents:2000}],subtotal:2000,discountCents:0,total:2000});assert.match(html,/SEM VALIDADE FISCAL/);assert.match(html,/&lt;script&gt;fake/);assert.doesNotMatch(html,/<script>fake/);});
test('proforma rejects empty cart and fiscal label',()=>{assert.throws(()=>prepareProforma({cart:[],products,discount:'0',business:'Loja',branch:'Filial',date:new Date()}));assert.throws(()=>proformaHTML({kind:'proforma_preparation',officialFiscal:true,lines:cart}));});
