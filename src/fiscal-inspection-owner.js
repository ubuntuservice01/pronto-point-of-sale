// HF03 owner controls: never create Auth accounts or grant merchant permissions.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=s=>s?new Date(s).toLocaleString('pt-MZ',{timeZone:'Africa/Maputo'}):'—';
export function renderInspectionOwner(){
 return `<section class="shop-box" data-inspection-owner>
  <h3>Acesso dos fiscais</h3>
  <p>O acesso é individual, temporário e apenas para consulta. Peça à Ubuntu Service que confirme a identidade do fiscal e crie uma conta exclusiva. Não partilhe as suas credenciais de proprietário.</p>
  <div class="tax-actions">
   <button type="button" class="shop-submit" data-inspection-list>Consultar autorizações e actividade</button>
   <a href="/fiscalizacao/" target="_blank" rel="noopener noreferrer">Abrir portal de fiscalização</a>
  </div>
  <div data-inspection-status role="status" aria-live="polite"></div><div data-inspection-content></div>
 </section>`;
}
export function renderInspectionOwnerData(r){
 const grants=r.grants.map(g=>{const active=!g.revoked_at&&Date.parse(g.expires_at)>Date.now();return '<tr><td>'+esc(g.inspector_id)+'</td><td>'+esc(g.reference)+'</td><td>'+esc(date(g.expires_at))+'</td><td>'+esc(g.revoked_at?'Revogada':active?'Activa':'Expirada')+'</td><td>'+(!g.revoked_at?'<button type="button" data-inspection-revoke="'+esc(g.inspector_id)+'">Revogar</button>':'—')+'</td></tr>';}).join('');
 const logs=r.recent_log.map(e=>'<tr><td>'+esc(date(e.created_at))+'</td><td>'+esc(e.action)+'</td><td>'+esc(e.section||'—')+'</td><td>'+esc(e.inspector_id)+'</td><td>'+esc(e.period_from||'—')+' a '+esc(e.period_to||'—')+'</td></tr>').join('');
 return '<p><strong>'+ (r.enabled?'Funcionalidade disponível':'Funcionalidade desactivada preventivamente')+'</strong></p>'+
 (r.enabled?'<form data-inspection-grant class="shop-form" autocomplete="off"><label>ID (UUID) da conta de fiscal<input name="inspector" required maxlength="36"></label><label>Referência da autorização / processo<input name="reference" required minlength="5" maxlength="200"></label><label>Duração em horas (1–24)<input name="hours" type="number" required min="1" max="24" value="2"></label><label><input name="confirmed" type="checkbox" required> Confirmo a identidade, a legitimidade do acesso e a empresa abrangida.</label><button type="submit">Autorizar fiscalização</button></form>':'')+
 '<h4>Autorizações da empresa</h4><div style="overflow:auto"><table class="shop-table"><thead><tr><th>Fiscal (ID)</th><th>Referência</th><th>Validade (Maputo)</th><th>Estado</th><th>Acção</th></tr></thead><tbody>'+grants+'</tbody></table></div>'+
 (!grants?'<p>Nenhuma autorização registada.</p>':'')+'<h4>Actividade recente (até 100 registos)</h4><div style="overflow:auto"><table class="shop-table"><thead><tr><th>Data (Maputo)</th><th>Acção</th><th>Secção</th><th>Fiscal (ID)</th><th>Período</th></tr></thead><tbody>'+logs+'</tbody></table></div>'+(!logs?'<p>Sem actividade registada.</p>':'');
}
export function mountInspectionOwner(root,{client,business,isCurrent}){
 if(!root)return;
 const current=()=>root.isConnected&&isCurrent()&&!client.isScreenLocked?.();
 const status=root.querySelector('[data-inspection-status]'),content=root.querySelector('[data-inspection-content]');let busy=false;
 async function action(type,id=null,reference=null,hours=null){
  if(busy||!current())return;busy=true;content.replaceChildren();status.textContent='A consultar o servidor…';
  try{const r=await client.inspectionAdmin(business,type,id,reference,hours);
   if(current()){content.innerHTML=renderInspectionOwnerData(r);status.textContent=type==='grant'?'Autorização registada.':type==='revoke'?'Autorização revogada.':'Consulta actualizada.';}
  }catch{if(current())status.textContent='Não foi possível executar a operação. Confirme a autorização, identidade, ligação e disponibilidade da função.';}
  finally{busy=false;}
 }
 root.addEventListener('click',e=>{if(!current())return;const list=e.target.closest('[data-inspection-list]'),revoke=e.target.closest('[data-inspection-revoke]');if(list){e.stopPropagation();void action('list');}else if(revoke){e.stopPropagation();if(confirm('Revogar imediatamente esta autorização?'))void action('revoke',revoke.dataset.inspectionRevoke);}});
 root.addEventListener('submit',e=>{if(!e.target.matches('[data-inspection-grant]'))return;e.preventDefault();e.stopPropagation();if(!current()||!e.target.reportValidity())return;
  const f=new FormData(e.target);if(f.get('confirmed')!=='on')return;
  if(confirm('Autorizar esta conta a consultar os dados fiscais desta empresa?'))void action('grant',String(f.get('inspector')).trim(),String(f.get('reference')).trim(),Number(f.get('hours')));
 });
}
