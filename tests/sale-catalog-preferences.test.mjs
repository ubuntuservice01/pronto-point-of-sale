import test from 'node:test';
import assert from 'node:assert/strict';
import {EMPTY_SALE_CATALOG,saleCatalogProducts,saleCatalogCategories,saleCatalogDraft,categoryFilterValue} from '../src/sale-catalog-preferences.js';
import {renderShopProductResults,renderOwnerSettings} from '../src/supabase-shop-ui.js';
import {renderSaleCatalogFilters} from '../src/sale-catalog-ui.js';

const product=(id,name,category)=>({id,name,code:'P-'+id,category,stock:5,minStock:1,priceCents:1000,unit:'un'});
const products=[product('a','Água','Bebidas'),product('b','Chá','Bebidas'),product('c','Frango','Comida'),
 product('d','Sumo','Bebidas'),product('e','Chiclete','')];
const preferences={favoriteProductIds:['d','missing','a'],categoryOrder:['Comida','Bebidas','Missing']};
const ids=items=>items.map(item=>item.id);

test('catalogue keeps the current default and prioritises favourites then custom categories',()=>{
 assert.deepEqual(ids(saleCatalogProducts(products,'')),ids(products));
 assert.deepEqual(ids(saleCatalogProducts(products,'','',preferences)),['d','a','c','b','e']);
 assert.deepEqual(ids(saleCatalogProducts(products,'chá p-b','',preferences)),['b']);
 assert.deepEqual(ids(saleCatalogProducts(products,'','favorites',preferences)),['d','a']);
 assert.deepEqual(ids(saleCatalogProducts(products,'',categoryFilterValue('Bebidas'),preferences)),['d','a','b']);
 assert.deepEqual(ids(saleCatalogProducts(products,'',categoryFilterValue(''),preferences)),['e']);
 assert.deepEqual(saleCatalogCategories(products,preferences.categoryOrder),['Comida','Bebidas','']);
 assert.deepEqual(saleCatalogDraft(preferences,products),{favoriteProductIds:['d','a'],categoryOrder:['Comida','Bebidas']});
});

test('favourites are visible before the 80 product limit and stock still controls sale availability',()=>{
 const many=Array.from({length:90},(_,index)=>product('x'+index,'Artigo '+index,'Extras'));
 many[89].stock=0;
 const html=renderShopProductResults(many,'',{fast:true,catalogPreferences:{favoriteProductIds:['x89'],categoryOrder:[]}});
 assert.match(html,/Artigo 89.*shop-product-favorite.*data-shop-add="x89" disabled/);
 assert.ok(html.indexOf('Artigo 89')<html.indexOf('Artigo 0'));
 assert.equal((html.match(/data-shop-add=/g)||[]).length,80);
});

test('settings and filter controls use safe labels and let the owner reset category order',()=>{
 const weird=product('q','<sumo>','<Bebidas>');
 const branch='A&B';
 const settings=renderOwnerSettings({selected:'catalogo',branchName:branch,
  catalogSettings:{products:[weird,...products],preferences}});
 assert.match(settings,/Filial A&amp;B/);
 assert.match(settings,/&lt;sumo&gt;/);
 assert.match(settings,/data-catalog-order-reset>/);
 assert.doesNotMatch(settings,/<sumo>/);
 assert.match(renderSaleCatalogFilters(products,preferences,'favorites'),/value="favorites" selected/);
 assert.doesNotMatch(renderSaleCatalogFilters([products[0]],EMPTY_SALE_CATALOG,''),/select/);
});
