import test from 'node:test';
import assert from 'node:assert/strict';
import {renderProntoAI} from '../src/pronto-ai-ui.js';

test('Pronto AI renders the assistant and suggested questions',()=>{
 const html=renderProntoAI({branchName:'Loja principal',role:'owner'});
 assert.match(html,/Pronto AI/);
 assert.match(html,/Loja principal/);
 assert.match(html,/Quanto vendemos nos últimos 30 dias/);
 assert.match(html,/<form id="pronto-ai-form"/);
});

test('Pronto AI escapes user and assistant messages',()=>{
 const html=renderProntoAI({history:[{role:'user',content:'<script>alert(1)</script>'},{role:'assistant',content:'Resposta segura'}]});
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/Resposta segura/);
});

test('Pronto AI disables the prompt while a request is pending',()=>{
 const html=renderProntoAI({busy:true});
 assert.match(html,/<textarea[^>]*disabled/);
 assert.match(html,/<button type="submit" disabled>/);
 assert.match(html,/A analisar os dados da loja/);
});
