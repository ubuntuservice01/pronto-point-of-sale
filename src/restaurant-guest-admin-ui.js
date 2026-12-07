import {esc} from './supabase-shop-core.js';
import {restaurantQrUrl} from './restaurant-qr.js';

const allowedRoles=['owner','manager','cashier'];
const labels={pending:'Aguarda autorização',authorized:'Autorizada',rejected:'Rejeitada',blocked:'Bloqueada',revoked:'Revogada',expired:'Expirada',closed:'Atendimento encerrado',left:'Terminada pelo cliente'};
const timestamp=new Intl.DateTimeFormat('pt-MZ',{timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
function time(value){const date=new Date(value);return Number.isFinite(date.getTime())?timestamp.format(date):'—';}
function elapsed(value){const minutes=Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/60000));return Number.isFinite(minutes)?minutes<1?'menos de 1 min':minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+minutes%60+' min':'—';}
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
const button=(action,text,{tableId='',disabled=false,extra=''}={})=>'<button type="button" class="pronto-button" data-variant="secondary" data-guest-action="'+action+'"'+(tableId?' data-table-id="'+esc(tableId)+'"':'')+(disabled?' disabled':'')+extra+'>'+text+'</button>';
function queueRows(queue){return Array.isArray(queue?.sessions)?queue.sessions:[];}

export function renderRestaurantGuestBadge(queue){
 const pending=queueRows(queue).filter(row=>row.status==='pending').length;
 return pending?'<span class="restaurant-guest-count" data-guest-pending-count aria-label="'+pending+' pedidos de acesso pendentes">'+pending+'</span>':'';
}

function renderGuestSession(row,{busy,premiumActive}){
 const pending=row.status==='pending',authorized=row.status==='authorized';
 const allowed=pending||authorized;
 const controls=!allowed?'':'<form class="shop-form restaurant-guest-decision" data-guest-form="decide">'+
  hidden('session_id',row.id)+hidden('revision',row.revision)+
  (pending&&premiumActive?'<label class="restaurant-guest-presence"><input type="checkbox" name="confirmed" required'+(busy?' disabled':'')+'><span>Verifiquei a presença nesta mesa e comparei a referência <strong>'+esc(row.reference)+'</strong> no telemóvel.</span></label>':'')+
  '<label>Motivo para rejeitar, bloquear ou revogar<input name="reason" maxlength="180" placeholder="Descreva o motivo"'+(busy?' disabled':'')+'></label>'+
  '<div class="restaurant-guest-actions">'+
  (pending&&premiumActive?'<button type="submit" class="pronto-button" data-variant="primary" name="decision" value="approve"'+(busy?' disabled':'')+'>Confirmar presença e autorizar</button>':'')+
  (pending?'<button type="submit" class="pronto-button" data-variant="secondary" name="decision" value="reject" formnovalidate'+(busy?' disabled':'')+'>Rejeitar</button>':'')+
  (authorized?'<button type="submit" class="pronto-button" data-variant="secondary" name="decision" value="revoke" formnovalidate'+(busy?' disabled':'')+'>Revogar acesso</button>':'')+
  '<button type="submit" class="pronto-button" data-variant="secondary" name="decision" value="block" formnovalidate'+(busy?' disabled':'')+'>Bloquear sessão</button></div></form>';
 return '<article class="restaurant-guest-session" data-session-state="'+esc(row.status)+'" data-guest-session="'+esc(row.id)+'">'+
  '<div class="restaurant-guest-session-heading"><h4>'+esc(row.table_name||'Mesa')+'</h4><span class="restaurant-guest-status">'+esc(labels[row.status]||row.status)+'</span></div>'+
  '<p class="restaurant-guest-reference">Referência no telemóvel <strong>'+esc(row.reference||'—')+'</strong></p>'+
  '<p class="shop-help">Solicitada em '+esc(time(row.created_at))+' · Válida até '+esc(time(row.expires_at))+'</p>'+
  (pending?'<p class="shop-help">Tempo de espera: '+esc(elapsed(row.created_at))+'</p>':'')+
  (typeof row.table_occupied==='boolean'?'<p class="shop-help">Estado da mesa: '+(row.table_occupied?'ocupada':'livre')+'.</p>':'')+
  (row.device?'<p class="shop-help">Navegador: '+esc(row.device)+'</p>':'')+
  (pending?'<p class="shop-help">Este pedido ainda não ocupa a mesa. Ao autorizar, será ligado à comanda activa ou abrirá um atendimento nesta mesa.</p>':'')+
  (authorized?'<p class="shop-help">Acesso individual ligado à comanda desta mesa.</p>':'')+controls+'</article>';
}

export function renderRestaurantGuestAdmin({qr=null,queue=null,role,soundEnabled=false,businessName='',branchName='',premiumActive=false,busy=false}={}){
 if(!allowedRoles.includes(role))return '';
 const sessions=queueRows(queue),pending=sessions.filter(row=>row.status==='pending'),authorized=sessions.filter(row=>row.status==='authorized');
 const canManage=['owner','manager'].includes(role),tables=Array.isArray(qr?.tables)?qr.tables:[];
 const active=tables.filter(table=>table.active&&table.slug);
 const queuePanel='<section class="shop-box restaurant-guest-admin" aria-label="Acessos dos clientes">'+
  '<div class="restaurant-guest-heading"><div><h3>Acessos dos clientes '+renderRestaurantGuestBadge(queue)+'</h3><p class="shop-help">Confirme cada telemóvel presencialmente, comparando a referência apresentada.</p></div><div class="restaurant-guest-actions">'+
  button('refresh','Actualizar',{disabled:busy})+button('sound',soundEnabled?'Silenciar alertas':'Activar som',{extra:' aria-pressed="'+String(soundEnabled)+'"',disabled:busy})+'</div></div>'+
  '<div class="restaurant-guest-summary" aria-live="polite"><span><strong>'+pending.length+'</strong> pendente(s)</span><span><strong>'+authorized.length+'</strong> autorizada(s)</span></div>'+
  (!premiumActive?'<p class="restaurant-guest-notice">Novas autorizações indisponíveis. Pode consultar e revogar as sessões existentes.</p>':'')+
  (queue?'<div class="restaurant-guest-queue">'+(sessions.length?sessions.map(row=>renderGuestSession(row,{busy,premiumActive})).join(''):'<p class="shop-help">Não há pedidos de acesso nem sessões activas nesta filial.</p>')+'</div>':'<p class="shop-help">A actualizar os pedidos de acesso…</p>')+'</section>';
 if(!premiumActive&&!tables.some(table=>table.slug))return queuePanel;
 const rows=tables.map(table=>{
  const ready=Boolean(table.active&&table.slug),id=table.table_id;
  let link='';try{if(ready)link=restaurantQrUrl(table.slug);}catch{}
  return '<article class="restaurant-qr-table"><div class="restaurant-qr-table-heading"><label><input type="checkbox" data-guest-qr-select value="'+esc(id)+'"'+(!ready||busy?' disabled':'')+'> <strong>'+esc(table.table_name)+'</strong></label><span class="restaurant-guest-status">'+(!table.slug?'Por gerar':ready?'QR activo':'QR desactivado')+'</span></div>'+
   (link?'<p><a href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">Abrir página pública desta mesa</a></p>':'')+
   '<div class="restaurant-guest-actions">'+(table.slug?button('png','Descarregar PNG',{tableId:id,disabled:busy||!ready})+button('print','Imprimir / PDF',{tableId:id,disabled:busy||!ready}):'')+
   (canManage?(!table.slug?button('ensure','Gerar QR permanente',{tableId:id,disabled:busy||!premiumActive}):button(ready?'disable':'enable',ready?'Desactivar QR':'Activar QR',{tableId:id,disabled:busy||(!ready&&!premiumActive)})+'<details class="restaurant-qr-maintenance"><summary>Substituir QR</summary><p class="shop-help">Invalida o QR anterior e as sessões associadas. Será necessário reimprimir esta mesa.</p>'+button('rotate','Gerar novo endereço',{tableId:id,disabled:busy||!premiumActive})+'</details>'):'')+'</div></article>';
 }).join('');
 return queuePanel+'<section class="shop-box restaurant-guest-admin" aria-label="Códigos QR das mesas">'+
  '<div class="restaurant-guest-heading"><div><h3>QR permanentes por mesa</h3><p class="shop-help">'+esc(qr?.business_name||businessName)+(qr?.branch_name||branchName?' · '+esc(qr?.branch_name||branchName):'')+'</p></div></div>'+
  '<p class="shop-help">As alterações da ementa aparecem no mesmo QR. Guarde o PDF no diálogo de impressão ou descarregue um PNG por mesa.</p>'+
  (!premiumActive?'<p class="restaurant-guest-notice">Pode conservar ou desactivar os QR existentes. A consulta pública depende da publicação da ementa e de uma licença activa.</p>':'')+
  '<div class="restaurant-guest-actions">'+(canManage?button('ensure','Gerar QR das mesas',{disabled:busy||!tables.length||!premiumActive}):'')+
  button('print-all','Imprimir todos / PDF',{disabled:busy||!active.length})+button('print-selected','Imprimir seleccionados / PDF',{disabled:busy||!active.length})+'</div>'+
  (qr?(tables.length?'<div class="restaurant-qr-tables">'+rows+'</div>':'<p class="shop-help">Adicione as mesas no mapa existente para gerar os respectivos códigos QR.</p>'):'<p class="shop-help">A actualizar os códigos QR…</p>')+'</section>';
}
