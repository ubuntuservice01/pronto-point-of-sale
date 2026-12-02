import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInvoiceRegister,validateInvoiceRegister,invoiceRegisterCSV,invoiceRegisterDocumentData,renderInvoiceRegister} from '../src/supabase-fiscal-ui.js';
const x={id:'qa',type:'FT',number:'FT QA/1',date:'2026-01-01',currency:'MZN',net_cents:'10000',vat_cents:'1600',total_cents:'11600',customer_name:'=1+1'};
const r={kind:'invoice_register',type:'all',from:'2026-01-01',to:'2026-01-31',currency:'MZN',complete:true,invalid_count:0,row_count:1,net_cents:'10000',vat_cents:'1600',total_cents:'11600',rows:[x]};
test('exact totals and invoice type',()=>{assert.equal(validateInvoiceRegister(r),true);assert.equal(invoiceRegisterDocumentData(r).sections[0].rows[0][12],116);});
test('invalid totals and truncation blocked',()=>{assert.throws(()=>validateInvoiceRegister({...r,complete:false}));assert.throws(()=>validateInvoiceRegister({...r,total_cents:'1'}));});
test('CSV formula injection escaped',()=>assert.match(invoiceRegisterCSV(r),/"'=1\+1"/));
test('owner only and date validation',()=>{assert.equal(renderInvoiceRegister({},'cashier'),'');assert.throws(()=>parseInvoiceRegister([['from','2026-02-30'],['to','2026-03-01']]));});
