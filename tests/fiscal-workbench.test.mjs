import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalDocumentBody,fiscalDocumentPrintHTML,renderFiscalWorkbench,renderFiscalSeries} from '../src/supabase-fiscal-ui.js';
const data={document_type:'FR',preview:true,business_id:'demo',document_date:'2026-12-02',seller_snapshot:{name:'<script>alert(1)</script>',nuit:'123456789'},customer_snapshot:{name:'Cliente'},lines_snapshot:[{description:'Produto',qty:1,unit_price_cents:11600,rate_bps:1600,net_cents:10000,vat_cents:1600,total_cents:11600}],net_cents:10000,vat_cents:1600,total_cents:11600,payment_snapshot:{method:'cash',amount_cents:11600}};
test('preview labelled and escaped',()=>{const html=fiscalDocumentBody(data);assert.match(html,/SEM VALOR FISCAL/);assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;script&gt;/);});
test('only explicit non-fiscal preview can be printed; RC settlement does not create VAT',()=>{const html=fiscalDocumentPrintHTML({...data,document_type:'RC',preview:true});assert.match(html,/Guardar PDF/);assert.match(html,/Não representa uma nova venda/);assert.match(html,/SEM VALOR FISCAL/);assert.throws(()=>fiscalDocumentPrintHTML({...data,document_type:'RC',preview:false,document_number:'RC A/1'}),/fiscal_print_requires_authorized_device/);assert.throws(()=>fiscalDocumentPrintHTML({...data,preview:true,document_number:'RC A/1'}),/fiscal_print_requires_authorized_device/);});
test('release gate hides issuance',()=>{const fiscal={series:[{id:'s',document_type:'FR',status:'active',fiscal_year:2026,series_code:'A'}],workbench:{sales:[{id:'x',document_type:'FR'}],payments:[],documents:[],issuance_enabled:false}};const html=renderFiscalWorkbench(fiscal);assert.match(html,/Dados fiscais \/ pré-visualizar/);assert.match(html,/shop-fiscal-identity-open/);assert.doesNotMatch(html,/shop-fiscal-issue/);});
test('draft series activation is reserved to Super Admin, owner can prepare and close',()=>{
 const html=renderFiscalSeries({series:[{id:'s',status:'draft',series_code:'A',document_type:'FR'}]},'owner');
 assert.doesNotMatch(html,/shop-fiscal-series-activate/);
 assert.match(html,/Aguarda activação técnica pelo Super Admin/);
 assert.match(html,/shop-fiscal-series-create/);
 assert.match(html,/shop-fiscal-series-close/);
});
