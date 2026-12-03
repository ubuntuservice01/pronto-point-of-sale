import test from 'node:test';
import assert from 'node:assert/strict';
import {renderAdminHrActivation} from '../src/human-resources.js';
test('central activation form uses explicit company and operation, fails closed on unavailable data',()=>{
 const html=renderAdminHrActivation([{id:'a',name:'Loja <A>'}],[{business_id:'a',enabled:true}]);
 assert.match(html,/data-admin-hr-settings/);assert.match(html,/Loja &lt;A&gt; · Activo/);assert.doesNotMatch(html,/<A>/);
 assert.doesNotMatch(renderAdminHrActivation([{id:'a',name:'Loja'}],null),/data-admin-hr-settings/);
});
