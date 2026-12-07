import test from 'node:test';
import assert from 'node:assert/strict';
import {premiumAdminInput,renderRestaurantPremiumAdmin} from '../src/restaurant-premium-admin.js';
const fields=(changes={})=>new Map(Object.entries({action:'activate',days:'30',reason:'Contrato confirmado',revision:'0',business_id:'b',branch_id:'f',...changes}));
test('validates duration and reason',()=>{assert.equal(premiumAdminInput(fields()).p_days,30);assert.throws(()=>premiumAdminInput(fields({days:'0'})));assert.throws(()=>premiumAdminInput(fields({reason:''})));});
test('suspension does not require duration',()=>assert.equal(premiumAdminInput(fields({action:'suspend',days:''})).p_days,null));
test('missing data fails closed and business names escaped',()=>{assert.match(renderRestaurantPremiumAdmin(null),/indisponíveis/);assert.ok(!renderRestaurantPremiumAdmin({branches:[{business_name:'<script>',branch_name:'A',revision:0,eligible:true}],history:[]}).includes('<script>'));});
