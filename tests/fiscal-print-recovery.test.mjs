import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalOutputPolicy,fiscalRecoveryStatus} from '../server/fiscal-print-recovery.mjs';
const allow=(prior,action,extra={})=>fiscalOutputPolicy({prior,action,releaseEnabled:true,...extra}).allowed;
test('original once, copy only after original confirmed, never repeat',()=>{
 assert.equal(allow(null,'original_reserved'),true);
 assert.equal(allow(null,'copy_reserved'),false);
 assert.equal(allow('original_reserved','original_reserved'),false);
 assert.equal(allow('original_confirmed','copy_reserved'),true);
 assert.equal(allow('copy_confirmed','copy_reserved'),false);
});
test('lost response blocks reprint and requires reconciliation',()=>{
 assert.equal(allow('original_reserved','original_uncertain'),true);
 assert.equal(allow('original_uncertain','original_reserved'),false);
 assert.equal(allow('original_uncertain','copy_reserved'),false);
 assert.equal(allow('original_uncertain','original_reconciled_confirmed'),true);
 assert.equal(allow('original_reconciled_confirmed','copy_reserved'),true);
 assert.equal(fiscalRecoveryStatus('original_uncertain').automaticRetry,false);
});
test('no proof of completion leads to hold not reissue',()=>{
 assert.equal(allow('original_uncertain','original_recovery_hold'),true);
 assert.equal(allow('original_recovery_hold','original_reserved'),false);
 assert.equal(fiscalRecoveryStatus('original_recovery_hold').disposition,'manual_protocol_required');
 assert.equal(allow(null,'original_reserved',{otherDevicePending:true}),false);
});
test('suspension blocks new reservations but permits historical result',()=>{
 assert.equal(allow(null,'original_reserved',{releaseEnabled:false}),false);
 assert.equal(allow('original_uncertain','original_reconciled_confirmed',{releaseEnabled:false}),true);
 assert.equal(allow('original_confirmed','copy_reserved',{releaseEnabled:false}),false);
 assert.equal(allow('original_uncertain','original_reconciled_confirmed',{sameDevice:false}),false);
});
