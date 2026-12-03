const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const reportLabels={invoice_register:'Registo de facturas',correction_register:'Registo de rectificações',monthly_fiscal_maps:'Mapas fiscais mensais',vat_assessment:'Apuramento do IVA',trial_balance:'Balancete',journal:'Diário contabilístico',ledger:'Razão Geral',internal_fiscal_source:'Extracção interna JSON',experimental_fiscal_xml:'XML experimental — referência PT',official_saft_moz:'SAF-T Moçambique — pendente'};
const stages={review_requested:'Revisão solicitada',review_recorded:'Análise registada',corrections_required:'Correcções necessárias'};
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const known=(o,k)=>Object.hasOwn(o,k);
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const validReview=(x)=>x&&uint(x.revision)&&(x.revision===0?x.stage===null:known(stages,x.stage)&&iso(x.recorded_at)&&typeof x.version_reference==='string'&&typeof x.evidence_reference==='string'&&typeof x.reason==='string');
export function normalizeExportControl(r){
 if(!r||r.official_saft_enabled!==false||r.submission_enabled!==false||!iso(r.checked_at)||!uint(r.total)||!Array.isArray(r.catalog)||r.catalog.length!==Object.keys(reportLabels).length||!Array.isArray(r.history)||r.history.length>100)throw Error('export_control_response_invalid');
 if(new Set(r.catalog.map(x=>x.kind)).size!==r.catalog.length||!r.catalog.every(x=>known(reportLabels,x.kind)&&validReview(x)&&uint(x.exports)&&uint(x.businesses)&&x.businesses<=x.exports&&x.formats&&typeof x.formats==='object'&&!Array.isArray(x.formats)&&Object.entries(x.formats).every(([k,v])=>['csv','xlsx','xml','json','pdf'].includes(k)&&uint(v))&&Object.values(x.formats).reduce((a,b)=>a+b,0)===x.exports)||r.catalog.reduce((a,b)=>a+b.exports,0)!==r.total||r.catalog.find(x=>x.kind==='official_saft_moz').exports!==0||!r.history.every(h=>known(reportLabels,h.report_kind)&&h.revision>0&&validReview(h)&&typeof h.actor_id==='string'))throw Error('export_control_response_invalid');
 return r;
}
export function exportReviewPayload(fd,row){
 const get=k=>String(fd.get(k)||'').trim(),stage=get('stage'),version=get('version'),evidence=get('evidence'),reason=get('reason');
 if(!row||!known(reportLabels,row.kind)||!uint(row.revision)||!known(stages,stage)||version.length<3||version.length>150||evidence.length<5||evidence.length>500||reason.length<10||reason.length>1000)throw Error('export_review_invalid');
 return {p_kind:row.kind,p_expected:row.revision,p_stage:stage,p_version:version,p_evidence:evidence,p_reason:reason};
}
const fmt=s=>new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'});
export function renderExportControl(r){
 if(!r)return '<section class="pronto-admin-panel">Dados indisponíveis. Actualize.</section>';
 return '<section class="pronto-admin-panel"><h2>Exportações fiscais e SAF-T</h2><p><strong>SAF-T Moz oficial indisponível — especificações e homologação pendentes.</strong></p><p>'+r.total+' preparações de exportação registadas · '+esc(fmt(r.checked_at))+'</p><p>Contagens de preparações, não entregas à AT nem prova de descarga ou autenticidade dos ficheiros. Os relatórios são gerados pelo comerciante. Revisões não alteram modelos, valores, regras ou autorização fiscal.</p></section><section class="pronto-admin-panel"><h3>Catálogo central de padrões</h3>'+
 r.catalog.map(x=>'<details><summary><strong>'+esc(reportLabels[x.kind])+'</strong> · '+esc(stages[x.stage]||'Sem revisão registada')+'</summary><p>'+esc(x.exports)+' preparações · '+esc(x.businesses)+' empresas · '+esc(Object.entries(x.formats).map(([k,v])=>k.toUpperCase()+': '+v).join(' / ')||'Sem formatos registados')+'</p>'+
 (x.kind==='official_saft_moz'?'<p>Obter XSD oficial, dicionário, regras e exemplos da AT; implementar e testar em código. Não submeter XML experimental.</p>':x.kind==='experimental_fiscal_xml'||x.kind==='internal_fiscal_source'?'<p>Modelo interno de preparação; não constitui ficheiro SAF-T oficial.</p>':'<p>Relatório existente; o registo de revisão não comprova aceitação pela AT.</p>')+
 '<p>Versão: '+esc(x.version_reference||'—')+' · Evidência: '+esc(x.evidence_reference||'—')+'</p><p>'+esc(x.reason||'')+'</p><form data-export-review="'+esc(x.kind)+'"><label>Etapa<select name="stage">'+Object.entries(stages).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select></label><label>Versão ou revisão do padrão<input name="version" required minlength="3" maxlength="150"></label><label>Referência documental real<input name="evidence" required minlength="5" maxlength="500"></label><label>Resultados, campos e regras a rever<textarea name="reason" required minlength="10" maxlength="1000"></textarea></label><button type="submit">Registar revisão</button></form></details>').join('')+
 '</section><section class="pronto-admin-panel"><h3>Últimas 100 decisões</h3>'+r.history.map(h=>'<p><strong>'+esc(reportLabels[h.report_kind])+' · '+esc(stages[h.stage])+'</strong><br>'+esc(fmt(h.recorded_at))+' · '+esc(h.actor_id)+' · '+esc(h.version_reference)+' · '+esc(h.evidence_reference)+'<br>'+esc(h.reason)+'</p>').join('')+'</section>';
}
