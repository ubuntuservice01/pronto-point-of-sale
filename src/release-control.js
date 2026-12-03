import {softwareVersionEvidence} from './software-version.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const labels={register:'Em preparação',test_review:'Testes revistos',approve:'Aprovação interna registada',record_deploy:'Publicação declarada',withdraw:'Retirada / suspensa'};
const transitions={register:['test_review','withdraw'],test_review:['approve','withdraw'],approve:['record_deploy','withdraw'],record_deploy:['withdraw'],withdraw:[]};
const actions={test_review:'Registar revisão dos testes',approve:'Registar aprovação interna',record_deploy:'Registar publicação verificada externamente',withdraw:'Registar retirada ou suspensão'};
const version=s=>typeof s==='string'&&s.length<=80&&/^[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9.-]+)?$/.test(s);
const sha=(s,n)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s);
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const textField=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.trim().length<=max;
export function normalizeReleaseSnapshot(r){
 if(!r||!uint(r.page)||!uint(r.total)||!Array.isArray(r.items)||r.items.length>20||r.items.length>r.total)throw Error('release_control_response_invalid');
 for(const v of r.items){
  if(!version(v.version)||!sha(v.git_revision,40)||!sha(v.manifest_sha256,64)||typeof v.fiscal_impact!=='boolean'||!uint(v.revision)||v.revision===0||!Object.hasOwn(labels,v.action)||!Array.isArray(v.history)||v.history.length<1||v.history.length>5||v.history[0].revision!==v.revision)throw Error('release_control_response_invalid');
 }
 return r;
}
export function releasePayload(fd,key,snapshot){
 const get=k=>String(fd.get(k)||'').trim(),action=key==='new'?'register':get('action');
 const existing=key==='new'?null:snapshot.items.find(x=>x.version===key);
 const p={p_action:action,p_version:existing?.version||get('version'),p_expected:existing?.revision||0,p_git_revision:null,p_manifest_sha256:null,p_fiscal_impact:null,p_evidence:get('evidence'),p_reason:get('reason'),p_at_reference:null};
 if(!version(p.p_version)||!textField(p.p_evidence,3,1000)||!textField(p.p_reason,10,1000))throw Error('release_control_invalid');
 if(key==='new'){
  p.p_git_revision=get('git');p.p_manifest_sha256=get('manifest');
  if(!sha(p.p_git_revision,40)||!sha(p.p_manifest_sha256,64)||!['yes','no'].includes(get('impact')))throw Error('release_control_invalid');
  p.p_fiscal_impact=get('impact')==='yes';
 }else{
  if(!existing||!transitions[existing.action].includes(action))throw Error('release_control_invalid');
  if(action==='approve'){p.p_at_reference=get('at')||null;if(existing.fiscal_impact&&!textField(p.p_at_reference,3,500))throw Error('release_control_invalid');}
  if(action==='record_deploy'){p.p_manifest_sha256=get('manifest');if(p.p_manifest_sha256!==existing.manifest_sha256)throw Error('release_control_manifest_mismatch');}
 }
 return p;
}
const evidence='<label>Referência da evidência (arquivo externo, relatório, ambiente de publicação)<input name="evidence" required minlength="3" maxlength="1000"></label><label>Justificação e resultado<textarea name="reason" required minlength="10" maxlength="1000"></textarea></label>';
const manifest='<label>SHA-256 do manifesto da distribuição<input name="manifest" minlength="64" maxlength="64" pattern="[0-9a-f]{64}"></label>';
export function renderReleaseControl(r){
 if(!r)return '<section class="pronto-admin-panel">Dados indisponíveis. Actualize.</section>';
 const b=softwareVersionEvidence();
 return '<section class="pronto-admin-panel"><h2>Versões e actualizações</h2><p>Cliente em execução: '+esc(b.version)+' · '+esc(b.build_id||'compilação não identificada')+' · Git: '+esc(b.revision||'não confirmado')+'</p><p>O registo é administrativo: não publica nem bloqueia automaticamente o Lovable, não comprova homologação e não concede autorização fiscal. A versão do servidor e a distribuição publicada devem ser confirmadas externamente.</p><h3>Registar nova versão</h3><form data-release-action="new"><label>Versão única<input name="version" required maxlength="80"></label><label>Revisão Git completa<input name="git" required minlength="40" maxlength="40" pattern="[0-9a-f]{40}"></label>'+manifest+'<label>Impacto fiscal<select name="impact"><option value="yes">Sim / ainda não excluído</option><option value="no">Não — justificar avaliação</option></select></label>'+evidence+'<button>Registar versão</button></form></section><section class="pronto-admin-panel"><h3>Histórico de versões</h3><p>'+r.total+' versões registadas</p>'+
 r.items.map(v=>'<details><summary><strong>'+esc(v.version)+'</strong> · '+esc(labels[v.action])+'</summary><p>Git: '+esc(v.git_revision)+' · Manifesto: '+esc(v.manifest_sha256)+'</p><p>Impacto fiscal: '+(v.fiscal_impact?'Sim / não excluído':'Não, segundo avaliação registada')+'</p>'+
 (transitions[v.action].length?'<form data-release-action="'+esc(v.version)+'"><label>Decisão<select name="action">'+transitions[v.action].map(a=>'<option value="'+a+'">'+esc(actions[a])+'</option>').join('')+'</select></label><label>Referência da AT (aprovação, se aplicável)<input name="at" maxlength="500"></label>'+manifest+evidence+'<button>Registar decisão</button></form>':'')+
 '<h4>Decisões conservadas</h4>'+v.history.map(h=>'<p>'+esc(labels[h.action])+' · '+esc(h.recorded_at)+' · Autor: '+esc(h.actor_id)+'<br> '+esc(h.evidence)+' — '+esc(h.reason)+(h.at_reference?' · AT: '+esc(h.at_reference):'')+'</p>').join('')+'</details>').join('')+
 '<button type="button" data-release-page="'+Math.max(0,r.page-1)+'" '+(r.page===0?'disabled':'')+'>Anterior</button> Página '+(r.page+1)+' <button type="button" data-release-page="'+(r.page+1)+'" '+((r.page+1)*20>=r.total?'disabled':'')+'>Seguinte</button></section>';
}
