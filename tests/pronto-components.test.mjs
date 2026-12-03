import test from 'node:test';
import assert from 'node:assert/strict';
import {prontoCard,prontoButton,prontoForm,prontoField,prontoTable,prontoKPI,prontoKPIGroup,showConfirmModal,showPromptModal,closeModal} from '../src/ui/pronto-components.js';
import * as modal from '../src/ui/pronto-modal.js';
import {financeSummary} from '../src/supabase-reports-ui.js';
test('Reusable cards and controls escape text, preserve action hooks and default to non-submit',()=>{
 assert.match(prontoCard({title:'<script>',description:'A & B',bodyHTML:'<p>Trusted</p>'}),/&lt;script&gt;.*A &amp; B.*<p>Trusted<\/p>/);
 assert.match(prontoButton({label:'Save',attributes:{'data-shop-action':'save','aria-label':'A " B'}}),/type="button".*data-shop-action="save".*A &quot; B/);
 assert.match(prontoButton({label:'Save',type:'submit',busy:true}),/disabled aria-busy="true"/);
 assert.throws(()=>prontoButton({attributes:{onclick:'alert(1)'}}),/pronto_component_attribute/);
 assert.throws(()=>prontoButton({attributes:{type:'submit'}}),/pronto_component_attribute/);
 assert.match(prontoField({name:'name',label:'Nome',value:'"><img>',required:true}),/value="&quot;&gt;&lt;img&gt;" required/);
 assert.match(prontoForm({attributes:{'data-shop-form':'test'},bodyHTML:'<input name="x">'}),/data-shop-form="test"><input name="x">/);
});
test('Report table and KPI preserve source data, including unavailable values and empty rows',()=>{
 assert.match(prontoTable({columns:['Nome','Valor'],rows:[['<img>','—']]}),/scope="col".*&lt;img&gt;.*—/);
 assert.match(prontoTable({columns:['Nome'],rows:[]}),/colspan="1">Sem registos/);
 assert.throws(()=>prontoTable({columns:['Nome'],rows:[['A','B']]}),/pronto_component_table/);
 assert.match(prontoKPI({label:'Saldo',value:'-10 MT',tone:'warning'}),/data-tone="warning".*-10 MT/);
 assert.match(prontoKPIGroup({items:[['Vendas','0 MT']]}),/<dl.*<dt>Vendas<\/dt><dd>0 MT<\/dd>/);
 assert.match(financeSummary('Resumo',[['Vendas','0 MT'],['Resultado','—']]),/class="finance-kpis".*class="finance-kpi".*0 MT.*—/);
});
test('Pronto Modal uses the existing single-dialog service without another modal stack',()=>{
 assert.equal(showConfirmModal,modal.showConfirmModal);
 assert.equal(showPromptModal,modal.showPromptModal);
 assert.equal(closeModal,modal.closeModal);
});
