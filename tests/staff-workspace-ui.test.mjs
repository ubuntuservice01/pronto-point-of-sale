import test from 'node:test';
import assert from 'node:assert/strict';
import {staffOverview,renderStaffManagement,normalizeStaffSnapshot} from '../src/supabase-team-management-ui.js';
const s=normalizeStaffSnapshot({staff:[{user_id:'a',role:'cashier',name:'Ana <A>',active:true,allowed_now:true,branch_ids:['b']},{user_id:'c',role:'stock',name:'Carlos',active:false,allowed_now:true},{user_id:'d',role:'finance',active:true,allowed_now:false}]});
test('staff overview distinguishes active permission and suspended account',()=>{
 assert.deepEqual(staffOverview(s.staff),{total:3,active:2,suspended:1,allowed:1,blocked:1});
 const html=renderStaffManagement(s,[{id:'b',name:'Balcão <1>'}]);
 assert.match(html,/Ana &lt;A&gt;/);assert.match(html,/Balcão &lt;1&gt;/);assert.match(html,/Conta suspensa/);
 for(const action of ['staff_role_change','staff_branches_change','staff_access_schedule'])assert.match(html,new RegExp('data-shop-form="'+action+'"'));
 assert.match(html,/data-staff-reactivate="c"/);assert.doesNotMatch(html,/data-staff-personal-profile="c"/);
});
