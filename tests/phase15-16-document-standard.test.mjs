import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {A4_MARGIN,A4_CONTENT_WIDTH,FORMAL_PRINT_CSS} from '../src/pronto-document-format.js';
import {brandedDocumentHTML} from '../src/supabase-document-branding.js';
import {formalDocumentHTML} from '../src/pronto-formal-html.js';
const file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('shared A4 and formal prose standard, closed grids and separate thermal rule',()=>{
 assert.equal(A4_MARGIN,'25.4mm');assert.equal(A4_CONTENT_WIDTH,'159.2mm');
 assert.match(FORMAL_PRINT_CSS,/@page\{size:A4;margin:25\.4mm\}/);
 assert.match(FORMAL_PRINT_CSS,/12pt\/2 "Times New Roman"/);
 assert.match(FORMAL_PRINT_CSS,/th,td\{border:1px solid/);
 for(const p of ['src/software-memory.js','src/software-manual.js']){
  assert.match(file(p),/FORMAL_PRINT_CSS/);assert.match(file(p),/class="formal-frame"/);
  assert.doesNotMatch(file(p),/@page\{margin:18mm\}/);
 }
 const html=brandedDocumentHTML({title:'Extracto',sections:[{title:'Dados',columns:['Descrição','Total'],rows:[['A','10 MT']]}]});
 assert.match(html,/font-family:"Times New Roman",Times,serif/);assert.match(html,/@page\{size:A4;margin:25\.4mm\}/);
 assert.match(html,/th,td\{border:1px solid/);
 const css=file('src/ui/pronto-sale-success.css');
 assert.match(css,/\.shop-receipt-preview-a4/);assert.match(css,/border:1px solid #65736b/);
 assert.match(file('src/ui/pronto-thermal-paper.js'),/margin:0/);
});
