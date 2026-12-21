import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lessons,roles,sectors,trainingPath,trainingSector,answerFor,basketTotal} from '../src/training-model.js';
import {validateTraining,certificatePDF} from '../src/training.js';
import {shopNavigation,shopNavigationChoices,shopStartView,SHOP_NAVIGATION_ROLES} from '../src/shop-navigation.js';
import {answerSupport} from '../src/support-assistant.js';

test('training is available without enabling business add-ons and never replaces the start screen',()=>{
 for(const [role] of SHOP_NAVIGATION_ROLES){
  const grant={role,businessType:'general'};
  assert.ok(shopNavigation(role,'general',[]).some(([id])=>id==='training'));
  assert.ok(!shopNavigationChoices(role,'general').some(([id])=>id==='training'));
  assert.notEqual(shopStartView(grant,[{role,startView:'training'}],[]),'training');
 }
 assert.match(answerSupport('Onde posso treinar?').text,/Conhecer o sistema/);
});

test('paths have one final practical assessment, with relevant sector and role exercises',()=>{
 assert.deepEqual(trainingPath('anonymous','general'),[]);
 assert.deepEqual(trainingPath('kitchen','restaurant'),['start','kitchen','exam_kitchen']);
 assert.deepEqual(trainingPath('comanda','restaurant'),['start','tables','exam_tables']);
 assert.equal(trainingSector('grocery'),'general');
 const seen=new Set();
 for(const role of Object.keys(roles))for(const sector of Object.keys(sectors)){
  const path=trainingPath(role,sector);
  assert.equal(path[0],'start');
  assert.equal(path.length,new Set(path).size);
  assert.match(path.at(-1),/^exam_/);
  assert.ok(path.slice(0,-1).every(key=>!key.startsWith('exam_')));
  assert.equal(path.includes('lots'),sector==='pharmacy'&&['owner','manager','stock','cashier'].includes(role));
  if(!['comanda','kitchen'].includes(role))
   assert.equal(path.includes('tables'),sector==='restaurant'&&['owner','manager','cashier'].includes(role));
  for(const id of path){assert.ok(lessons[id].steps.length>=2);seen.add(id);}
 }
 assert.deepEqual(seen,new Set(Object.keys(lessons)));
});

test('simulated sale checks actual basket, method, tender and change',()=>{
 const [basket,method,tender,change]=lessons.sale.steps;
 assert.equal(basketTotal(basket.items,[1,1,0]),75);
 assert.equal(basketTotal(basket.items,[0,0,0]),0);
 assert.equal(answerFor(basket,[1,1,0]),basket.answer);
 assert.notEqual(answerFor(basket,[3,0,0]),basket.answer);
 assert.notEqual(answerFor(method,'mpesa'),method.answer);
 assert.equal(answerFor(tender,'100,00'),tender.answer);
 assert.equal(answerFor(change,' 25.0 '),change.answer);
 assert.notEqual(answerFor(change,'30'),change.answer);
 for(const bad of ['-25','25.30','25e0','25 MT','','2 5'])assert.equal(answerFor(change,bad),null);
});

test('all expected step values are possible and match the server validation',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261221093344_pronto_training_progress.sql',import.meta.url),'utf8');
 for(const [key,{steps}] of Object.entries(lessons)){
  const values=steps.map(step=>{
   assert.ok(step.hint&&step.prompt);
   if(step.kind==='choice')assert.ok(step.options.some(([v])=>step.answer===v));
   if(step.kind==='basket')assert.equal(step.answer.split(',').length,step.items.length);
   assert.equal(answerFor(step,step.answer),step.answer);
   return step.answer;
  });
  assert.ok(sql.includes("when '"+key+"' then '"+JSON.stringify(values)+"'"),key);
 }
 assert.match(sql,/on conflict do nothing/);
 assert.match(sql,/enable row level security/);
 assert.doesNotMatch(sql,/(?:insert into|update|delete from) public\./i);
});

test('team reports are scoped to the owner and validated against each role',()=>{
 const row={name:'Colaborador',role:'cashier',completed:['sale']};
 const data={role:'owner',sector:'general',completed:[],team:[row]};
 assert.equal(validateTraining(data,'owner','general',true),data);
 assert.throws(()=>validateTraining(data,'owner','general'));
 assert.throws(()=>validateTraining({...data,role:'manager'},'manager','general',true));
 assert.throws(()=>validateTraining(data,'owner','pharmacy',true));
 for(const completed of [['sale','sale'],['kitchen'],['unknown']]){
  assert.throws(()=>validateTraining({...data,team:[{...row,completed}]},'owner','general',true));
 }
});

test('certificate requires every assigned exercise and a server completion date',()=>{
 const grant={role:'stock',businessType:'pharmacy',name:'Farmácia',student:'Operador'};
 const record={role:'stock',sector:'pharmacy',completed:trainingPath('stock','pharmacy')};
 assert.throws(()=>certificatePDF(record,grant),/incomplete/);
 record.completed_at='2026-12-21T08:00:00Z';
 assert.throws(()=>certificatePDF({...record,completed:record.completed.slice(0,-1)},grant));
 assert.throws(()=>certificatePDF({...record,completed_at:'invalid'},grant));
 assert.throws(()=>certificatePDF(record,{...grant,role:'cashier'}));
 const pdf=new TextDecoder().decode(certificatePDF(record,grant));
 assert.ok(pdf.startsWith('%PDF-'));
 assert.match(pdf,/\/Count 1\b/);
});
