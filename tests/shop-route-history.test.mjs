import test from 'node:test';
import assert from 'node:assert/strict';
import {createShopRouteHistory} from '../src/shop-route-history.js';

const allowed=()=>true;
test('back and forward restore the exact settings tab and do not add duplicate entries',()=>{
 const history=createShopRouteHistory();
 history.record('sell','personalizacao');
 history.record('settings','personalizacao');
 history.record('settings','taloes');
 history.record('settings','taloes');
 assert.equal(history.canMove(1,allowed),false);
 assert.deepEqual(history.move(-1,allowed),{view:'settings',section:'personalizacao'});
 history.record('settings','personalizacao');
 assert.deepEqual(history.move(1,allowed),{view:'settings',section:'taloes'});
 assert.equal(history.canMove(1,allowed),false);
});

test('new navigation after going back replaces the forward path and skips inaccessible entries',()=>{
 const history=createShopRouteHistory();
 history.record('sell');
 history.record('counter');
 history.record('cash');
 assert.deepEqual(history.move(-1,route=>route.view!=='counter'),{view:'sell',section:null});
 history.record('customers');
 assert.equal(history.canMove(1,allowed),false);
 assert.deepEqual(history.move(-1,allowed),{view:'sell',section:null});
 history.clear();
 history.record('cash');
 assert.equal(history.canMove(-1,allowed),false);
});
