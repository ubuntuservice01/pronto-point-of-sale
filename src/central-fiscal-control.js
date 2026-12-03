// Administrative series supervision. No operation here issues a fiscal document.
import {fiscalDocumentBody} from './supabase-fiscal-ui.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const types={FT:'Factura',FR:'Factura-recibo',RC:'Recibo',NC:'Nota de crédito',ND:'Nota de débito'};
const states={draft:'Em preparação',active:'Activa tecnicamente',closed:'Encerrada'};
const actions={series_activate:'Activação técnica',series_close:'Encerramento',model_review_requested:'Revisão solicitada',model_review_recorded:'Análise registada',model_corrections_required:'Correcções necessárias'};
const modelActions=['model_review_requested','model_review_recorded','model_corrections_required'];
const own=(o,k)=>Object.hasOwn(o,k);
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const fmt=s=>s?new Date(s).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'}):'—';
const healthKeys=['missing_numbers','duplicate_numbers','outside_range','metadata_mismatch'];
export function normalizeFiscalControl(r){
 const keys=['series','draft','active','closed','inconsistent','documents','orphan_documents','enabled_businesses'];
 if(!r||!r.totals||!keys.every(k=>uint(r.totals[k]))||r.totals.series!==r.totals.draft+r.totals.active+r.totals.closed||!uint(r.filtered)||r.filtered>r.totals.series||!uint(r.page)||r.page_size!==50||!uint(r.year)||r.year<2000||r.year>9999||!Number.isFinite(Date.parse(r.checked_at))||!Array.isArray(r.series)||r.series.length>50||!Array.isArray(r.models)||r.models.length!==5||!Array.isArray(r.history)||r.history.length>100)throw Error('fiscal_control_response_invalid');
 for(const s of r.series){
  if(!s||!uuid(s.id)||!uuid(s.business_id)||typeof s.business_name!=='string'||!own(types,s.document_type)||!own(states,s.status)||typeof s.series_code!=='string'||!uint(s.last_number)||!uint(s.docs)||!uint(s.fiscal_year)||typeof s.scope_active!=='boolean'||!s.health||!healthKeys.every(k=>uint(s.health[k]))||s.health.consistent!==healthKeys.every(k=>s.health[k]===0))throw Error('fiscal_control_response_invalid');
 }
 if(new Set(r.series.map(s=>s.id)).size!==r.series.length||new Set(r.models.map(m=>m.document_type)).size!==5||!r.models.every(m=>own(types,m.document_type)&&uint(m.revision)&&(m.revision===0?m.action===null:modelActions.includes(m.action)))||!r.history.every(h=>uint(h.revision)&&h.revision>0&&own(actions,h.action)&&own(types,h.document_type)&&uuid(h.actor_id)&&typeof h.evidence_reference==='string'&&typeof h.reason==='string'&&Number.isFinite(Date.parse(h.recorded_at))))throw Error('fiscal_control_response_invalid');
 return r;
}
export function seriesCanActivate(s,year){
 return s.status==='draft'&&s.last_number===0&&s.docs===0&&s.fiscal_year===year&&s.scope_active===true&&s.health.consistent===true;
}
export function fiscalControlInput(fd,record,kind,year){
 const action=String(fd.get('action')||''),evidence=String(fd.get('evidence')||'').trim(),reason=String(fd.get('reason')||'').trim();
 if(evidence.length<3||evidence.length>500||reason.length<10||reason.length>1000)throw Error('fiscal_control_invalid');
 if(kind==='series'){
  if(!uuid(record.id)||!['draft','active'].includes(record.status)||!uint(record.last_number)||!['activate','close'].includes(action)||(action==='activate'&&!seriesCanActivate(record,year)))throw Error('fiscal_control_invalid');
  return {p_series:record.id,p_expected_status:record.status,p_expected_number:record.last_number,p_action:action,p_evidence:evidence,p_reason:reason};
 }
 const version=String(fd.get('version')||'').trim();
 if(kind!=='model'||!own(types,record.document_type)||!uint(record.revision)||!modelActions.includes(action)||version.length<3||version.length>150)throw Error('fiscal_control_invalid');
 return {p_type:record.document_type,p_expected:record.revision,p_action:action,p_version:version,p_evidence:evidence,p_reason:reason};
}
export function fiscalControlSample(type,year){
 if(!own(types,type)||!uint(year))throw Error('fiscal_control_invalid');
 const receipt=type==='RC',note=['NC','ND'].includes(type),gross=receipt?40000:note?23200:116000,net=receipt?gross:note?20000:100000;
 return {preview:true,document_type:type,document_date:year+'-01-01',currency:'MZN',document_number:null,
 seller_snapshot:{name:'Empresa de Demonstração (fictícia)',address:'Endereço ilustrativo',branch:'Filial fictícia'},
 customer_snapshot:{name:'Adquirente fictício',address:'Endereço ilustrativo'},
 original_document_number:(receipt||note)?'REFERÊNCIA FICTÍCIA — NÃO EMITIDA':null,correction_reason:note?'Rectificação ilustrativa, sem valor fiscal':null,
 lines_snapshot:[{description:receipt?'Liquidação parcial (simulação)':note?'Rectificação de mercadoria (simulação)':'Mercadoria de demonstração',qty:1,unit_net_price_cents:net,discount_cents:0,net_cents:net,vat_cents:gross-net,rate_bps:receipt?0:1600,total_cents:gross}],
 net_cents:net,vat_cents:gross-net,total_cents:gross,
 payment_snapshot:{method:type==='FT'?'credit':'cash',amount_cents:type==='FT'||note?0:gross}};
}
const evidenceFields='<label>Referência da evidência ou pedido<input name="evidence" required minlength="3" maxlength="500"></label><label>Justificação<textarea name="reason" required minlength="10" maxlength="1000" rows="3"></textarea></label>';
const option=(v,l,selected)=>'<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(l)+'</option>';
const modelForm=m=>'<form data-fiscal-control-model="'+esc(m.document_type)+'"><label>Etapa<select name="action">'+modelActions.map(k=>option(k,actions[k],m.action)).join('')+'</select></label><label>Versão / revisão analisada<input name="version" required minlength="3" maxlength="150"></label>'+evidenceFields+'<button type="submit">Registar análise</button></form>';
export function renderAdminFiscalControl(r,filter={}){
 if(!r)return '<section class="pronto-admin-panel"><h2>Documentos e séries fiscais</h2><p>Dados indisponíveis. Actualize.</p></section>';
 const t=r.totals;
 const chips=[['Séries registadas',t.series],['Em preparação',t.draft],['Activas tecnicamente',t.active],['Encerradas',t.closed],['Séries com divergências',t.inconsistent],['Documentos emitidos',t.documents],['Documentos sem série',t.orphan_documents],['Empresas autorizadas',t.enabled_businesses]];
 return '<section class="pronto-admin-panel"><h2>Documentos e séries fiscais</h2><p>Consulta: '+esc(fmt(r.checked_at))+'</p><p class="admin360-fiscal-status" data-tone="'+(t.enabled_businesses===0?'warn':'danger')+'"><strong>'+esc(t.enabled_businesses===0?'Emissão fiscal bloqueada':'Existem autorizações técnicas registadas — confirmar homologação')+'</strong></p><p>A activação técnica de uma série não concede autorização fiscal. A numeração é automática, sem reinício, edição ou preenchimento artificial de lacunas. O comerciante pode criar séries em preparação e encerrar as suas próprias séries. A activação técnica e o encerramento administrativo exigem referência e justificação.</p></section>'+
 '<div class="pronto-admin-grid admin360-fiscal-metrics">'+chips.map(([k,v])=>'<article class="pronto-admin-panel"><small>'+esc(k)+'</small><h2>'+esc(v)+'</h2></article>').join('')+'</div>'+
 '<section class="pronto-admin-panel"><h3>Supervisão das séries</h3><form data-fiscal-control-filter><label>Tipo<select name="type">'+option('','Todos',filter.type||'')+Object.entries(types).map(([k,v])=>option(k,k+' — '+v,filter.type)).join('')+'</select></label><label>Estado<select name="status">'+option('','Todos',filter.status||'')+Object.entries(states).map(([k,v])=>option(k,v,filter.status)).join('')+'</select></label><button type="submit">Filtrar</button></form>'+
 (r.series.length?r.series.map(s=>{
 const h=s.health,canActivate=seriesCanActivate(s,r.year);
 const form=s.status==='closed'?'':('<form data-fiscal-control-series="'+esc(s.id)+'"><label>Acção<select name="action">'+(canActivate?option('activate','Activar tecnicamente — não autoriza emissão',''):'')+option('close','Encerrar definitivamente','')+'</select></label>'+evidenceFields+'<button type="submit">Confirmar decisão</button></form>');
 return '<details class="pronto-admin-panel"><summary><strong>'+esc(s.business_name)+' — '+esc(s.document_type+' '+s.series_code)+'</strong> · '+esc(states[s.status])+' · '+(h.consistent?'Sem divergências detectadas':'Requer investigação')+'</summary><p>Filial: '+esc(s.branch_name||'Geral')+' · Exercício: '+esc(s.fiscal_year)+' · Último número: '+esc(s.last_number)+' · Documentos: '+esc(s.docs)+'</p><p>Lacunas: '+esc(h.missing_numbers)+' · Duplicações: '+esc(h.duplicate_numbers)+' · Fora do intervalo: '+esc(h.outside_range)+' · Metadados/referências divergentes: '+esc(h.metadata_mismatch)+'</p><p>Sem divergência detectada não equivale a certificação. Uma lacuna deve ser investigada, nunca preenchida artificialmente.</p>'+form+'</details>';
 }).join(''):'<p>Nenhuma série corresponde à consulta. Não foram criadas séries fictícias.</p>')+
 '<div><button type="button" data-fiscal-control-page="'+Math.max(0,r.page-1)+'" '+(r.page===0?'disabled':'')+'>Anterior</button> Página '+(r.page+1)+' · '+r.filtered+' séries <button type="button" data-fiscal-control-page="'+(r.page+1)+'" '+((r.page+1)*50>=r.filtered?'disabled':'')+'>Seguinte</button></div></section>'+
 '<section class="pronto-admin-panel"><h3>Modelos fiscais sob controlo central</h3><p>Pré-visualizações do próprio renderizador fiscal com dados inteiramente fictícios, sem numeração, sem registos na base e sem valor fiscal. O registo de uma análise não altera o modelo nem certifica o software. Alterações de formato exigem revisão do código, testes e aprovação aplicável.</p>'+
 r.models.map(m=>'<details class="pronto-admin-panel"><summary><strong>'+esc(m.document_type+' — '+types[m.document_type])+'</strong> · '+esc(m.action?actions[m.action]:'Sem análise registada')+'</summary><p>Última revisão: '+esc(m.revision)+' · Versão: '+esc(m.version_reference||'—')+' · Referência: '+esc(m.evidence_reference||'—')+'</p><p>'+esc(m.reason||'')+'</p><div style="overflow:auto;border:1px solid #ddd;padding:12px">'+fiscalDocumentBody(fiscalControlSample(m.document_type,r.year))+'</div>'+modelForm(m)+'</details>').join('')+'</section>'+
 '<section class="pronto-admin-panel"><h3>Últimas 100 decisões administrativas</h3>'+(r.history.length?r.history.map(h=>'<article><strong>'+esc(actions[h.action]+' — '+h.document_type+(h.business_name?' / '+h.business_name+' '+(h.series_code||''):''))+'</strong><p>Revisão '+esc(h.revision)+' · '+esc(fmt(h.recorded_at))+' · Autor '+esc(h.actor_id)+'</p><p>Referência: '+esc(h.evidence_reference)+(h.version_reference?' · Versão: '+esc(h.version_reference):'')+'</p><p>'+esc(h.reason)+'</p></article>').join(''):'<p>Nenhuma decisão administrativa registada.</p>')+'</section>';
}
