import test from 'node:test';
import assert from 'node:assert/strict';
import {initialiseFiscalProfile,fiscalRegimes} from '../src/fiscal-onboarding.js';
import {fiscalGuide,renderTaxAuthority} from '../src/tax-authority.js';
import {renderFiscalSettings} from '../src/supabase-fiscal-ui.js';

const choice={tax_regime:'small_taxpayer',effective_from:'2026-12-21'};
test('deferred registration is distinct from explicit non-registration for VAT',async()=>{
 assert.match(await initialiseFiscalProfile({},'shop',{}),/Configure/);
 assert.equal(fiscalRegimes.length,4);
 assert.match(renderFiscalSettings(),/value="" disabled selected>Seleccione o regime/);
 for(const [tax_regime] of fiscalRegimes){
  let saved;
  const client={
   fiscalSnapshot:async()=>({catalog:{as_of:'2026-12-21',active:[{treatment:'standard',effective_from:'2026-01-01',rate_bps:1600}],history:[]},
    settings:saved?{taxRegime:saved.tax_regime,effectiveFrom:saved.effective_from}:null,rules:[]}),
   saveFiscalSettings:async(id,data)=>{assert.equal(id,'shop');saved=data;}
  };
  assert.match(await initialiseFiscalProfile(client,'shop',{...choice,tax_regime}),/Regime confirmado/);
  assert.equal(saved.tax_regime,tax_regime);
 }
});
test('existing settings and category rules survive recovery, errors never grant activation',async()=>{
 let writes=0;
 for(const snapshot of [{settings:{}},{settings:null,rules:[{}]},null]){
  const client={fiscalSnapshot:async()=>snapshot,saveFiscalSettings:async()=>writes++};
  assert.match(await initialiseFiscalProfile(client,'shop',choice),/por confirmar/);
 }
 assert.equal(writes,0);
});
test('guide depends on role, active branch, authorisation and invoice series, never on an uploaded PDF',()=>{
 const context={grant:{role:'owner'},branding:{displayName:'Loja & Filhos',address:'Lichinga',nuit:'123456789'},
  fiscal:{settings:{taxRegime:'exempt'},workbench:{issuance_enabled:false},series:[{status:'active',document_type:'FT',branch_id:'A',fiscal_year:2026}]},today:'2026-12-21',branchId:'A'};
 assert.match(renderTaxAuthority(context),/value="Loja &amp; Filhos"/);
 assert.doesNotMatch(fiscalGuide(context),/Emissão fiscal activa/);
 context.fiscal.workbench.issuance_enabled=true;
 assert.match(fiscalGuide(context),/Emissão fiscal activa/);
 assert.equal(fiscalGuide(context,true),'');
 assert.doesNotMatch(fiscalGuide({...context,branchId:'B'}),/Emissão fiscal activa/);
 assert.equal(fiscalGuide({...context,grant:{role:'manager'}}),'');
 assert.match(fiscalGuide({...context,branding:null}),/Completar dados/);
 assert.match(fiscalGuide({...context,fiscal:null}),/Configurar regime/);
});
