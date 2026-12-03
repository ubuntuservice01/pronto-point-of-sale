import {esc} from './supabase-shop-core.js';
export function normalizeAnnouncement(value){
 const message=String(value??'').replace(/\s+/g,' ').trim();
 if(message.length>240)throw Error('announcement_too_long');
 return message;
}
export function renderHeaderAnnouncements(rows=[]){
 const items=rows.filter(r=>r?.message).sort((a,b)=>Number(b.scope_key==='global')-Number(a.scope_key==='global')).map(r=>(r.scope_key==='global'?'Ubuntu Service: ':'Empresa: ')+normalizeAnnouncement(r.message));
 const text=items.join('     •     ');
 if(!text)return '';
 return '<div class="shop-header-announcements" aria-label="Comunicados" tabindex="0" title="'+esc(text)+'"><span class="shop-announcement-track" aria-hidden="true">'+esc(text)+'<span class="shop-announcement-repeat">     •     '+esc(text)+'</span></span><span class="shop-announcement-accessible">'+esc(text)+'</span></div>';
}
export function renderAdminAnnouncementForm(row){
 return '<section class="pronto-admin-panel"><h2>Comunicado geral no cabeçalho</h2><p>Visível nas empresas que utilizam o Pronto POS. Deixe vazio para retirar.</p><form data-admin-header-announcement class="admin360-edit-form"><label>Mensagem (até 240 caracteres)<textarea name="message" maxlength="240" rows="3">'+esc(row?.message||'')+'</textarea></label><button type="submit">Guardar comunicado geral</button></form></section>';
}
