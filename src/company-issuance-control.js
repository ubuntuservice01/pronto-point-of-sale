const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const labels={prepare:'Em avaliação',review:'Documentação revista',suspend:'Suspensa'};
const actions={prepare:'Registar avaliação',review:'Registar revisão documental',suspend:'Suspender emissão'};
export function issuanceActions(r){
 if(r.enabled)return ['suspend'];
 if(r.action==='suspend')return [];
 if(!r.active_scope)return ['suspend'];
 if(r.action==='prepare')return ['review','suspend'];
 return ['prepare','suspend'];
}
export function normalizeIssuanceSnapshot(r){
 if(!r||!uint(r.page)||!uint(r.total)||!uint(r.enabled_count)||r.enabled_count>r.total||typeof r.preapproval_locked!=='boolean'||!Array.isArray(r.items)||r.items.length>50||r.items.length>r.total)throw Error('issuance_response_invalid');
 for(const x of r.items){
  if(!uuid(x.business_id)||typeof x.name!=='string'||typeof x.active_scope!=='boolean'||typeof x.enabled!=='boolean'||!uint(x.revision)||!(x.action===null||Object.hasOwn(labels,x.action))||!Array.isArray(x.history)||x.history.length>20||(x.revision===0?(x.history.length!==0||x.action!==null):(!x.history.length||x.history[0].revision!==x.revision||x.history[0].action!==x.action)))throw Error('issuance_response_invalid');
 }
 if(new Set(r.items.map(x=>x.business_id)).size!==r.items.length)throw Error('issuance_response_invalid');
 return r;
}
export function issuancePayload(fd,row){
 const val=k=>String(fd.get(k)||'').trim(),action=val('action'),evidence=val('evidence'),version=val('version'),reason=val('reason');
 if(!uuid(row.business_id)||!uint(row.revision)||typeof row.enabled!=='boolean'||!issuanceActions(row).includes(action)||evidence.length<5||evidence.length>500||version.length<3||version.length>150||reason.length<10||reason.length>1000)throw Error('issuance_invalid');
 return {p_business:row.business_id,p_expected:row.revision,p_expected_enabled:row.enabled,p_action:action,p_evidence:evidence,p_version:version,p_reason:reason};
}
export function renderIssuanceControl(r){
 if(!r)return '<section class="pronto-admin-panel"><p>Dados indisponíveis. Actualize.</p></section>';
 return '<section class="pronto-admin-panel"><h2>Autorizações fiscais por empresa</h2><p>Empresas: '+r.total+' · Autorizações técnicas activas: '+r.enabled_count+'</p><p><strong>'+esc(r.preapproval_locked&&r.enabled_count===0?'Bloqueio pré-homologação activo':'ATENÇÃO: verificar estado da autorização técnica')+'</strong></p><p>Avaliação e revisão não habilitam emissão. Nesta fase nenhuma operação activa ou reactiva emissão fiscal. A suspensão bloqueia novas emissões sem eliminar documentos. Não confundir mensalidade com autorização fiscal.</p></section><section class="pronto-admin-panel">'+
 r.items.map(x=>'<details><summary><strong>'+esc(x.name)+'</strong> · '+esc(x.enabled?'Emissão tecnicamente activa — verificar autorização':x.action==='suspend'?'Suspensa — emissão bloqueada':'Emissão bloqueada')+'</summary><p>Preparação: '+esc(labels[x.action]||'Não avaliada')+' · Empresa '+(x.active_scope?'activa':'inactiva / arquivada')+'</p>'+
 (x.enabled&&x.action==='suspend'?'<p role="alert">Divergência: emissão activa apesar de suspensão registada. Investigar e suspender.</p>':'')+
 (x.authorization_reference?'<p>Referência existente: '+esc(x.authorization_reference)+'</p>':'')+
 (issuanceActions(x).length?'<form data-issuance-business="'+esc(x.business_id)+'"><label>Decisão<select name="action">'+issuanceActions(x).map(a=>'<option value="'+a+'">'+esc(actions[a])+'</option>').join('')+'</select></label><label>Referência documental real<input name="evidence" required minlength="5" maxlength="500"></label><label>Versão / revisão<input name="version" required minlength="3" maxlength="150"></label><label>Motivo<textarea name="reason" required minlength="10" maxlength="1000"></textarea></label><button type="submit">Registar decisão</button></form>':'<p>Suspensão registada; reactivação indisponível nesta fase.</p>')+
 '<h4>Últimas 20 decisões da empresa</h4>'+x.history.map(h=>'<p>'+esc(labels[h.action])+' · '+esc(h.recorded_at)+' · Autor '+esc(h.actor_id)+'<br>'+esc(h.evidence_reference)+' · '+esc(h.version_reference)+' · '+esc(h.reason)+'</p>').join('')+'</details>').join('')+
 '<button type="button" data-issuance-page="'+Math.max(0,r.page-1)+'" '+(r.page===0?'disabled':'')+'>Anterior</button> Página '+(r.page+1)+' <button type="button" data-issuance-page="'+(r.page+1)+'" '+((r.page+1)*50>=r.total?'disabled':'')+'>Seguinte</button></section>';
}
