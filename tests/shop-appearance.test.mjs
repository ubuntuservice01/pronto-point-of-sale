import test from 'node:test';
import assert from 'node:assert/strict';
import {shopAppearanceStyle,renderShopBrand} from '../src/shop-appearance.js';
import {normalizeDocumentBranding,serializeDocumentBranding,renderDocumentBrandingSettings} from '../src/supabase-document-branding.js';
import {renderShopScreen} from '../src/supabase-shop-ui.js';

const raw={display_name:'Café & Bar',primary_color:'#FFFF00',secondary_color:'#301080',app_branding_enabled:true};
const branding=normalizeDocumentBranding(raw);
const logoUrl='https://example.test/logo.png?x=1&y=2';

test('merchant branding is opt-in and the same stored colours produce readable foregrounds',()=>{
 assert.equal(normalizeDocumentBranding({display_name:'Loja'}).appBrandingEnabled,false);
 assert.equal(serializeDocumentBranding(branding).app_branding_enabled,true);
 assert.equal(serializeDocumentBranding({...branding,appBrandingEnabled:false}).app_branding_enabled,false);
 assert.equal(shopAppearanceStyle({...branding,appBrandingEnabled:false}),'');
 const style=shopAppearanceStyle(branding);
 assert.match(style,/--shop-brand-primary:#FFFF00;--shop-brand-on-primary:#000000/);
 assert.match(style,/--shop-brand-secondary:#301080;--shop-brand-on-secondary:#FFFFFF/);
 assert.doesNotMatch(shopAppearanceStyle({...branding,primaryColor:'"><script>'}),/<script>/);
 assert.match(renderShopBrand(branding,logoUrl),/logo.png\?x=1&amp;y=2.*Café &amp; Bar/);
});

test('the preview and commercial workspace use the identity only when enabled',()=>{
 const grant={id:'shop',name:'Loja original',role:'cashier'};
 const args={account:{userId:'user',email:'user@example.test'},branches:[],branchId:'',
  grants:[grant],grant,data:{products:[],sessions:[],sales:[]},cart:[],view:'history',branding,logoUrl};
 const html=renderShopScreen(args);
 assert.match(html,/shop-shell shop-layout" data-shop-appearance/);
 assert.match(html,/data-shop-appearance-logo.*Café &amp; Bar/);
 const defaultHtml=renderShopScreen({...args,branding:{...branding,appBrandingEnabled:false}});
 assert.doesNotMatch(defaultHtml,/data-shop-appearance|Café &amp; Bar/);
 const owner=renderDocumentBrandingSettings({branding,logoUrl});
 assert.match(owner,/name="app_branding_enabled" checked/);
 assert.match(owner,/id="shop-appearance-preview".*data-shop-appearance/);
});
