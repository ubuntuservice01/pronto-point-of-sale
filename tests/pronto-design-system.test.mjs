import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Design tokens are shared, cached and loaded after legacy CSS',()=>{
 const css=read('src/pronto-design-system.css'),html=read('index.html'),sw=read('public/sw.js');
 assert.match(css,/--pronto-card-radius:\s*14px/);
 assert.match(css,/--pronto-control-height:\s*44px/);
 assert.match(css,/--pronto-page:\s*#f5f6f8/);
 assert.match(css,/--pronto-primary:var\(--shop-brand-primary,var\(--pronto-primary-default\)\)/);
 assert.match(css,/\.shop-layout:not\(\.shop-fast-cashier\) \.shop-main \.shop-box/);
 assert.match(css,/@media screen/);
 assert.match(css,/border-radius:var\(--pronto-card-radius\)/);
 assert.ok(html.indexOf('/src/pronto-design-system.css')>html.indexOf('/src/capulana-theme.css'));
 assert.ok(sw.includes('/src/pronto-design-system.css'));
 assert.match(read('src/index.css'),/--pronto-ui-shadow: var\(--pronto-shadow-card\)/);
});
