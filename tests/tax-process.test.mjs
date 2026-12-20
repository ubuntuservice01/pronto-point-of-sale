import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeTaxProcess,renderTaxProcess,renderTaxProcessShell,taxProcessFilePayload,taxProcessDownloadData,verifyTaxProcessDownload,matchTaxOriginal,TAX_PROCESS_MAX_BYTES} from '../src/tax-process.js';
import {renderTaxAuthority} from '../src/tax-authority.js';
const business='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222';
const bytes=new TextEncoder().encode('%PDF-1.4\n%%EOF\n'),sha256=createHash('sha256').update(bytes).digest('hex');
const state={business_id:business,revision:1,archive_enabled:true,signed:true,submitted:false,response:false,stage:'signed',events:[{revision:1,kind:'signed_request',reference:'<script>test</script>',created_at:'2026-12-11T00:00:00Z',sha256,bytes:bytes.length,decision:null,reason:null,actor_id:actor}]};
test('tenant scoped state and safe markup; merchant and admin controls separated',()=>{
 assert.equal(normalizeTaxProcess(state,business),state);
 assert.throws(()=>normalizeTaxProcess(state,actor));
 assert.throws(()=>normalizeTaxProcess({...state,submitted:false,response:true},business));
 assert.throws(()=>normalizeTaxProcess({...state,events:[...state.events,...state.events]},business));
 const merchant=renderTaxProcess(state);assert.match(merchant,/data-tax-evidence/);assert.doesNotMatch(merchant,/<script>/);assert.doesNotMatch(merchant,/data-tax-review/);
 assert.match(merchant,/submission_receipt/);assert.doesNotMatch(merchant,/value="at_authorization"/);
 const admin=renderTaxProcess(state,true);assert.match(admin,/data-tax-review/);assert.doesNotMatch(admin,/value="reviewed"/);
 assert.doesNotMatch(renderTaxProcess(state,true,true),/data-tax-review/);
 assert.match(renderTaxProcessShell(business),/Meu Processo Fiscal/);
 const disabled=renderTaxProcess({...state,archive_enabled:false});assert.match(disabled,/ainda não activado/);assert.doesNotMatch(disabled,/data-tax-evidence|data-tax-evidence-download/);
 assert.match(renderTaxAuthority({grant:{id:business,role:'owner',name:'Teste'}}),/Meu Processo Fiscal/);
 assert.equal(renderTaxAuthority({grant:{id:business,role:'cashier'}}),'');
});
test('file bounds, PDF header, scoped download and actual SHA-256 integrity',async()=>{
 const b64=await taxProcessFilePayload({size:bytes.length,type:'application/pdf',name:'file.pdf',arrayBuffer:async()=>bytes.buffer});
 assert.equal(b64,Buffer.from(bytes).toString('base64'));
 await assert.rejects(taxProcessFilePayload({size:TAX_PROCESS_MAX_BYTES+1,type:'application/pdf',name:'file.pdf'}));
 await assert.rejects(taxProcessFilePayload({size:8,type:'application/pdf',name:'file.pdf',arrayBuffer:async()=>new Uint8Array(8).buffer}));
 const r={business_id:business,revision:1,kind:'signed_request',base64:b64,sha256};
 const data=taxProcessDownloadData(r,business,1);
 assert.deepEqual(data.bytes,bytes);await verifyTaxProcessDownload(data);
 await assert.rejects(verifyTaxProcessDownload({...data,sha256:'0'.repeat(64)}));
 assert.throws(()=>taxProcessDownloadData(r,actor,1));assert.throws(()=>taxProcessDownloadData(r,business,2));
});
test('SQL keeps private evidence separate from fiscal release and scopes every operation',()=>{
 const sql=readFileSync(new URL('../docs/sql/pronto_tax_process.sql',import.meta.url),'utf8');
 assert.match(sql,/enable row level security/);assert.match(sql,/active_member_role\(p_business\)/);assert.match(sql,/auth\.sessions/);
 assert.match(sql,/is_ubuntu_super_admin\(\)/);assert.match(sql,/where business_id=p_business and revision=p_revision/);
 assert.match(sql,/tax_process_archive_enabled/);assert.match(sql,/tax_process_archive_disabled/);assert.match(sql,/tax_process_verification_rollback/);assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/tax_process_conflict/);assert.match(sql,/tax_process_no_truncate/);
 assert.match(sql,/s\.response>s\.submitted/);assert.match(sql,/security invoker set search_path/);
 assert.doesNotMatch(sql,/\bupdate\s+public\./i);assert.doesNotMatch(sql,/grant\s+.+\s+on table\s+pronto_private\.tax_process_events/i);
});

test('archive gate SQL uses a matched dollar quote',()=>{
 const sql=readFileSync(new URL('../docs/sql/pronto_tax_process.sql',import.meta.url),'utf8');
 assert.match(sql,/tax_process_archive_enabled\(\) returns boolean\s+language sql stable security invoker set search_path='' as \$gate\$[\s\S]*?\$gate\$;/);
 assert.doesNotMatch(sql,/as \$\s*\n/);
});

test('the archive shows the next step and only offers downloads to the uploader',()=>{
 const prepared={...state,preparation:{nuit:true,configured:false,active_series:false}};
 const html=renderTaxProcess(normalizeTaxProcess(prepared,business));
 assert.match(html,/Preparação da empresa · 1 de 3/);
 assert.match(html,/value="submission_receipt" selected/);
 assert.match(html,/name="archive_ack" required/);
 assert.match(html,/data-tax-compare="1"/);
 assert.doesNotMatch(html,/data-tax-evidence-download/);
 const own={...prepared,events:[{...state.events[0],can_download:true}]};
 assert.match(renderTaxProcess(normalizeTaxProcess(own,business)),/data-tax-evidence-download="1"/);
 const other={...prepared,events:[{...state.events[0],can_download:false}]};
 assert.doesNotMatch(renderTaxProcess(normalizeTaxProcess(other,business),true),/data-tax-evidence-download/);
 assert.throws(()=>normalizeTaxProcess({...prepared,preparation:{...prepared.preparation,nuit:'yes'}},business));
 assert.throws(()=>normalizeTaxProcess({...prepared,events:[{...state.events[0],can_download:1}]},business));
 assert.doesNotMatch(renderTaxProcess({...prepared,archive_enabled:false}),/data-tax-compare|archive_ack/);
});
test('a separately obtained original is compared locally against its exact revision',async()=>{
 const event=state.events[0];
 const original=new File([bytes],'original.pdf',{type:'application/pdf'});
 assert.equal(await matchTaxOriginal(original,event),event.revision);
 const other=new File([bytes.with(-1,1)],'another.pdf',{type:'application/pdf'});
 await assert.rejects(matchTaxOriginal(other,event),/integrity_invalid/);
 await assert.rejects(matchTaxOriginal(original,{...event,kind:'admin_review'}),/invalid_pdf/);
});
test('the archive patch retains private authorisation, does not enable issuance or create decisions',()=>{
 const sql=readFileSync(new URL('../docs/sql/pronto_tax_process_private_archive_controls.sql',import.meta.url),'utf8');
 assert.match(sql,/tax_process_assert\(p_business,p_admin,false\)/);
 assert.match(sql,/document_bytes is not null and actor_id=auth.uid\(\)/);
 assert.match(sql,/actor_id is distinct from auth.uid\(\)/);
 assert.match(sql,/tax_process_archive_enabled\(\)/);
 assert.match(sql,/tax_archive_check before insert/);
 assert.match(sql,/auth.uid\(\) is null or not pronto_private.is_ubuntu_super_admin\(\)/);
 assert.doesNotMatch(sql,/drop trigger|disable trigger|insert into|update pronto_private[.]fiscal_issue_release|grant .* to anon/i);
});
