import test from 'node:test';
import assert from 'node:assert/strict';
import {premiumAdminInput,renderRestaurantPremiumAdmin} from '../src/restaurant-premium-admin.js';
const fields=(changes={})=>new Map(Object.entries({action:'activate',days:'30',reason:'Contrato confirmado',revision:'0',business_id:'b',branch_id:'f',...changes}));
test('validates duration and reason',()=>{assert.equal(premiumAdminInput(fields()).p_days,30);assert.throws(()=>premiumAdminInput(fields({days:'0'})));assert.throws(()=>premiumAdminInput(fields({reason:''})));});
test('suspension does not require duration',()=>assert.equal(premiumAdminInput(fields({action:'suspend',days:''})).p_days,null));
test('missing data fails closed and business names escaped',()=>{assert.match(renderRestaurantPremiumAdmin(null),/indisponíveis/);assert.ok(!renderRestaurantPremiumAdmin({branches:[{business_name:'<script>',branch_name:'A',revision:0,eligible:true}],history:[]}).includes('<script>'));});

import {renderRestaurantPremiumStatus} from '../src/supabase-shop-ui.js';
test('merchant premium status fails closed and preserves conventional service',()=>{assert.match(renderRestaurantPremiumStatus(null),/indisponível/);assert.match(renderRestaurantPremiumStatus({eligible:true,status:'expired'}),/Expirado/);assert.match(renderRestaurantPremiumStatus({eligible:true,status:'demo'}),/sem pedidos reais/);const active=renderRestaurantPremiumStatus({eligible:true,status:'active'});assert.match(active,/ementa, QR e autorizações disponíveis/);assert.match(active,/atendimento convencional continua disponível/);});
