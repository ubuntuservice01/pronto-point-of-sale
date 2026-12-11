import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInvoiceRegister,validateInvoiceRegister,invoiceRegisterCSV,invoiceRegisterDocumentData,renderInvoiceRegister} from '../src/supabase-fiscal-ui.js';
const x={id:'qa',type:'FT',number:'FT QA/1',date:'2026-01-01',currency:'MZN',net_cents:'10000',vat_cents:'1600',total_cents:'11600',customer_name:'=1+1'};
const r={kind:'invoice_register',type:'all',from:'2026-01-01',to:'2026-01-31',currency:'MZN',complete:true,invalid_count:0,row_count:1,net_cents:'10000',vat_cents:'1600',total_cents:'11600',rows:[x]};
test('exact totals and invoice type',()=>{assert.equal(validateInvoiceRegister(r),true);assert.equal(invoiceRegisterDocumentData(r).sections[0].rows[0][12],116);});
test('invalid totals and truncation blocked',()=>{assert.throws(()=>validateInvoiceRegister({...r,complete:false}));assert.throws(()=>validateInvoiceRegister({...r,total_cents:'1'}));});
test('CSV formula injection escaped',()=>assert.match(invoiceRegisterCSV(r),/"'=1\+1"/));
test('owner only and date validation',()=>{assert.equal(renderInvoiceRegister({},'cashier'),'');assert.throws(()=>parseInvoiceRegister([['from','2026-02-30'],['to','2026-03-01']]));});

test('reconciliation checks partial payment and discrepancy',()=>{const row={...x,credit_cents:'0',debit_cents:'0',adjusted_cents:'11600',documented_cents:'5800',recorded_cents:'5800',missing_receipt_cents:'0',balance_cents:'5800',excess_cents:'0',receipt_count:1,operational_reversal:false,evidence_invalid:false,settlement_status:'partial',rectification_status:'none'};const data={...r,settlement_version:1,as_of:r.to,settlement_filter:'all',legal_cancellation_confirmed:false,rows:[row]};assert.equal(validateInvoiceRegister(data),true);assert.match(invoiceRegisterCSV(data),/Parcialmente paga/);assert.equal(invoiceRegisterDocumentData(data).sections.length,2);assert.throws(()=>validateInvoiceRegister({...data,rows:[{...row,settlement_status:'paid'}]}));});
