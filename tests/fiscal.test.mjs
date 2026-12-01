import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateFiscalLine,calculateFiscalSale,resolveFiscalRule} from '../src/fiscal.js';

const settings={taxRegime:'vat_registered',pricesIncludeVat:true,effectiveFrom:'2026-12-01',defaultRateBps:1600};

test('extracts 16% VAT from a tax-inclusive price without floating point money',()=>{
  assert.deepEqual(calculateFiscalLine({grossCents:11600,rateBps:1600,pricesIncludeVat:true}),{netCents:10000,vatCents:1600,grossCents:11600});
});

test('adds VAT to a tax-exclusive price',()=>{
  assert.deepEqual(calculateFiscalLine({grossCents:10000,rateBps:1600,pricesIncludeVat:false}),{netCents:10000,vatCents:1600,grossCents:11600});
});

test('category rule overrides default and exemption reason is retained',()=>{
  const rule=resolveFiscalRule({product:{category:'Livros'},categoryRules:[{category:'Livros',treatment:'exempt',rateBps:0,exemptionReason:'Isenção legal'}],settings});
  assert.equal(rule.treatment,'exempt');
  assert.equal(rule.rateBps,0);
  assert.equal(rule.exemptionReason,'Isenção legal');
});

test('allocates discount across mixed-rate lines and preserves the sale total',()=>{
  const result=calculateFiscalSale({settings,discountCents:100,lines:[
    {product:{id:'a',category:'Geral'},grossCents:11600},
    {product:{id:'b',category:'Isento',fiscalTreatment:'exempt',fiscalRateBps:0,fiscalExemptionReason:'Regra aplicável'},grossCents:5000}
  ]});
  assert.equal(result.subtotalCents,16600);
  assert.equal(result.discountCents,100);
  assert.equal(result.totalCents,16500);
  assert.equal(result.netCents+result.vatCents,result.totalCents);
});

test('non VAT-registered business does not calculate output VAT',()=>{
  const noVat={...settings,taxRegime:'not_registered'};
  const result=calculateFiscalSale({settings:noVat,lines:[{product:{category:'Geral'},grossCents:11600}]});
  assert.equal(result.vatCents,0);
  assert.equal(result.totalCents,11600);
});

test('an article treatment overrides its category treatment and category rate',()=>{
  const rule=resolveFiscalRule({product:{category:'Livros',fiscalTreatment:'standard'},
    categoryRules:[{category:'Livros',treatment:'reduced',rateBps:500}],settings});
  assert.equal(rule.treatment,'standard');
  assert.equal(rule.rateBps,1600);
});

test('discount tax allocation is deterministic regardless of cart order',()=>{
  const lines=[
    {product:{id:'0002',category:'Isento',fiscalTreatment:'exempt',fiscalRateBps:0,fiscalExemptionReason:'Regra legal'},grossCents:5000},
    {product:{id:'0001',category:'Geral'},grossCents:11600}
  ];
  const first=calculateFiscalSale({settings,discountCents:101,lines});
  const second=calculateFiscalSale({settings,discountCents:101,lines:[...lines].reverse()});
  assert.equal(first.netCents,second.netCents);
  assert.equal(first.vatCents,second.vatCents);
  assert.equal(first.totalCents,second.totalCents);
});
