import test from 'node:test';
import assert from 'node:assert/strict';
import {renderOwnerSettings,OWNER_SETTINGS_TABS} from '../src/supabase-shop-ui.js';
import {renderUbuntuAdminShell} from '../src/supabase-admin-ui.js';
import {renderAdmin360Businesses} from '../src/supabase-admin-360.js';
test('settings display escaped tenant context and preserve section navigation',()=>{
 const html=renderOwnerSettings({selected:'seguranca',businessName:'Loja <A>',branchName:'Balcão <1>'});
 assert.match(html,/Loja &lt;A&gt;/);assert.match(html,/Balcão &lt;1&gt;/);
 assert.match(html,/id="owner-settings-tab-seguranca" aria-controls="owner-settings-panel" aria-selected="true"/);
 for(const [key] of OWNER_SETTINGS_TABS)assert.ok(html.includes('id="owner-settings-tab-'+key+'"'));
 assert.match(html,/data-shop-pin-change/);assert.match(html,/data-shop-logout/);
});
test('central navigation retains sensitive module routes and empty businesses state',()=>{
 const html=renderUbuntuAdminShell({email:'admin@example.org'});
 for(const key of ['businesses','licenses','audit','security','compliance','vat_catalog','pgc_catalog','fiscal_control'])assert.ok(html.includes('data-admin-tab="'+key+'"'));
 assert.match(html,/Gestão central da plataforma/);
 assert.match(renderAdmin360Businesses({businesses:[]}),/Nenhum comerciante corresponde/);
});
