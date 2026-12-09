import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRestaurantLoyaltyAdmin,loyaltyFormData} from '../src/restaurant-loyalty-admin.js';
const id='11111111-1111-4111-8111-111111111111';
const item={redemption_id:id,tab_id:id,reward_id:id,points_cost:5,fulfilled_at:'2026-12-08T10:00:00Z'};
test('review panel is scoped to managers and distinguishes unavailable from empty',()=>{
 const snapshot={reviewQueue:[item],rewards:[{id,name:'<script>bad</script>'}]};
 for(const role of ['owner','manager']){
  const html=renderRestaurantLoyaltyAdmin(snapshot,{role});
  assert.match(html,/data-loyalty-action="review_accept"/);
  assert.match(html,/name="acknowledged"/);
  assert.doesNotMatch(html,/<script>bad<\/script>/);
 }
 assert.doesNotMatch(renderRestaurantLoyaltyAdmin(snapshot,{role:'cashier'}),/review_accept|Revisão de incidentes/);
 assert.match(renderRestaurantLoyaltyAdmin({reviewQueue:[]}),/Sem incidentes pendentes/);
 assert.match(renderRestaurantLoyaltyAdmin({reviewQueue:null}),/Não foi possível consultar os incidentes/);
});
