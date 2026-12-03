// Central statutory PGC reference: inspection and review history, never tenant postings.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const stages={review_requested:'Revisão solicitada',technical_review_recorded:'Análise técnica registada',corrections_required:'Correcções necessárias'};
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const accountCode=s=>typeof s==='string'&&/^[1-8](?:\.[0-9]{1,5}){0,6}$/.test(s);
const compare=(a,b)=>a.code.localeCompare(b.code,'pt',{numeric:true});
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function normalizePGCCatalog(r){
 if(!r||r.template_version!=='MZ-PE-2009-base-v1'||r.regime!=='PGC-PE'||typeof r.legal_reference!=='string'||typeof r.frozen!=='boolean'||!/^[0-9a-f]{64}$/.test(r.sha256)||!uint(r.revision)||!Number.isFinite(Date.parse(r.checked_at))||!r.counts||!['total','official','technical','postable','plans','custom_accounts'].every(k=>uint(r.counts[k]))||!Array.isArray(r.accounts)||r.accounts.length!==r.counts.total||r.accounts.length!==437||!Array.isArray(r.history)||r.history.length>100)throw Error('pgc_catalog_response_invalid');
 const byCode=new Map();
 for(const a of r.accounts){
  if(!a||!accountCode(a.code)||byCode.has(a.code)||typeof a.name!=='string'||typeof a.postable!=='boolean'||!['official','technical'].includes(a.source_kind)||a.parent_code!==(a.code.includes('.')?a.code.slice(0,a.code.lastIndexOf('.')):null))throw Error('pgc_catalog_response_invalid');
  byCode.set(a.code,a);
 }
 if(r.accounts.some(a=>a.parent_code&&!byCode.has(a.parent_code))||r.counts.official!==r.accounts.filter(a=>a.source_kind==='official').length||r.counts.technical!==r.accounts.filter(a=>a.source_kind==='technical').length||r.counts.postable!==r.accounts.filter(a=>a.postable).length||!r.history.every(h=>uint(h.revision)&&h.revision>0&&Object.hasOwn(stages,h.stage)&&typeof h.legal_reference==='string'&&typeof h.proposed_version==='string'&&typeof h.reason==='string'&&typeof h.actor_id==='string'&&Number.isFinite(Date.parse(h.recorded_at))))throw Error('pgc_catalog_response_invalid');
 return r;
}
export function filterPGC(accounts,query='',classCode='all',kind='all'){
 const words=fold(query).trim().split(/\s+/).filter(Boolean);
 return accounts.filter(a=>(classCode==='all'||a.code.split('.')[0]===classCode)&&(kind==='all'||(kind==='postable'?a.postable:a.source_kind===kind))&&words.every(w=>fold(a.code+' '+a.name).includes(w))).sort(compare);
}
export function reviewPGCInput(catalog,fd){
 const stage=String(fd.get('stage')||''),legal=String(fd.get('legal')||'').trim(),version=String(fd.get('version')||'').trim(),reason=String(fd.get('reason')||'').trim();
 if(!uint(catalog.revision)||!Object.hasOwn(stages,stage)||legal.length<3||legal.length>500||version.length<3||version.length>150||reason.length<10||reason.length>2000)throw Error('pgc_review_invalid');
 return {p_expected:catalog.revision,p_stage:stage,p_legal:legal,p_version:version,p_reason:reason};
}
export function renderPGCRows(accounts){
 return '<p>'+accounts.length+' contas encontradas.</p><div style="overflow:auto;max-height:65vh"><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr><th>Código</th><th>Designação</th><th>Origem</th><th>Movimentável</th></tr></thead><tbody>'+accounts.map(a=>'<tr><td>'+esc(a.code)+'</td><td style="padding:6px">'+esc(a.name)+'</td><td>'+esc(a.source_kind==='official'?'Oficial':'Técnica')+'</td><td>'+(a.postable?'Sim':'Não')+'</td></tr>').join('')+'</tbody></table></div>';
}
export function renderAdminPGCCatalog(r){
 if(!r)return '<section class="pronto-admin-panel"><h2>Plano Geral de Contas</h2><p>Catálogo indisponível. Actualize.</p></section>';
 const counts=r.counts,classes=r.accounts.filter(a=>!a.parent_code).sort(compare);
 return '<section class="pronto-admin-panel"><h2>Plano Geral de Contas — gestão central</h2><p>'+esc(r.regime)+' · '+esc(r.template_version)+'</p><p>'+esc(r.legal_reference)+'</p><p><strong>'+esc(r.frozen?'Catálogo protegido contra alterações':'ATENÇÃO: protecção não confirmada')+'</strong></p><p>SHA-256 do catálogo (serialização JSONB): <code style="overflow-wrap:anywhere">'+esc(r.sha256)+'</code></p><p>Este catálogo é uma referência de preparação; o PGC-NIRF não está implementado. O comerciante mantém as suas subcontas e lançamentos. Não se editam as contas oficiais, nem se reescrevem planos existentes através deste painel.</p></section>'+
 '<div class="pronto-admin-grid">'+[['Total de registos',counts.total],['Contas oficiais',counts.official],['Agrupamentos técnicos',counts.technical],['Contas movimentáveis',counts.postable],['Planos de empresa',counts.plans],['Subcontas próprias',counts.custom_accounts]].map(([k,v])=>'<article class="pronto-admin-panel"><small>'+esc(k)+'</small><h2>'+esc(v)+'</h2></article>').join('')+'</div>'+
 '<section class="pronto-admin-panel"><h3>Consultar catálogo</h3><label>Pesquisar código ou designação<input data-pgc-search type="search" placeholder="Ex.: 4.1.1 ou clientes"></label><label>Classe<select data-pgc-class><option value="all">Todas</option>'+classes.map(a=>'<option value="'+esc(a.code)+'">'+esc(a.code+' — '+a.name)+'</option>').join('')+'</select></label><label>Tipo<select data-pgc-kind><option value="all">Todos</option><option value="official">Oficial</option><option value="technical">Técnico</option><option value="postable">Movimentável</option></select></label><div data-pgc-results>'+renderPGCRows(filterPGC(r.accounts))+'</div></section>'+
 '<section class="pronto-admin-panel"><h3>Registar revisão normativa</h3><p>Registe o documento legal e a análise. Uma proposta não altera o catálogo, não activa uma nova versão nem equivale a aprovação da AT. Qualquer nova versão requer migração controlada, mapeamento de contas e testes.</p><form data-pgc-review><label>Etapa<select name="stage">'+Object.entries(stages).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select></label><label>Referência legal<input name="legal" required minlength="3" maxlength="500"></label><label>Versão proposta ou analisada<input name="version" required minlength="3" maxlength="150"></label><label>Justificação<textarea name="reason" required minlength="10" maxlength="2000" rows="4"></textarea></label><button type="submit">Registar revisão</button></form></section>'+
 '<section class="pronto-admin-panel"><h3>Histórico — últimas 100 revisões administrativas</h3>'+(r.history.length?r.history.map(h=>'<article><strong>'+esc(stages[h.stage])+' · '+esc(h.proposed_version)+'</strong><p>Revisão '+esc(h.revision)+' · '+esc(h.recorded_at)+' · Autor '+esc(h.actor_id)+'</p><p>'+esc(h.legal_reference)+'</p><p>'+esc(h.reason)+'</p></article>').join(''):'<p>Nenhuma revisão administrativa registada.</p>')+'</section>';
}
