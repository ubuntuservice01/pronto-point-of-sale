const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const labels={backup:'Cópia de segurança',archive_check:'Verificação de arquivo',restore_test:'Teste de recuperação isolado',retention_review:'Revisão da conservação',incident:'Incidente de continuidade'};
const results={passed:'Sucesso declarado',failed:'Falha declarada',recorded:'Registado'};
const scopes={database_only:'Só base de dados',database_storage:'Base de dados + Storage'};
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const utc=s=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s)&&iso(s)&&new Date(s).toISOString().replace('.000Z','Z')===s;
const sha=s=>/^[a-f0-9]{64}$/.test(s);
const validEvent=e=>e&&uint(e.revision)&&e.revision>0&&Object.hasOwn(labels,e.kind)&&Object.hasOwn(results,e.outcome)&&iso(e.occurred_at)&&iso(e.recorded_at)&&typeof e.evidence==='string'&&typeof e.reason==='string'&&typeof e.actor_id==='string';
export function normalizeContinuity(r){
 if(!r||!uint(r.page)||!uint(r.total)||!uint(r.revision)||typeof r.backup_overdue!=='boolean'||typeof r.restore_overdue!=='boolean'||!iso(r.checked_at)||!Array.isArray(r.items)||r.items.length>50||r.items.length>r.total||!r.items.every(validEvent))throw Error('continuity_response_invalid');
 for(const [key,kind] of [['latest_full_backup','backup'],['latest_archive_check','archive_check'],['latest_restore_test','restore_test']])if(r[key]!==null&&(!validEvent(r[key])||r[key].kind!==kind))throw Error('continuity_response_invalid');
 if(r.latest_full_backup===null&&(!r.backup_overdue||r.latest_archive_check!==null))throw Error('continuity_response_invalid');
 if(r.latest_full_backup!==null&&(r.latest_full_backup.outcome!=='passed'||r.latest_full_backup.scope!=='database_storage'||!iso(r.latest_full_backup.recovery_point)))throw Error('continuity_response_invalid');
 if(r.latest_archive_check!==null&&r.latest_archive_check.backup_revision!==r.latest_full_backup.revision)throw Error('continuity_response_invalid');
 if(r.latest_restore_test===null&&!r.restore_overdue)throw Error('continuity_response_invalid');
 return r;
}
export function continuityPayload(fd,kind,revision){
 const get=k=>String(fd.get(k)||'').trim(),outcome=get('outcome')||'recorded',occurred=get('occurred'),evidence=get('evidence'),reason=get('reason');
 if(!uint(revision)||!Object.hasOwn(labels,kind)||!utc(occurred)||evidence.length<5||evidence.length>500||reason.length<10||reason.length>1000)throw Error('continuity_invalid');
 const p={p_expected:revision,p_kind:kind,p_outcome:outcome,p_occurred_at:occurred,p_backup_revision:null,p_scope:null,p_archive_sha256:null,p_recovery_point:null,p_duration_minutes:null,p_evidence:evidence,p_reason:reason};
 if(kind==='retention_review'||kind==='incident'){if(outcome!=='recorded')throw Error('continuity_invalid');return p;}
 if(!['passed','failed'].includes(outcome))throw Error('continuity_invalid');
 if(kind==='backup'){
  p.p_scope=get('scope');if(!Object.hasOwn(scopes,p.p_scope))throw Error('continuity_invalid');
  if(outcome==='passed'){p.p_archive_sha256=get('hash');p.p_recovery_point=get('recovery');if(!sha(p.p_archive_sha256)||!utc(p.p_recovery_point)||p.p_recovery_point>occurred)throw Error('continuity_invalid');}
 }else{
  p.p_backup_revision=Number(get('backup'));p.p_archive_sha256=get('hash');
  if(!uint(p.p_backup_revision)||p.p_backup_revision<1||!sha(p.p_archive_sha256))throw Error('continuity_invalid');
  if(kind==='restore_test'){p.p_duration_minutes=Number(get('duration'));if(!uint(p.p_duration_minutes)||p.p_duration_minutes<1||p.p_duration_minutes>10080)throw Error('continuity_invalid');}
 }
 return p;
}
const fmt=s=>s?new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'}):'—';
const input=(label,name,extra='')=>'<label>'+label+'<input name="'+name+'" '+extra+'></label>';
const dateInput=(label,name)=>input(label,name,'placeholder="2026-12-03T00:00:00Z" maxlength="20"');
const hashInput=input('SHA-256 do arquivo cifrado','hash','minlength="64" maxlength="64" pattern="[0-9a-f]{64}"');
const outcome='<label>Resultado<select name="outcome"><option value="passed">Sucesso declarado</option><option value="failed">Falha declarada</option></select></label>';
const common=dateInput('Data da ocorrência (UTC)','occurred')+input('Referência de evidência independente (sem segredos)','evidence','required minlength="5" maxlength="500"')+'<label>Justificação e evidências da operação<textarea name="reason" required minlength="10" maxlength="1000"></textarea></label>';
const forms=Object.entries(labels).map(([k,label])=>'<details><summary>'+esc(label)+'</summary><form data-continuity-record="'+k+'">'+(k==='backup'?outcome+'<label>Âmbito<select name="scope"><option value="database_only">Só base de dados</option><option value="database_storage">Base de dados + Storage</option></select></label>'+hashInput+dateInput('Ponto de recuperação UTC (se sucesso)','recovery'):['archive_check','restore_test'].includes(k)?outcome+input('Revisão do backup original','backup','type="number" min="1" required')+hashInput+(k==='restore_test'?input('Duração do exercício (minutos)','duration','type="number" min="1" max="10080" required'):''):'')+common+'<button type="submit">Registar evidência</button></form></details>').join('');
export function renderContinuity(r){
 if(!r)return '<section class="pronto-admin-panel">Dados indisponíveis. Actualize.</section>';
 const b=r.latest_full_backup,c=r.latest_archive_check,t=r.latest_restore_test;
 return '<section class="pronto-admin-panel"><h2>Backups e recuperação</h2><p>Registo administrativo: não verifica destinos externos, não executa cópias ou restauração, nem prova recuperabilidade. Não inclua palavras-passe, tokens ou dados de clientes.</p><p>Último backup completo declarado: '+esc(b?fmt(b.recovery_point):'Sem evidência registada')+'</p><p><strong>'+esc(r.backup_overdue?'ATENÇÃO: ponto de recuperação ausente ou superior a 24 h':'Ponto de recuperação declarado dentro de 24 h')+'</strong></p><p>Verificação do arquivo correspondente: '+esc(c?results[c.outcome]+' · '+fmt(c.occurred_at):'Não registada')+'</p><p><strong>'+esc(r.restore_overdue?'ATENÇÃO: exercício completo ausente, falhado ou superior a 90 dias':'Exercício completo declarado dentro de 90 dias')+'</strong></p><p>Último exercício completo: '+esc(t?results[t.outcome]+' · '+t.duration_minutes+' min · '+fmt(t.occurred_at):'Não registado')+'</p><p>Objectivos propostos: RPO 24 h; RTO 240 min; 30 cópias diárias e 12 mensais. Prazo fiscal legal a confirmar. Sem eliminação automática.</p></section>'+
 '<section class="pronto-admin-panel"><h3>Registar evidências externas</h3>'+forms+'</section><section class="pronto-admin-panel"><h3>Histórico de continuidade</h3>'+r.items.map(e=>'<article><strong>#'+esc(e.revision)+' · '+esc(labels[e.kind])+' · '+esc(results[e.outcome])+'</strong><p>Ocorrência '+esc(fmt(e.occurred_at))+' · Registo '+esc(fmt(e.recorded_at))+' · Autor '+esc(e.actor_id)+'</p><p>'+esc(e.scope?scopes[e.scope]:'')+' '+esc(e.backup_revision?'Backup #'+e.backup_revision:'')+' '+esc(e.duration_minutes?e.duration_minutes+' min':'')+'</p><p>'+esc(e.evidence)+' · '+esc(e.reason)+'</p>'+(e.archive_sha256?'<p>SHA-256: '+esc(e.archive_sha256)+'</p>':'')+'</article>').join('')+
 '<button type="button" data-continuity-page="'+Math.max(0,r.page-1)+'" '+(r.page===0?'disabled':'')+'>Anterior</button> Página '+(r.page+1)+' <button type="button" data-continuity-page="'+(r.page+1)+'" '+((r.page+1)*50>=r.total?'disabled':'')+'>Seguinte</button></section>';
}
