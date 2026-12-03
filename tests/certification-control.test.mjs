import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCertification,renderCertification,certificationPayload} from '../src/certification-control.js';
const blank={page:0,total:13,overdue:0,evidence_items:0,items:[],history:[],platform:null,preapproval_locked:true,authorized_companies:0,certification_verified:false,checked_at:'2026-12-03T00:00:00Z'};
const fields=(extra={})=>new Map(Object.entries({stage:'in_progress',source:'OF-001',evidence:'DOC-001',version:'v0.13.0',responsible:'Equipa fiscal',reason:'Preparação da documentação',...extra}));
test('no certification can be declared by this module',()=>{assert.match(renderCertification(normalizeCertification(blank)),/Homologação não verificada/);assert.throws(()=>normalizeCertification({...blank,certification_verified:true}));assert.throws(()=>certificationPayload(fields({stage:'approved'}),{key:'at_decision',revision:0}));});
test('new requirement and evidence are explicit',()=>{const p=certificationPayload(fields({key:'oficio-001',title:'Exigência adicional',due:'2026-12-10'}),null);assert.equal(p.p_key,'at-oficio-001');assert.equal(p.p_expected,0);assert.throws(()=>certificationPayload(fields({key:'oficio-001',title:'Exigência adicional',due:'2026-02-30'}),null));});
test('update carries expected revision, no title override',()=>{const p=certificationPayload(fields({stage:'response_recorded'}),{key:'at_decision',revision:3});assert.equal(p.p_expected,3);assert.equal(p.p_title,null);assert.throws(()=>certificationPayload(fields(),{key:'fake',revision:0}));});
test('contradictory counts rejected',()=>assert.throws(()=>normalizeCertification({...blank,overdue:14})));
