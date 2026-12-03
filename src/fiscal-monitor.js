const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const labels={audit_chain_invalid:'Integridade da auditoria divergente',preapproval_release:'Autorização durante bloqueio pré-homologação',inactive_release:'Autorização em empresa inactiva',orphan_document:'Documento sem série',duplicate_numbers:'Numeração duplicada',missing_numbers:'Lacuna de numeração',outside_range:'Número fora do intervalo',metadata_mismatch:'Metadados ou referências divergentes'};
const fmt=s=>new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'});
const validRun=x=>x&&uint(x.id)&&x.id>0&&iso(x.checked_at)&&uint(x.businesses_checked)&&uint(x.series_checked);
export function normalizeFiscalMonitor(r){
 if(!r||!uint(r.page)||!uint(r.total)||!uint(r.critical)||!uint(r.high)||r.critical+r.high!==r.total||typeof r.stale!=='boolean'||!Array.isArray(r.items)||r.items.length>50||r.items.length>r.total||!Array.isArray(r.history)||r.history.length>20||!r.history.every(x=>validRun(x)&&uint(x.total)))throw Error('monitor_response_invalid');
 if(r.selected===null){if(r.latest_at!==null||!r.stale||r.total!==0||r.history.length!==0)throw Error('monitor_response_invalid');}else if(!validRun(r.selected)||!iso(r.latest_at))throw Error('monitor_response_invalid');
 if(!r.items.every(x=>x&&Object.hasOwn(labels,x.code)&&['critical','high'].includes(x.severity)&&uint(x.occurrences)&&x.occurrences>0&&(x.business_name===null||typeof x.business_name==='string')&&(x.series_label===null||typeof x.series_label==='string')))throw Error('monitor_response_invalid');
 return r;
}
export function renderFiscalMonitor(r){
 if(!r)return '<section class="pronto-admin-panel">Monitorização indisponível. Actualize.</section>';
 return '<section class="pronto-admin-panel"><h2>Auditoria fiscal e alertas</h2><p>Última verificação: '+esc(r.latest_at?fmt(r.latest_at):'Nenhuma')+'</p><p role="status"><strong>'+esc(r.stale?'ATENÇÃO: monitorização sem resultado recente. Verificar tarefa agendada.':'Última verificação dentro do intervalo previsto.')+'</strong></p><p>Alertas indicam necessidade de investigação; não provam fraude nem certificação. Nenhuma alteração fiscal é executada pela monitorização.</p></section>'+
 '<section class="pronto-admin-panel"><h3>Resultados</h3>'+(r.selected?'<p>Verificação #'+r.selected.id+' · '+esc(fmt(r.selected.checked_at))+' · '+r.selected.businesses_checked+' empresas · '+r.selected.series_checked+' séries</p><p>Críticos: '+r.critical+' · Altos: '+r.high+'</p>':'<p>Sem verificação concluída. Não é possível avaliar irregularidades.</p>')+
 (r.selected&&r.total===0?'<p>Nenhuma divergência nas verificações executadas; não equivale a ausência de todos os riscos.</p>':'')+
 r.items.map(x=>'<article><strong>'+esc(x.severity==='critical'?'CRÍTICO':'ALTO')+' — '+esc(labels[x.code])+'</strong><p>'+esc(x.business_name||'Empresa não identificada')+(x.series_label?' · '+esc(x.series_label):'')+' · '+esc(x.occurrences)+' ocorrência(s)</p></article>').join('')+
 '<button type="button" data-monitor-page="'+Math.max(0,r.page-1)+'" '+(r.page===0?'disabled':'')+'>Anterior</button> Página '+(r.page+1)+' <button type="button" data-monitor-page="'+(r.page+1)+'" '+((r.page+1)*50>=r.total?'disabled':'')+'>Seguinte</button></section>'+
 '<section class="pronto-admin-panel"><h3>Últimas 20 verificações</h3><button type="button" data-monitor-run="latest">Ver resultado mais recente</button>'+r.history.map(h=>'<p><button type="button" data-monitor-run="'+h.id+'">#'+h.id+' · '+esc(fmt(h.checked_at))+' · '+h.total+' alertas</button></p>').join('')+'</section>';
}
