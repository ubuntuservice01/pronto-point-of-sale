import test from 'node:test';
import assert from 'node:assert/strict';
import {establishmentFields,establishmentType} from '../src/establishment.js';
import {renderProvisioningForms} from '../src/supabase-admin-forms.js';
import {confirmSelfServiceActivation} from '../src/self-service-activation.js';
import {shopDestination,shopStartView,shopNavigation} from '../src/shop-navigation.js';
import {normalizeMerchantSnapshot} from '../src/supabase-shop-core.js';
import {readMedicineFields} from '../src/pharmacy.js';
import {saleCatalogProducts} from '../src/sale-catalog-preferences.js';
import {saleProduct} from '../src/sale-workspace.js';
import {renderRestaurantTabs} from '../src/restaurant-tabs-ui.js';

test('Owner registration and Super Admin agree on the stored type for every activity',()=>{
 const labels=establishmentFields();
 const admin=renderProvisioningForms('businesses',{});
 const values=s=>[...s.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
 assert.match(labels,/select name="industry"/);
 assert.match(admin,/select name="business_type"/);
 assert.deepEqual(values(admin),['general','grocery','hardware','fashion','cosmetics','other','restaurant','bar','pharmacy']);
 assert.deepEqual(values(labels).map(establishmentType),values(admin).map(establishmentType));
 assert.equal(establishmentType('Bar'),'restaurant');
 assert.equal(establishmentType('Farmácia'),'pharmacy');
 assert.equal(establishmentType('Loja'),'general');
 assert.equal(establishmentType('unrecognised'),'other');
});

test('An existing owner grant with a different sector cannot be reported as a successful activation',async()=>{
 const id='12345678-1234-4234-8234-012345678901';
 const now=Date.now(),expires=new Date(now+10*86400000).toISOString();
 const api={async account(){return {grants:[{id,role:'owner',businessType:'general'}]};},
  async myTrialStatus(){return {is_trial:true,expired:false,started_at:new Date(now).toISOString(),trial_expires_at:expires,expires_at:expires};}};
 await assert.rejects(confirmSelfServiceActivation(api,{expectedBusinessId:id,expectedType:'pharmacy',now}),/activation_type_mismatch/);
 assert.equal((await confirmSelfServiceActivation(api,{expectedType:'general',now})).businessId,id);
});

test('Old shortcuts, saved modules and direct navigation never grant specialist access to retail',()=>{
 for(const businessType of ['general','other','grocery','hardware','fashion','cosmetics','unknown',undefined]){
  for(const role of ['owner','manager','cashier','finance','stock']){
   const grant={role,businessType};
   for(const modules of [null,undefined,[],['restaurant']]){
    const allowed=shopNavigation(role,businessType,modules).map(([v])=>v);
    for(const view of ['restaurant','counter','kitchen','pharmacy','trace']){
     assert.equal(shopDestination(view,grant,modules),null);
     assert.ok(!allowed.includes(view));
     assert.equal(shopStartView(grant,[{role,startView:view}],modules),role==='finance'?'history':role==='stock'?'products':'sell');
    }
   }
  }
 }
 const grant={businessType:'restaurant',role:'cashier'};
 assert.equal(shopDestination('sell',grant,null),'restaurant');
 assert.equal(shopDestination('kitchen',grant,[]),null);
 assert.equal(shopDestination('pharmacy',grant,null),null);
 assert.equal(shopDestination('restaurant',{...grant,businessType:'pharmacy'},null),null);
 assert.equal(shopDestination('sell',{...grant,role:'stock'},null),null);
});

test('Pharmacy search tolerates accents, shows lot expiry, and limits stock to eligible batches',()=>{
 const item={id:'a',name:'Exemplo',price_cents:5000,stock:20,min_stock:1,unit:'caixa',
  medicine:{active_ingredient:'Composto Á',strength:'500 mg',dosage_form:'Comprimido',presentation:'10 unidades'},
  sale_lot:{lot_number:'A01',expires_on:'2027-11-29',qty:2,available:5},requires_prescription:true};
 const {products}=normalizeMerchantSnapshot({branches:[],recent_sales:[],cash_sessions:[],
  products:[item,{...item,id:'b',sale_lot:null},{...item,id:'c',stock:1}]});
 assert.deepEqual(products.map(p=>p.availableStock),[5,0,1]);
 for(const query of ['COMPOSTO A','500 mg','comprimido','10 unidades'])assert.equal(saleCatalogProducts(products,query).length,3);
 const rendered=saleProduct(products[0],0,false);
 assert.match(rendered,/Sob receita/);
 assert.match(rendered,/Lote A01 · Val. 29\/11\/2027/);
 assert.match(saleProduct(products[1],0,false),/disabled.*Sem lote disponível/);
 assert.match(saleProduct(products[0],5,false),/disabled.*Limite atingido/);
});

test('The hygiene form does not submit stale prescription data or accept a medicine category',()=>{
 const form=new FormData();
 form.set('pharmacy_kind','hygiene');form.set('category','Medicamentos');form.set('requires_prescription','on');
 assert.throws(()=>readMedicineFields(form),/higiene/);
 form.set('category','Produtos de higiene');form.set('unit','un');
 const details=readMedicineFields(form);
 assert.equal(details.requires_prescription,false);
 assert.equal(details.dosage_form,'Artigo de higiene');
});

test('Bar opens a walk-in order, retains counter bills, and excludes tables from its list',()=>{
 const tab={state:'open',opened_at:'2026-12-19T06:00:00Z',total_cents:3000,items:[]};
 const snapshot={tables:[{id:'m1',name:'Mesa 01',occupied:true}],tabs:[
  {...tab,id:'t',table_id:'m1',label:'Mesa 01'},{...tab,id:'b',table_id:null,label:'Pedido 15'}]};
 const args={snapshot,view:'restaurant',role:'cashier',products:[],tableMap:true,serviceMode:'counter',defaultService:'tables'};
 const html=renderRestaurantTabs(args);
 assert.match(html,/data-serve="counter" aria-pressed="true"/);
 assert.match(html,/data-restaurant-select="tab:b"/);
 assert.doesNotMatch(html,/data-restaurant-select="tab:t"|name="table_id"|data-serve-default/);
 assert.match(renderRestaurantTabs({...args,role:'owner'}),/data-serve-default/);
 assert.match(renderRestaurantTabs({...args,serviceMode:'tables'}),/data-restaurant-select="table:m1"/);
});
