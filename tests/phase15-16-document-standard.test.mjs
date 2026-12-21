import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {A4_MARGIN,A4_CONTENT_WIDTH,FORMAL_PRINT_CSS} from '../src/pronto-document-format.js';
import {brandedDocumentHTML} from '../src/supabase-document-branding.js';
import {formalDocumentHTML} from '../src/pronto-formal-html.js';
import {memoryDocument} from '../src/software-memory-format.js';
import {publicationSheets,textDocumentPDF} from '../src/pronto-formal-pdf.js';
import {manualDocument} from '../src/software-manual.js';
const file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('shared A4 and formal prose standard, closed grids and separate thermal rule',()=>{
 assert.equal(A4_MARGIN,'25.4mm');assert.equal(A4_CONTENT_WIDTH,'159.2mm');
 assert.match(FORMAL_PRINT_CSS,/@page\{size:A4;margin:25\.4mm\}/);
 assert.match(FORMAL_PRINT_CSS,/12pt\/2 "Times New Roman"/);
 assert.match(FORMAL_PRINT_CSS,/th,td\{border:1px solid/);
 for(const p of ['src/software-memory.js','src/software-manual.js']){
  assert.match(file(p),/formalDocumentHTML\(/);
  assert.doesNotMatch(file(p),/@page\{margin:18mm\}/);
 }
 const html=brandedDocumentHTML({title:'Extracto',sections:[{title:'Dados',columns:['Descrição','Total'],rows:[['A','10 MT']]}]});
 assert.match(html,/font-family:"Times New Roman",Times,serif/);assert.match(html,/@page\{size:A4;margin:25\.4mm\}/);
 assert.match(html,/th,td\{border:1px solid/);
 const css=file('src/ui/pronto-sale-success.css');
 assert.match(css,/\.shop-receipt-preview-a4/);assert.match(css,/border:1px solid #65736b/);
 assert.match(file('src/ui/pronto-thermal-paper.js'),/margin:0/);
});

const published={state:'published',revision:3,published_revision:3,created_at:'2026-12-20T22:30:00Z'};
test('A4 memory and web print use the same sheets, true index numbers and a blank signature form',()=>{
 const [title,body]=file('docs/fiscal/MEMORIA-DESCRITIVA.md').slice(2).split(/\n\n(?=IDENTIFICAÇÃO)/);
 const doc=memoryDocument({...published,title,body});
 const sheets=publicationSheets(doc);
 const html=formalDocumentHTML(doc);
 assert.match(html,/class="formal-frame"/);
 assert.match(html,/@page\{size:A4;margin:0\}/);
 assert.equal(html.match(/viewBox="0 0 595\.28 841\.89"/g).length,sheets.length);
 assert.ok(new TextDecoder().decode(textDocumentPDF(doc)).includes('/Count '+sheets.length+' '));
 const [cover,index]=sheets;
 assert.ok(cover.some(v=>v.text==='21 de Dezembro de 2026'));
 const chapters=index.filter(v=>/^\d+\. /.test(v.text));
 assert.equal(chapters.length,13);
 for(const h of chapters){
  const num=index.find(v=>v.y===h.y&&v.x>475&&v.kind==='text');
  assert.ok(sheets[Number(num.text)-1].some(v=>v.text===h.text&&v.bold),h.text);
 }
 assert.equal(sheets.flat().filter(v=>v.kind==='strip').length,5);
 const last=sheets.at(-1);
 for(const label of ['NUIT','Sede','Representante','Cargo','Local e data']){
  const line=last.find(v=>v.text===label);
  assert.ok(last.some(v=>v.kind==='rule'&&v.y===line.y+3));
 }
 const bodyRows=sheets[2].filter(v=>v.kind==='text'&&v.y>72&&v.y<771&&!v.bold);
 assert.equal(bodyRows[0].size,12);
 assert.equal(bodyRows[0].x-bodyRows[1].x,36);
 assert.equal(bodyRows[1].y-bodyRows[0].y,24);
});
test('long manual, escaped text and printable checks survive multiple index pages',()=>{
 const chapters=Array.from({length:20},(_,i)=>({...published,chapter_key:'intro_'+i,position:i+1,
  title:'Descrição de procedimentos e conferência de documentos '.repeat(3),audience:'Gestor',
  body:'1. <script>teste</script> & suporte.\n[ ] Confirmar os valores.'}));
 const doc=manualDocument(chapters),pages=publicationSheets(doc);
 const html=formalDocumentHTML(doc,{printButton:false});
 assert.doesNotMatch(html,/<script>|<button/);
 assert.match(html,/&lt;script&gt;teste&lt;\/script&gt; &amp; suporte/);
 assert.equal(pages.flat().filter(v=>v.kind==='box').length,20);
 assert.ok(pages.length>22);
 assert.ok(pages[1].some(v=>v.text===String(pages.length-19)&&v.x>475&&v.y>72));
 assert.throws(()=>manualDocument([{...chapters[0],state:'draft'}]));
});
