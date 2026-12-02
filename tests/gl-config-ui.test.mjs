import test from 'node:test';
import assert from 'node:assert/strict';
import {renderGLConfig,parseGLConfig} from '../src/supabase-fiscal-ui.js';
test('configuration requires distinct financial accounts',()=>{const entries=[['revenue','7.1.1'],['cash','1.1'],['bank','1.2.1'],['mpesa','1.2.1.90001'],['emola','1.2.1.90002'],['enabled','on']];assert.equal(parseGLConfig(entries).enabled,true);assert.throws(()=>parseGLConfig(entries.map(([k,v])=>[k,k==='mpesa'?'1.1':v])));});
test('GL configuration gated by plan and owner',()=>{assert.match(renderGLConfig({}),/Inicialize o PGC/);assert.equal(renderGLConfig({},'cashier'),'');assert.doesNotMatch(renderGLConfig({pgc:{businessId:'x',plan:{}},gl:{businessId:'x',config:{enabled:false},entries:[]}}),/id="shop-gl-post"/);});
