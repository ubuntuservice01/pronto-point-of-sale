import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeManualChapter,normalizeManualList,filterManual,renderManualEditor,manualCollection,manualDocument} from '../src/software-manual.js';
const c={chapter_key:'caixa',position:1,revision:1,published_revision:1,state:'published',title:'Caixa e turno',audience:'Caixa',body:'Instruções para abertura e transferência',created_at:'2026-12-02T00:00:00Z'};
test('published only for normal reader',()=>{assert.equal(normalizeManualChapter(c).state,'published');const d={...c,state:'draft',revision:2};assert.throws(()=>normalizeManualChapter(d));assert.equal(normalizeManualChapter(d,true).revision,2);});
test('reject invalid revisions and duplicate chapter',()=>{assert.throws(()=>normalizeManualChapter({...c,revision:2}));assert.throws(()=>normalizeManualList([c,c]));});
test('search is accent insensitive and matches chapter body',()=>{assert.equal(filterManual([c],'CAIXA transferencia').length,1);assert.equal(filterManual([c],'stock').length,0);});
test('editor escapes administrator supplied HTML',()=>{const html=renderManualEditor([{...c,title:'<img src=x onerror=alert(1)>',body:'</textarea><script>bad()</script>'}],c.chapter_key);assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('&lt;img'));});

test('manual collections remain separate',()=>{const fiscal={...c,chapter_key:'pf_iva',position:30,title:'Apuramento mensal'};assert.deepEqual(manualCollection([c,fiscal]),[c]);assert.deepEqual(manualCollection([c,fiscal],'fiscal'),[fiscal]);assert.match(renderManualEditor([c,fiscal],'pf_iva','fiscal'),/10\. Apuramento mensal/);assert.ok(!renderManualEditor([c,fiscal],'','general').includes('Apuramento mensal'));});
