import test from 'node:test';
import assert from 'node:assert/strict';
import {issuanceActions,issuancePayload,normalizeIssuanceSnapshot,renderIssuanceControl} from '../src/company-issuance-control.js';
const row={business_id:'12345678-1234-1234-1234-123456789abc',active_scope:true,enabled:false,revision:0,action:null};
const fields=action=>new Map(Object.entries({action,evidence:'DOC-001',version:'0.13.0',reason:'Avaliação de documentação'}));
test('no activation or reactivation action',()=>{for(const action of ['activate','authorize','reactivate'])assert.throws(()=>issuancePayload(fields(action),row));assert.deepEqual(issuanceActions({...row,action:'suspend'}),[]);});
test('review requires preparation',()=>{assert.throws(()=>issuancePayload(fields('review'),row));assert.equal(issuancePayload(fields('review'),{...row,revision:4,action:'prepare'}).p_expected,4);});
test('enabled or inactive scope can only suspend',()=>{for(const x of [{...row,enabled:true},{...row,active_scope:false}]){assert.deepEqual(issuanceActions(x),['suspend']);assert.equal(issuancePayload(fields('suspend'),x).p_expected_enabled,x.enabled);}});
test('missing or inconsistent snapshot fails closed',()=>{assert.throws(()=>normalizeIssuanceSnapshot({page:0,total:0,enabled_count:1,preapproval_locked:true,items:[]}));assert.match(renderIssuanceControl(normalizeIssuanceSnapshot({page:0,total:0,enabled_count:0,preapproval_locked:true,items:[]})),/Bloqueio pré-homologação activo/);});
