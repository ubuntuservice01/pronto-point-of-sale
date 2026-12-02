import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCorrectionRegister,invoiceRegisterCSV,invoiceRegisterDocumentData} from '../src/supabase-fiscal-ui.js';
const x={id:'a',type:'NC',number:'NC QA/1',date:'2026-01-01',currency:'MZN',net_cents:'10000',vat_cents:'1600',total_cents:'11600',original_id:'ft',original_number:'FT QA/1',original_type:'FT',reason:'=QA motivo',settlement_only:false};
const y={...x,id:'b',type:'RC',number:'RC QA/1',net_cents:'20000',vat_cents:'0',total_cents:'20000',payment_id:'payment',settlement_only:true};
const r={kind:'correction_register',type:'all',from:'2026-01-01',to:'2026-01-31',currency:'MZN',complete:true,invalid_count:0,row_count:2,nc_count:1,nd_count:0,rc_count:1,nc_net:'10000',nc_vat:'1600',nc_total:'11600',nd_net:'0',nd_vat:'0',nd_total:'0',rc_total:'20000',adjustment_net:'-10000',adjustment_vat:'-1600',adjustment_total:'-11600',rows:[x,y]};
test('notes and settlements kept separate',()=>{assert.equal(validateCorrectionRegister(r),true);const s=invoiceRegisterDocumentData(r).sections;assert.equal(s[0].rows[0][15],116);assert.equal(s[1].rows[0][15],'');assert.equal(s[1].rows[0][16],200);});
test('reject wrong VAT, totals and partial export',()=>{assert.throws(()=>validateCorrectionRegister({...r,rows:[x,{...y,vat_cents:'1'}]}));assert.throws(()=>validateCorrectionRegister({...r,adjustment_vat:'0'}));assert.throws(()=>validateCorrectionRegister({...r,complete:false}));});
test('reject missing original, protect CSV formula',()=>{assert.throws(()=>validateCorrectionRegister({...r,rows:[{...x,original_number:null},y]}));assert.match(invoiceRegisterCSV(r),/"'=QA motivo"/);});
