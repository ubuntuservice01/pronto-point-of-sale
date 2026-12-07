import {esc} from './supabase-shop-core.js';
const labels={active:'Activa',inactive:'Inactiva',suspended:'Suspensa',expired:'Expirada',demo:'Demonstração'};
const date=value=>value?new Date(value).toLocaleString('pt-PT',{timeZone:'Africa/Maputo'}):'—';
export function premiumAdminInput(fd){
 const action=fd.get('action'),days=Number(fd.get('days')),reason=String(fd.get('reason')||'').trim(),revision=Number(fd.get('revision'));
 if(!['activate','demo','suspend','deactivate'].includes(action)||!Number.isInteger(revision)||revision<0||reason.length<3||reason.length>500||(['activate','demo'].includes(action)&&(!Number.isInteger(days)||days<1||days>3650)))throw Error('premium_invalid');
 return {p_business:fd.get('business_id'),p_branch:fd.get('branch_id'),p_action:action,p_days:['activate','demo'].includes(action)?days:null,p_reason:reason,p_revision:revision};
}
export function renderRestaurantPremiumAdmin(data){
 const heading='<div class="pronto-admin-page-title"><h2>Pronto Restaurante Premium</h2><p>Licença independente por filial. Não altera o POS convencional. Demonstrações não autorizam pedidos reais.</p></div>';
 if(!data)return heading+'<p>Dados indisponíveis. Actualize antes de efectuar alterações.</p>';
 const hidden=(name,value)=>'<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';
 const rows=data.branches.map(b=>'<section class="pronto-admin-panel"><h3>'+esc(b.business_name)+' · '+esc(b.branch_name)+'</h3><p>'+esc(labels[b.status]||b.status)+' · Validade: '+esc(date(b.ends_at))+'</p><form class="shop-form" data-restaurant-premium>'+hidden('business_id',b.business_id)+hidden('branch_id',b.branch_id)+hidden('revision',b.revision)+'<label>Operação<select name="action">'+(b.eligible?'<option value="activate">Activar / renovar (nova validade)</option><option value="demo">Demonstração</option>':'')+(b.revision?'<option value="suspend">Suspender</option><option value="deactivate">Desactivar</option>':'')+'</select></label><label>Validade em dias (activação/demonstração)<input type="number" name="days" min="1" max="3650" value="30"></label><label>Motivo<textarea name="reason" required minlength="3" maxlength="500"></textarea></label><button type="submit">Guardar decisão</button></form></section>').join('');
 const history=data.history.map(h=>'<tr><td>'+esc(date(h.changed_at))+'</td><td>'+esc(data.branches.find(b=>b.branch_id===h.branch_id)?.branch_name||h.branch_id)+'</td><td>'+esc(h.new_state?.modality)+' / '+esc(labels[h.new_state?.status]||h.new_state?.status)+'</td><td>'+esc(h.actor_id)+'</td><td>'+esc(h.reason)+'</td></tr>').join('');
 return heading+(rows||'<p>Não existem restaurantes elegíveis.</p>')+'<section class="pronto-admin-panel"><h3>Histórico (últimas 100 decisões)</h3><div style="overflow-x:auto"><table><thead><tr><th>Data</th><th>Filial</th><th>Estado</th><th>Autor</th><th>Motivo</th></tr></thead><tbody>'+history+'</tbody></table></div></section>';
}
