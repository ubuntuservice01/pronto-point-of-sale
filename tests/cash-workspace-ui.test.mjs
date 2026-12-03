import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCashManagement} from '../src/supabase-cash-ui.js';
const make=(id,operatorId,status)=>({id,operatorId,operator:'Operador '+id,status,opening:10000,expected:987654321,terminal:'CAIXA',openedAt:'2026-12-03T08:00:00Z'});
const cash={policy:{openingRequired:true,blindClose:true},sessions:[make('mine','me','open'),make('closed','me','closed'),make('other','other','blocked')]};
test('cash workspace groups visible sessions and preserves blind counting',()=>{
 const html=renderCashManagement({cash,account:{userId:'me'},role:'cashier'});
 assert.match(html,/Controlo de caixa/);assert.match(html,/Sessões activas/);
 assert.match(html,/Histórico de sessões encerradas/);
 assert.match(html,/cash_request_close/);assert.match(html,/cash_move/);
 assert.doesNotMatch(html,/Operador other/);
 assert.match(html,/Fecho cego/);
 const active=html.split('Histórico de sessões encerradas')[0];
 assert.doesNotMatch(active,/Dinheiro esperado:/);
 assert.doesNotMatch(active,/cash_remote/);
});
test('owner keeps administrative controls and sees other authorized sessions',()=>{
 const html=renderCashManagement({cash,account:{userId:'me'},role:'owner'});
 assert.match(html,/Operador other/);assert.match(html,/cash_remote/);assert.match(html,/cash_configure/);
 assert.match(html,/data-cash-export/);assert.match(html,/Dinheiro esperado:/);
});
