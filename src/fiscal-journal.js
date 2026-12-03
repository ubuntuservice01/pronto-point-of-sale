import {esc,MONEY} from './supabase-shop-core.js';
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const categories={fiscal_document:'Documento fiscal',fiscal_control:'Controlo fiscal/contabilístico',cash:'Caixa',sale_payment:'Venda, devolução e pagamento',business_operation:'Operação comercial',supporting:'Evento de suporte'};
export function normalizeFiscalJournal(r,business,before=null){
 if(!r||r.format!=='pronto-electronic-journal-v1'||r.official_fiscal!==false||r.business_id!==business||r.before!==before||!iso(r.checked_at)||!Array.isArray(r.rows)||r.rows.length>50)throw Error('journal_response_invalid');
 const c=r.integrity,d=r.documents;
 if(!c||c.business_id!==business||c.algorithm!=='SHA-256'||c.version!==1||typeof c.valid!=='boolean'||typeof c.head_matches!=='boolean'||!hash(c.last_hash)||!['event_count','sealed_count','legacy_count','unsealed_count','invalid_count','last_sequence'].every(k=>uint(c[k]))||c.valid!==(c.head_matches&&c.invalid_count===0&&c.unsealed_count===0&&c.event_count===c.sealed_count)||!d||!['count','missing','duplicate','mismatch','orphan_events'].every(k=>uint(d[k]))||['missing','duplicate','mismatch'].some(k=>d[k]>d.count))throw Error('journal_response_invalid');
 let previous=before??c.last_sequence+1;
 for(const row of r.rows){
  if(!uint(row.sequence_no)||row.sequence_no<1||row.sequence_no>=previous||row.sequence_no>c.last_sequence||!hash(row.previous_hash)||!hash(row.event_hash)||typeof row.legacy!=='boolean'||!iso(row.sealed_at)||!iso(row.created_at)||typeof row.event_id!=='string'||typeof row.event!=='string'||!Object.hasOwn(categories,row.category))throw Error('journal_response_invalid');
  previous=row.sequence_no;
 }
 if(r.next_before!==null&&(r.rows.length!==50||r.next_before!==previous||!uint(r.next_before)||r.next_before<1))throw Error('journal_response_invalid');
 return r;
}
const fmt=s=>new Date(s).toLocaleString('pt-MZ',{timeZone:'Africa/Maputo'});
export function renderFiscalJournal(r){
 let html='<section class="shop-box"><h3>Diário electrónico fiscal — preparação</h3><p class="shop-help">Consulta por ordem de selagem no servidor, sem criar operações ou números fiscais. Inclui eventos de suporte. Não é ficheiro oficial da AT.</p><button type="button" data-journal-load>Consultar diário / actualizar</button>';
 if(!r)return html+'</section>';
 const c=r.integrity,d=r.documents,clean=c.valid&&d.missing===0&&d.duplicate===0&&d.mismatch===0&&d.orphan_events===0;
 html+='<p><strong>'+esc(clean?'Sem divergências nas verificações executadas':'ATENÇÃO — divergências detectadas; investigar antes de confiar no diário')+'</strong></p><p>Verificado: '+esc(fmt(r.checked_at))+' · Eventos '+c.event_count+' · Selados '+c.sealed_count+' · Sem selo '+c.unsealed_count+' · Selos inválidos '+c.invalid_count+'</p><p>Documentos emitidos: '+d.count+' · Sem evento '+d.missing+' · Duplicados '+d.duplicate+' · Divergentes '+d.mismatch+' · Eventos órfãos '+d.orphan_events+'</p><p>SHA-256 final: <code style="overflow-wrap:anywhere">'+esc(c.last_hash)+'</code></p>';
 html+=r.rows.map(x=>'<article class="audit-record"><strong>#'+esc(x.sequence_no)+' · '+esc(categories[x.category])+'</strong><small>'+esc(x.event)+' · '+esc(fmt(x.created_at))+'</small><small>Selado: '+esc(fmt(x.sealed_at))+(x.legacy?' · Selagem histórica':'')+' · Operador: '+esc(x.actor_id||'Sistema / sem actor registado')+'</small><small>Evento: '+esc(x.event_id)+'</small>'+
 (x.document_id?'<p>Documento: '+esc(x.document_number)+' · '+esc(x.document_type)+' · Filial: '+esc(x.branch_id||'—')+' · Total: '+esc(MONEY(x.total_cents))+'</p>':'')+
 '<small style="overflow-wrap:anywhere">SHA-256: '+esc(x.event_hash)+'</small></article>').join('');
 if(!r.rows.length)html+='<p>Sem eventos selados nesta página.</p>';
 return html+'<button type="button" data-journal-next '+(r.next_before===null?'disabled':'')+'>Eventos anteriores</button><button type="button" data-journal-export>Guardar página e verificação (JSON)</button><p class="shop-help">A página é um índice parcial: não inclui payload original nem permite recalcular os hashes autonomamente. Conserve o checkpoint externamente. Não é assinatura digital nem validação independente de toda a actividade.</p></section>';
}
export const journalExport=r=>({...r,partial_page:true,raw_payload_included:false,independent_hash_verification:false});
