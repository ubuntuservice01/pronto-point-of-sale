import test from 'node:test';
import assert from 'node:assert/strict';
import {continuityPayload,normalizeContinuity,renderContinuity} from '../src/continuity-control.js';
const empty={page:0,total:0,revision:0,items:[],latest_full_backup:null,latest_archive_check:null,latest_restore_test:null,backup_overdue:true,restore_overdue:true,checked_at:'2026-12-03T00:00:00Z'};
const fields=(extra={})=>new Map(Object.entries({occurred:'2026-12-03T00:00:00Z',evidence:'QA-001',reason:'Evidência externa registada',...extra}));
test('no evidence is not backup success',()=>{assert.match(renderContinuity(normalizeContinuity(empty)),/Sem evidência registada/);assert.throws(()=>normalizeContinuity({...empty,backup_overdue:false}));});
test('success needs scope hash and recovery point',()=>{assert.throws(()=>continuityPayload(fields({outcome:'passed',scope:'database_storage'}),'backup',0));assert.equal(continuityPayload(fields({outcome:'passed',scope:'database_storage',hash:'a'.repeat(64),recovery:'2026-12-02T23:00:00Z'}),'backup',0).p_scope,'database_storage');});
test('restore requires linked backup and duration',()=>{assert.throws(()=>continuityPayload(fields({outcome:'passed',hash:'a'.repeat(64),backup:'2'}),'restore_test',2));assert.equal(continuityPayload(fields({outcome:'passed',hash:'a'.repeat(64),backup:'2',duration:'120'}),'restore_test',2).p_duration_minutes,120);});
test('no destructive action',()=>assert.throws(()=>continuityPayload(fields(),'restore_production',0)));
