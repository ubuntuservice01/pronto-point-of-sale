import test from 'node:test';
import assert from 'node:assert/strict';
import {answerSupport,supportTopic} from '../src/support-assistant.js';

test('the support chat answers common questions using the correct workflow',()=>{
 for(const [question,topic,text] of [
  ['Como é que se abre a conta?','conta','Registar o meu negócio'],
  ['Como abro o caixa?','caixa','fundo inicial'],
  ['Como transfiro stock para outro balcão?','transferir','filial de origem'],
  ['A transferência está em trânsito','receber','filial de destino'],
  ['Como requisitar stock?','reposicao','Enviar pedido'],
  ['Como aprovar e expedir?','aprovar','acesso ao destino'],
  ['Como cobrar mesa?','conta_mesa','Cobrar mesa'],
  ['Como imprimo o recibo de 80 mm?','impressao','Talões e impressão']
 ]){
  const result=answerSupport(question);
  assert.equal(result.topic?.id,topic,question);
  assert.ok(result.text.includes(text),question);
 }
});

test('token requests ask which operation the customer means and related steps are available',()=>{
 const token=answerSupport('Como transferir esse token?');
 assert.equal(token.topic.id,'token');
 assert.deepEqual(token.suggestions.map(topic=>topic.id),['senha','licenca','transferir','reposicao']);
 assert.deepEqual(answerSupport('E depois?','transferir').suggestions.map(topic=>topic.id),['receber','reposicao']);
 assert.equal(answerSupport('Quais as condições da lua?').topic,undefined);
 assert.match(answerSupport('Quais as condições da lua?').text,/não encontrei/);
 assert.equal(supportTopic(''),undefined);
});
