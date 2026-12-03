import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRegulatoryModel,renderRegulatoryModelGallery,summarizeFiscalTax,renderTaxBreakdown} from '../src/fiscal-regulatory-models.js';
const row={rate_bps:1600,net_cents:10000,vat_cents:1600,total_cents:11600};
const d={net_cents:20000,vat_cents:1600,total_cents:21600,lines_snapshot:[row,{rate_bps:0,net_cents:10000,vat_cents:0,total_cents:10000,exemption_reason:'Isento <teste>'}]};
test('summarizes exact snapshot amounts by tax rate',()=>{assert.equal(summarizeFiscalTax(d).length,2);assert.equal(summarizeFiscalTax(d)[1].vat_cents,1600);assert.match(renderTaxBreakdown(d),/&lt;teste&gt;/);assert.equal(summarizeFiscalTax({...d,total_cents:1}),null);});
test('specimens have explicit non-fiscal labels and no fabricated identifiers',()=>{for(const id of ['original_sale','original_return','copy','training','proforma','invoice','invoice_receipt','receipt','credit_note','debit_note']){const h=renderRegulatoryModel(id);assert.match(h,/SEM VALOR FISCAL/);assert.match(h,/Por preencher via integração autorizada/);assert.doesNotMatch(h,/<img|<script|<button|<form/);}assert.match(renderRegulatoryModelGallery(),/Anexo II/);});
test('receipt avoids new VAT',()=>{assert.match(renderRegulatoryModel('receipt'),/não gera novo IVA/);assert.doesNotMatch(renderRegulatoryModel('receipt'),/Discriminação de IVA/);});
