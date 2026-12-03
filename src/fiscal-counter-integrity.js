import {esc} from './supabase-shop-core.js';
const uint=x=>Number.isSafeInteger(x)&&x>=0;
export function normalizeFiscalCounterCheck(r,business){
 if(!r||r.business_id!==business||r.format!=='pronto-fiscal-counter-check-v1'||r.official_fiscal!==false||!uint(r.current_year)||!Array.isArray(r.rows)||!['series_count','invalid_count','outside_exercise_count','orphan_count'].every(k=>uint(r[k]))||typeof r.valid!=='boolean'||!Number.isFinite(Date.parse(r.checked_at)))throw Error('counter_check_invalid');
 if(r.rows.length!==r.series_count||r.invalid_count!==r.rows.filter(x=>x.valid===false).length||r.outside_exercise_count!==r.rows.filter(x=>x.outside_exercise===true).length||r.valid!==(r.invalid_count===0&&r.orphan_count===0))throw Error('counter_check_invalid');
 for(const x of r.rows){
  if(!x||typeof x.id!=='string'||typeof x.series_code!=='string'||!['FT','FR','RC','NC','ND'].includes(x.document_type)||!['draft','active','closed'].includes(x.status)||!['fiscal_year','last_number','document_count','distinct_count','first_number','max_number','mismatches'].every(k=>uint(x[k]))||x.outside_exercise!==(x.status==='active'&&x.fiscal_year!==r.current_year)||x.valid!==(x.document_count===x.last_number&&x.distinct_count===x.document_count&&x.max_number===x.last_number&&x.first_number===(x.last_number===0?0:1)&&x.mismatches===0))throw Error('counter_check_invalid');
 }
 return r;
}
export function renderFiscalCounterCheck(r){
 let html='<section class="shop-box"><h4>Integridade dos contadores fiscais</h4><p class="shop-help">Verifica os documentos registados por série e exercício. Não emite documentos, não altera contadores nem autoriza emissão.</p><button type="button" data-fiscal-counter-check>Verificar contadores agora</button>';
 if(!r)return html+'</section>';
 html+='<p><strong>'+esc(r.valid?'Sem divergências de sequência detectadas':'Divergência detectada — solicitar revisão técnica')+'</strong></p><p>Exercício actual: '+esc(r.current_year)+' · Séries: '+esc(r.series_count)+' · Divergentes: '+esc(r.invalid_count)+' · Documentos sem série: '+esc(r.orphan_count)+' · Séries activas fora do exercício: '+esc(r.outside_exercise_count)+'</p>';
 if(!r.rows.length)html+='<p>Nenhuma série registada. Não existe sequência documental para verificar.</p>';
 for(const x of r.rows)html+='<p><strong>'+esc(x.document_type+' '+x.series_code)+' · '+esc(x.fiscal_year)+'</strong> — Contador '+esc(x.last_number)+' / '+esc(x.document_count)+' documentos · '+esc(x.valid?'Sequência consistente':'Divergência')+(x.outside_exercise?' · Fora do exercício (não emitir)':'')+'</p>';
 return html+'<p class="shop-help">Resultado técnico de consulta, não certificação da AT.</p></section>';
}
