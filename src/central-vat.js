// Central VAT catalogue. Tax classification remains the taxpayer's responsibility.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const VAT_LABELS={standard:'Taxa geral',reduced:'Taxa reduzida',exempt:'Isenção',out_of_scope:'Fora do âmbito'};
const keys=Object.keys(VAT_LABELS);
const isDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const validRow=r=>r&&keys.includes(r.treatment)&&Number.isSafeInteger(r.revision)&&r.revision>0&&Number.isInteger(r.rate_bps)&&r.rate_bps>=0&&r.rate_bps<=3000&&((['exempt','out_of_scope'].includes(r.treatment))===(r.rate_bps===0))&&isDate(r.effective_from)&&typeof r.legal_reference==='string'&&typeof r.scope_note==='string';
export function normalizeVATCatalog(r){
 if(!r||!isDate(r.as_of)||!Number.isSafeInteger(r.revision)||r.revision<4||!Array.isArray(r.active)||r.active.length!==4||!r.active.every(x=>validRow(x)&&x.effective_from<=r.as_of)||new Set(r.active.map(x=>x.treatment)).size!==4||!Array.isArray(r.history)||r.history.length>100||!r.history.every(validRow))throw Error('vat_catalog_response_invalid');
 return r;
}
export function vatCatalogRate(catalog,treatment,effective=null){
 if(!catalog||!keys.includes(treatment))throw Error('Catálogo fiscal indisponível ou tratamento inválido.');
 const date=effective&&effective>catalog.as_of?effective:catalog.as_of;
 if(!isDate(date))throw Error('Data fiscal inválida.');
 const row=[...catalog.active,...catalog.history].filter(r=>r.treatment===treatment&&r.effective_from<=date).sort((a,b)=>b.effective_from.localeCompare(a.effective_from)||b.revision-a.revision)[0];
 if(!row)throw Error('Não existe regra central para a data seleccionada.');
 return row.rate_bps;
}
export function vatCatalogSummary(catalog){
 if(!catalog)return '<p role="alert">Catálogo central indisponível. Não guarde alterações fiscais até actualizar.</p>';
 return '<p class="shop-help">Taxas definidas centralmente pela Ubuntu Service. Vigentes em '+esc(catalog.as_of)+': '+catalog.active.map(r=>esc(VAT_LABELS[r.treatment]+' '+(r.rate_bps/100).toFixed(2)+'%')).join(' · ')+'. A escolha depende do enquadramento legal de cada operação.</p>';
}
export function scheduleVATInput(catalog,fd){
 const treatment=String(fd.get('treatment')||''),raw=String(fd.get('rate')||'').trim().replace(',','.'),effective=String(fd.get('effective')||''),reference=String(fd.get('reference')||'').trim(),scope=String(fd.get('scope')||'').trim();
 if(!/^\d{1,2}(?:\.\d{1,2})?$/.test(raw)||!keys.includes(treatment)||!isDate(effective)||effective<=catalog.as_of||reference.length<3||reference.length>500||scope.length<10||scope.length>1000)throw Error('vat_catalog_invalid');
 const rate=Math.round(Number(raw)*100);
 if(rate>3000||((['exempt','out_of_scope'].includes(treatment))!==(rate===0)))throw Error('vat_catalog_invalid');
 return {p_expected:catalog.revision,p_treatment:treatment,p_rate:rate,p_effective:effective,p_reference:reference,p_scope:scope};
}
export function renderAdminVATCatalog(catalog){
 if(!catalog)return '<section class="pronto-admin-panel"><h2>IVA e regras fiscais</h2><p>Catálogo indisponível. Actualize.</p></section>';
 const row=r=>'<article class="pronto-admin-panel"><h3>'+esc(VAT_LABELS[r.treatment])+' — '+esc((r.rate_bps/100).toFixed(2))+'%</h3><p>Vigência: '+esc(r.effective_from)+' · Revisão '+esc(r.revision)+'</p><p>'+esc(r.legal_reference)+'</p><p>'+esc(r.scope_note)+'</p></article>';
 return '<section class="pronto-admin-panel"><h2>Gestão central do IVA</h2><p>Data de referência: '+esc(catalog.as_of)+' · Revisão '+esc(catalog.revision)+'</p><p>As taxas só podem ser alteradas centralmente. A aplicação de uma taxa reduzida ou isenção exige fundamento legal específico; o catálogo não certifica a classificação de cada produto. A emissão fiscal continua bloqueada.</p></section><div class="pronto-admin-grid">'+catalog.active.map(row).join('')+'</div>'+
 '<section class="pronto-admin-panel"><h3>Programar revisão futura</h3><p>Não são permitidas alterações retroactivas. A revisão é definitiva; confirme a legislação e a data antes de registar. Não reclassifica produtos nem altera vendas anteriores. Configurações antigas incompatíveis terão de ser revistas antes de calcular novas vendas.</p><form data-vat-schedule><label>Tratamento<select name="treatment">'+keys.map(k=>'<option value="'+k+'">'+esc(VAT_LABELS[k])+'</option>').join('')+'</select></label><label>Taxa (%)<input name="rate" type="number" min="0" max="30" step="0.01" required></label><label>Início de vigência<input name="effective" type="date" required></label><label>Fundamento legal<input name="reference" required minlength="3" maxlength="500"></label><label>Âmbito e condições<textarea name="scope" required minlength="10" maxlength="1000" rows="4"></textarea></label><button type="submit">Programar revisão</button></form></section><section class="pronto-admin-panel"><h3>Histórico — últimas 100 revisões</h3>'+catalog.history.map(r=>row(r)+'<p>Registado: '+esc(r.recorded_at||'—')+' · Autor: '+esc(r.actor_id||'Instalação inicial')+'</p>').join('')+'</section>';
}
