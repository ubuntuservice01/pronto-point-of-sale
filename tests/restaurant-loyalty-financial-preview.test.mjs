import test from 'node:test';
import assert from 'node:assert/strict';
import {previewFinancialReward as preview} from '../src/restaurant-loyalty-financial-preview.js';
test('percentage, fixed and product previews',()=>{
 assert.deepEqual(preview({kind:'percent_discount',eligibleCents:10005,basisPoints:1000}),{discountCents:1001,remainingCents:9004});
 assert.deepEqual(preview({kind:'fixed_discount',eligibleCents:10000,fixedCents:15000}),{discountCents:10000,remainingCents:0});
 assert.deepEqual(preview({kind:'free_product',eligibleCents:10000,productCents:2500}),{discountCents:2500,remainingCents:7500});
});
test('invalid inputs fail closed',()=>{
 for(const x of [{kind:'percent_discount',basisPoints:10001},{kind:'fixed_discount',fixedCents:-1},{kind:'free_product',productCents:10001},{kind:'benefit'}])assert.throws(()=>preview({eligibleCents:10000,...x}));
 assert.throws(()=>preview({kind:'fixed_discount',eligibleCents:1.5,fixedCents:1}));
});
