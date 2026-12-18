import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderShopScreen} from '../src/supabase-shop-ui.js';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('Merchant sidebar does not duplicate the Pronto POS brand',()=>{
 const css=read('src/shop-sidebar.css');
 const grant={id:'shop',name:'Loja',role:'cashier'};
 const html=renderShopScreen({account:{userId:'user',email:'user@example.test'},
  grants:[grant],grant,branches:[],branchId:'',data:{products:[],sessions:[],sales:[]},cart:[],view:'history'});
 const markup=html.slice(html.indexOf('<aside id="shop-sidebar"'),html.indexOf('</header>'));
 assert.ok(markup.startsWith('<aside'),'merchant layout rendered');
 assert.doesNotMatch(markup.split('</aside>')[0],/<img|Pronto POS/);
 assert.doesNotMatch(markup,/shop-sidebar-brand/);
 assert.match(markup,/shop-sidebar-top/);
 assert.match(markup,/MENU DO NEGÓCIO/);
 assert.match(markup,/data-shop-sidebar-collapse/);
 assert.match(markup,/<div class=\"shop-workspace\"><header class=\"shop-header\">/);
 assert.equal((html.match(/<img src=\"\/icon\.svg\"/g)||[]).length,1,'brand visible only in primary header');
 assert.match(css,/shop-sidebar-top/);
 assert.doesNotMatch(css,/shop-sidebar-brand/);
});
test('PWA cache changes for merchant layout refresh',()=>{
 assert.match(read('public/sw.js'),/const CACHE='pronto-pos-v\d+'/);
});
