import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFiscalCompliance,complianceRecordInput,renderFiscalCompliance} from '../src/admin-fiscal-compliance.js';
const platform={revision:0,stage:'preparation',recorded_at:null,evidence_reference:null,version_reference:null,reason:null};
const snapshot={platform,totals:{businesses:0,active_businesses:0,enabled_businesses:0,configured_businesses:0,series:0,active_series:0,accounting_plans:0,issued_documents:0,gl_entries:0},businesses:[],history:[],page:0,page_size:50,certification_verified:false,preapproval_locked:true,checked_at:'2026-12-03T00:00:00Z'};
test('initial state is blocked, no certification or fictional decisions',()=>{assert.equal(normalizeFiscalCompliance(snapshot),snapshot);assert.match(renderFiscalCompliance(snapshot),/Emissão oficial bloqueada/);assert.throws(()=>normalizeFiscalCompliance({...snapshot,certification_verified:true}));});
test('unexpected release state produces warning',()=>{assert.match(renderFiscalCompliance({...snapshot,preapproval_locked:false}),/estado de bloqueio inesperado/);});
test('review cannot authorize issuance',()=>{const f=new Map([['stage','submitted'],['evidence','Dossier QA'],['version','0.13.0'],['reason','Referência de teste fictício']]);assert.equal(complianceRecordInput(platform,f).p_stage,'submitted');f.set('stage','approved');assert.throws(()=>complianceRecordInput(platform,f));});
test('metadata is escaped',()=>{const p={...platform,reason:'<script>alert(1)</script>'};assert.ok(!renderFiscalCompliance({...snapshot,platform:p}).includes('<script>'));});

test('archive status and reported revision do not become certification or an admin decision',()=>{
 const archive={enabled:true,reported_version:'0.13.0',reported_revision:'b'.repeat(40),report_recorded_at:'2026-12-20T00:00:00Z'};
 const result=normalizeFiscalCompliance({...snapshot,archive});
 assert.equal(result.platform.revision,0);
 const html=renderFiscalCompliance(result);
 assert.match(html,/Arquivo de comprovativos · Activo/);
 assert.match(html,/contacto telefónico/);
 assert.match(html,/bbbbbbbb/);
 assert.match(html,/Emissão oficial bloqueada/);
 assert.doesNotMatch(html,/value="approved"/);
 for(const bad of [{enabled:'true'},{reported_revision:'<script>'},{report_recorded_at:null},{reported_version:'wrong'}]){
  assert.throws(()=>normalizeFiscalCompliance({...snapshot,archive:{...archive,...bad}}));
 }
 const off=normalizeFiscalCompliance({...snapshot,archive:{enabled:false,reported_version:null,reported_revision:null,report_recorded_at:null}});
 assert.doesNotMatch(renderFiscalCompliance(off),/contacto telefónico/);
});
