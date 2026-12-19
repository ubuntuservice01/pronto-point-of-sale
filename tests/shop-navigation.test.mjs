import {icon,hasIcon} from '../src/icons.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRoleNavigation,shopStartView,shopNavigation,groupShopNavigation} from '../src/shop-navigation.js';
import {renderOwnerSettings,renderShopScreen} from '../src/supabase-shop-ui.js';

const grant={id:'shop',name:'Restaurante',businessType:'restaurant',role:'cashier'};
const cashier={role:'cashier',startView:'counter',shortcutViews:['cash','counter','inventory']};
const finance={role:'finance',startView:'reports',shortcutViews:['expenses']};
const navPreferences=[cashier,finance];

test('the initial view respects the profile, hidden modules and business type',()=>{
 assert.equal(shopStartView(grant,navPreferences,null),'counter');
 assert.equal(shopStartView(grant,navPreferences,[]),'sell');
 assert.equal(shopStartView({...grant,businessType:'pharmacy'},navPreferences,null),'sell');
 assert.equal(shopStartView({...grant,role:'finance'},navPreferences,[]),'reports');
 assert.equal(shopStartView({...grant,role:'stock'},navPreferences,null),'products');
 assert.equal(shopStartView(grant,[{...cashier,startView:'expenses'}],null),'restaurant');
 assert.equal(shopStartView(grant,[],null),'restaurant');
 assert.equal(shopStartView({...grant,businessType:'general'},navPreferences,null),'sell');
});

test('desktop and mobile shortcuts share saved preferences and keep the sell action available',()=>{
 const args={account:{userId:'operator',email:'operator@example.test'},grants:[grant],grant,
  branches:[{id:'branch',name:'Principal'}],branchId:'branch',data:{sessions:[],products:[],sales:[]},
  cart:[],view:'counter',method:'cash',navigationPreferences:navPreferences};
 const html=renderShopScreen(args);
 const desktop=html.match(/<nav class="shop-desktop-shortcuts".*?<\/nav>/)[0];
 assert.match(desktop,/data-shop-view="cash".*data-shop-view="counter" aria-current="page"/);
 assert.doesNotMatch(desktop,/data-shop-view="(?:inventory|expenses)"/);
 const mobile=html.match(/<nav class="shop-mobile-bottom.*?<\/nav>/)[0];
 assert.match(mobile,/data-shop-view="cash".*data-shop-view="counter".*data-shop-view="sell".*data-shop-menu-toggle/);
 const hidden=renderShopScreen({...args,enabledModules:[]});
 assert.doesNotMatch(hidden,/data-shop-view="counter"/);
 assert.match(hidden,/data-shop-view="cash"/);
});

test('the owner settings show existing choices for a selected role and hide unavailable data',()=>{
 const html=renderOwnerSettings({selected:'navegacao',businessType:'restaurant',navigationRole:'cashier',
  enabledModules:[],navigationPreferences:navPreferences});
 assert.match(html,/value="counter" selected>Pedidos do balcão \(oculto no menu\)/);
 assert.doesNotMatch(html,/value="(?:expenses|inventory)"/);
 assert.match(html,/Guardar preferências/);
 assert.doesNotMatch(renderOwnerSettings({selected:'navegacao'}),/Guardar preferências/);
 assert.deepEqual(normalizeRoleNavigation({role:'stock',start_view:null,shortcut_views:[]}),
  {role:'stock',startView:null,shortcutViews:[]});
 assert.throws(()=>normalizeRoleNavigation({role:'comanda',start_view:'sell',shortcut_views:[]}),
  /shop_navigation_invalid/);
});

test('grouped navigation preserves exactly the authorised items and omits empty groups',()=>{
 for(const role of ['owner','manager','cashier','stock','finance']){
  for(const type of ['general','pharmacy']){
   for(const modules of [null,[]]){
    const allowed=shopNavigation(role,type,modules);
    const grouped=groupShopNavigation(allowed);
    assert.ok(grouped.every(([,items])=>items.length>0));
    assert.deepEqual(grouped.flatMap(([,items])=>items).sort(),[...allowed].sort());
   }
  }
 }
 assert.deepEqual(groupShopNavigation([['future_module','Novo módulo']]),[['Outras funcionalidades',[['future_module','Novo módulo']]]]);
});

test('Tabler-style navigation retains authorised labels and icon rail in both states',()=>{
 const args={account:{userId:'operator',email:'operator@example.test'},grants:[grant],grant,branches:[{id:'branch',name:'Principal'}],branchId:'branch',data:{sessions:[],products:[],sales:[]},cart:[],view:'cash',method:'cash',enabledModules:[]};
 for(const sidebarCollapsed of [true,false]){
  const html=renderShopScreen({...args,sidebarCollapsed});
  const sidebar=html.match(/<aside id="shop-sidebar"[\s\S]*?<\/aside>/)[0];
  assert.match(sidebar,/data-shop-view="cash"[^>]*aria-current="page"/);
  assert.match(sidebar,/aria-label="Caixa"/);
  assert.doesNotMatch(sidebar,/data-shop-view="(?:counter|expenses)"/);
 }
});

 test('Every authorised sidebar destination has a dedicated SVG, not the generic fallback',()=>{
 const fallback=icon('unknown_module');assert.equal(fallback,icon('module'));assert.equal(icon('toString'),fallback);
 for(const type of ['general','pharmacy']){
 const owner={...grant,role:'owner',businessType:type};const nav=shopNavigation('owner',type,null);
 for(const [key] of nav){assert.ok(hasIcon(key),'Missing '+key);assert.notEqual(icon(key),fallback,key);assert.notEqual(icon(key),icon('more'),key);}
 for(const sidebarCollapsed of [false,true]){
 const html=renderShopScreen({account:{userId:'operator',email:'operator@example.test'},grants:[owner],grant:owner,branches:[{id:'branch',name:'Principal'}],branchId:'branch',data:{sessions:[],products:[],sales:[]},cart:[],view:'cash',method:'cash',sidebarCollapsed});
 const sidebar=html.match(/<aside id="shop-sidebar"[\s\S]*?<\/aside>/)[0];
 for(const [key] of nav){const button=sidebar.match(new RegExp('<button[^>]*data-shop-view="'+key+'"[^>]*>[\\s\\S]*?<\\/button>'))?.[0];assert.ok(button?.includes(icon(key)),key);}
 }
 }
 assert.equal(new Set(['restaurant','counter','kitchen','pharmacy'].map(icon)).size,4);
 });
