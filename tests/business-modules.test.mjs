import test from 'node:test';
import assert from 'node:assert/strict';
import {BUSINESS_MODULE_PRESETS,normalizeBusinessModules} from '../src/business-modules.js';
import {renderOwnerSettings,renderShopScreen} from '../src/supabase-shop-ui.js';

function renderMenu(role,enabledModules,businessType='general'){
 const grant={id:'shop',name:'Negócio',role,businessType};
 return renderShopScreen({
  account:{userId:'user',email:'user@example.test'},grants:[grant],grant,
  branches:[{id:'branch',name:'Principal'}],branchId:'branch',
  data:{products:[],sessions:[],sales:[]},cart:[],view:'history',method:'cash',enabledModules
 });
}

test('module presets trim desktop and mobile navigation while preserving role restrictions',()=>{
 const settings=Object.fromEntries(BUSINESS_MODULE_PRESETS.map(preset=>[preset.id,preset.modules]));
 for(const type of ['general','grocery','hardware','fashion','cosmetics','other','pharmacy','unknown']){
  for(const modules of [undefined,null,settings.restaurant]){
   assert.doesNotMatch(renderMenu('owner',modules,type),/data-shop-view="(?:restaurant|kitchen|counter)"/);
  }
 }
 assert.match(renderMenu('owner',null,'restaurant'),/data-shop-view="restaurant"/);
 assert.match(renderMenu('owner',settings.restaurant,'restaurant'),/data-shop-view="kitchen"/);
 assert.doesNotMatch(renderMenu('owner',settings.restaurant),/data-shop-view="customers"/);
 assert.doesNotMatch(renderMenu('cashier',settings.grocery),/data-shop-view="(?:restaurant|purchases|settings)"/);
 assert.match(renderMenu('cashier',settings.grocery),/data-shop-view="customers"/);
 assert.doesNotMatch(renderMenu('owner',settings.general),/data-shop-view="transfers"/);
 assert.match(renderMenu('stock',[]),/data-shop-view="products"/);
 assert.match(renderMenu('owner',[]),/data-shop-view="settings"/);
 assert.doesNotMatch(renderMenu('owner',settings.restaurant,'pharmacy'),/data-shop-view="kitchen"/);
});

test('only resolved preferences can be edited and saved choices stay selected',()=>{
 assert.doesNotMatch(renderOwnerSettings({selected:'modulos'}),/Guardar módulos/);
 const html=renderOwnerSettings({selected:'modulos',enabledModules:['purchases']});
 assert.match(html,/value="purchases" checked/);
 assert.doesNotMatch(html,/value="restaurant" checked/);
 assert.doesNotMatch(renderOwnerSettings({selected:'filiais',enabledModules:[]}),/data-shop-view="transfers"/);
 assert.deepEqual(normalizeBusinessModules(['expenses','purchases','purchases']),['purchases','expenses']);
 assert.throws(()=>normalizeBusinessModules(['unknown']),/business_modules_invalid/);
});
