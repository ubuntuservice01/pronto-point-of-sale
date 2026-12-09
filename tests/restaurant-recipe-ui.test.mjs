import test from 'node:test';
import assert from 'node:assert/strict';
import {recipeMetrics,renderRecipeSlot,mountRecipePanel} from '../src/restaurant-recipe-ui.js';

const product={id:'dish',name:'Frango',priceCents:35000,active:true,unit:'un'};
const raw={id:'raw',name:'Frango <img src=x onerror=alert(1)>',code:'A',unit:'kg',active:true};
const saved={id:'v1',revision:1,yield_portions:2,portion_cost_cents:12500,created_at:'2026-12-09T00:00:00Z',ingredients:[{product_id:'raw',quantity:250,unit:'g'}]};
test('recipe metrics preserve unknown costs and use final sale price only as an indicative comparison',()=>{
 assert.deepEqual(recipeMetrics(null,product),{portion:null,margin:null,difference:null});
 const m=recipeMetrics(saved,product);
 assert.equal(m.portion,12500);assert.equal(m.difference,22500);assert.equal(m.margin.toFixed(1),'64.3');
 assert.match(renderRecipeSlot(product),/Gerir ficha técnica/);
 assert.doesNotMatch(renderRecipeSlot({id:'"><script>alert(1)</script>'}),/<script>/);
});
test('recipe editor loads actual saved version and shared KPI markup, escapes names and does not render stale branch results',async()=>{
 const events={};const calls=[];let current=true;
 const panel={isConnected:true,innerHTML:'',addEventListener:(name,fn)=>{events[name]=fn;}};
 const client={restaurantRecipe:async(...args)=>{calls.push(args);return args[3]==='get'?{recipe:saved}:{versions:[saved]};}};
 mountRecipePanel(panel,{client,business:'b',branch:'f',product,products:[product,raw],isCurrent:()=>current});
 const open={hasAttribute:key=>key==='data-recipe-open'};
 events.click({target:{closest:()=>open},stopPropagation(){}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls.map(x=>x[3]).sort(),['get','history']);
 assert.match(panel.innerHTML,/Custo por porção/);
 assert.match(panel.innerHTML,/64\.3%/);
 assert.match(panel.innerHTML,/Versão 1/);
 assert.match(panel.innerHTML,/value="250"/);
 assert.match(panel.innerHTML,/value="g" selected/);
 assert.doesNotMatch(panel.innerHTML,/<img src=x/);
 assert.match(panel.innerHTML,/&lt;img/);
 assert.match(panel.innerHTML,/data-recipe-form/);
 current=false;panel.innerHTML='new branch';events.click({target:{closest:()=>open},stopPropagation(){}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(panel.innerHTML,'new branch');assert.equal(calls.length,2);
});
