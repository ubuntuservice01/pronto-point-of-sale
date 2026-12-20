// Fiscal governance, not fiscal issuance. All records are server-authorized.
import {renderTaxProcessShell} from './tax-process.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const labels={preparation:'Em preparação',submitted:'Dossier submetido',under_review:'Em avaliação',response_received:'Resposta recebida — por validar',corrections_required:'Correcções necessárias',pending:'Por rever',reviewed:'Revisão técnica registada'};
const platformStages=['preparation','submitted','under_review','response_received','corrections_required'];
const companyStages=['pending','reviewed','corrections_required'];
const totalKeys=['businesses','active_businesses','enabled_businesses','configured_businesses','series','active_series','accounting_plans','issued_documents','gl_entries'];
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const fmt=s=>s?new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'}):'—';
function review(x,stages){
 return x&&uint(x.revision)&&stages.includes(x.stage)&&(x.revision===0?x.recorded_at===null:iso(x.recorded_at)&&typeof x.evidence_reference==='string'&&typeof x.version_reference==='string'&&typeof x.reason==='string');
}
export function normalizeFiscalCompliance(r){
 if(!r||r.certification_verified!==false||typeof r.preapproval_locked!=='boolean'||!iso(r.checked_at)||!uint(r.page)||r.page_size!==50||!review(r.platform,platformStages)||!r.totals||!totalKeys.every(k=>uint(r.totals[k]))||!Array.isArray(r.businesses)||r.businesses.length>50||!Array.isArray(r.history)||r.history.length>50)throw Error('compliance_response_invalid');
 if(r.archive!=null){
  const a=r.archive;
  const empty=a.reported_version===null&&a.reported_revision===null&&a.report_recorded_at===null;
  if(typeof a.enabled!=='boolean'||(!empty&&(!/^[0-9]{1,5}[.][0-9]{1,5}[.][0-9]{1,5}$/.test(a.reported_version)||!/^[a-f0-9]{40}$/.test(a.reported_revision)||!iso(a.report_recorded_at))))throw Error('compliance_response_invalid');
 }
 if(r.totals.enabled_businesses>r.totals.businesses||r.totals.active_businesses>r.totals.businesses||!r.businesses.every(b=>uuid(b.business_id)&&typeof b.name==='string'&&typeof b.status==='string'&&typeof b.archived==='boolean'&&typeof b.release_enabled==='boolean'&&typeof b.fiscal_configured==='boolean'&&typeof b.accounting_plan==='boolean'&&uint(b.active_series)&&review(b,companyStages))||new Set(r.businesses.map(b=>b.business_id)).size!==r.businesses.length||!r.history.every(h=>(h.business_id===null||uuid(h.business_id))&&uuid(h.actor_id)&&h.revision>0&&review(h,h.business_id===null?platformStages:companyStages)))throw Error('compliance_response_invalid');
 return r;
}
export function complianceRecordInput(scope,form){
 const expected=scope.revision,stage=String(form.get('stage')||''),evidence=String(form.get('evidence')||'').trim(),version=String(form.get('version')||'').trim(),reason=String(form.get('reason')||'').trim(),business=scope.business_id||null;
 if(!uint(expected)||(business!==null&&!uuid(business))||!(business?companyStages:platformStages).includes(stage)||evidence.length<3||evidence.length>300||version.length<3||version.length>150||reason.length<10||reason.length>1000)throw Error('compliance_invalid');
 return {p_business:business,p_expected:expected,p_stage:stage,p_evidence:evidence,p_version:version,p_reason:reason};
}
const chip=(name,value)=>'<article class="pronto-admin-panel"><small>'+esc(name)+'</small><h2>'+esc(value)+'</h2></article>';
const form=(scope)=>'<form data-compliance-record data-business="'+esc(scope.business_id||'')+'" data-revision="'+esc(scope.revision)+'"><label>Etapa<select name="stage">'+(scope.business_id?companyStages:platformStages).map(k=>'<option value="'+k+'"'+(k===scope.stage?' selected':'')+'>'+esc(labels[k])+'</option>').join('')+'</select></label><label>Referência real da evidência<input name="evidence" maxlength="300" minlength="3" required placeholder="Referência do dossier, ofício ou revisão"></label><label>Versão / revisão analisada<input name="version" maxlength="150" minlength="3" required placeholder="Versão e revisão verificadas"></label><label>Motivo e observações<textarea name="reason" minlength="10" maxlength="1000" required rows="3"></textarea></label><button type="submit" class="primary">Registar decisão administrativa</button></form>';
function archiveSummary(a){
 if(!a)return '';
 const report=a.reported_revision?'<p>Versão indicada pelo responsável após contacto telefónico com a AT · <strong>'+esc(a.reported_version)+'</strong> · revisão <code>'+esc(a.reported_revision.slice(0,8))+'</code></p>'+
  '<p>Referência registada em '+esc(fmt(a.report_recorded_at))+'. A comunicação telefónica fica separada da decisão escrita. Confira o número, a data, a versão e as condições no documento da AT.</p>':'';
 return '<section class="pronto-admin-panel"><h3>Arquivo de comprovativos · '+(a.enabled?'Activo':'Inactivo')+'</h3>'+
  (a.enabled?'<p>Abra a empresa em «Preparação por empresa» e consulte o processo para conferir as referências e comparar os originais.</p>':'')+report+'</section>';
}
export function renderFiscalCompliance(r){
 if(!r)return '<section class="pronto-admin-panel"><h2>Conformidade fiscal</h2><p>Dados indisponíveis. Utilize Actualizar.</p></section>';
 const t=r.totals,p=r.platform,warning=!r.preapproval_locked||t.enabled_businesses!==0;
 return '<section class="pronto-admin-panel"><h2>Central de conformidade fiscal</h2><p>Consulta do servidor: '+esc(fmt(r.checked_at))+'</p><p role="status" class="admin360-fiscal-status" data-tone="'+(warning?'danger':'warn')+'"><strong>'+esc(warning?'ATENÇÃO: estado de bloqueio inesperado. Suspender a utilização fiscal e investigar.':'Emissão oficial bloqueada — homologação não verificada')+'</strong></p><p>A etapa administrativa não concede certificação, não habilita emissão, não modifica séries, documentos ou lançamentos. A aprovação formal da AT e validação técnica exigem procedimento separado.</p></section>'+
 archiveSummary(r.archive)+
 '<div class="pronto-admin-grid admin360-fiscal-metrics">'+[chip('Empresas registadas',t.businesses),chip('Empresas activas',t.active_businesses),chip('Autorizações técnicas activas',t.enabled_businesses),chip('Empresas com configuração fiscal',t.configured_businesses),chip('Séries activas / total',t.active_series+' / '+t.series),chip('Planos contabilísticos',t.accounting_plans),chip('Documentos fiscais emitidos',t.issued_documents),chip('Lançamentos contabilísticos',t.gl_entries)].join('')+'</div>'+
 '<section class="pronto-admin-panel"><h3>Processo junto da Autoridade Tributária</h3><p>Etapa documental: <strong>'+esc(labels[p.stage])+'</strong> · Revisão '+esc(p.revision)+'</p><p>Referência: '+esc(p.evidence_reference||'Nenhum registo')+' · Versão no documento: '+esc(p.version_reference||'Por confirmar')+'</p><p>'+esc(p.reason||'')+'</p><p>Introduza referências de documentos reais. Uma resposta recebida não é aprovação verificada. Não inclua credenciais ou dados de clientes.</p>'+form(p)+'</section>'+
 '<section class="pronto-admin-panel"><h3>Preparação por empresa</h3><p>O estado da revisão é informativo e independente da autorização técnica. Não são apresentados valores de vendas, NUIT de clientes ou documentos individuais.</p>'+
 (r.businesses.length?r.businesses.map(b=>'<details class="pronto-admin-panel"><summary><strong>'+esc(b.name)+'</strong> · '+esc(b.archived?'Arquivada':b.status)+' · '+esc(b.release_enabled?'Autorização técnica activa':'Emissão bloqueada')+' · '+esc(labels[b.stage])+'</summary><p>Configuração fiscal: '+(b.fiscal_configured?'Sim':'Não')+' · Plano de contas: '+(b.accounting_plan?'Sim':'Não')+' · Séries activas: '+esc(b.active_series)+'</p><p>Revisão '+esc(b.revision)+' · Referência: '+esc(b.evidence_reference||'—')+' · Versão: '+esc(b.version_reference||'—')+'</p><p>'+esc(b.reason||'')+'</p>'+(b.release_enabled?'<p>Referência de autorização técnica: '+esc(b.authorization_reference||'—')+'</p>':'')+(b.archived?'<p>Empresa arquivada; consulta apenas.</p>':form(b))+renderTaxProcessShell(b.business_id,true)+'</details>').join(''):'<p>Sem empresas nesta página.</p>')+
 '<div><button type="button" data-compliance-page="'+(Math.max(0,r.page-1))+'" '+(r.page===0?'disabled':'')+'>Anterior</button> Página '+(r.page+1)+' <button type="button" data-compliance-page="'+(r.page+1)+'" '+((r.page+1)*50>=t.businesses?'disabled':'')+'>Seguinte</button></div></section>'+
 '<section class="pronto-admin-panel"><h3>Últimas 50 decisões registadas</h3>'+(r.history.length?r.history.map(h=>'<article><strong>'+esc(h.business_name||'Plataforma')+' · '+esc(labels[h.stage])+'</strong><p>Revisão '+esc(h.revision)+' · '+esc(fmt(h.recorded_at))+' · Autor '+esc(h.actor_id)+'</p><p>Referência: '+esc(h.evidence_reference)+' · Versão: '+esc(h.version_reference)+'</p><p>'+esc(h.reason)+'</p></article>').join(''):'<p>Nenhuma decisão registada. Não foram criadas evidências fictícias.</p>')+'</section>';
}
