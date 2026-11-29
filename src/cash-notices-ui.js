import {esc} from './supabase-shop-core.js';
import {renderCashNoticeSession} from './supabase-cash-ui.js';
import {renderShiftHandoverCard} from './shift-handover-ui.js';

export const canReceiveCashNotice=role=>['owner','manager','cashier'].includes(role);
const dateTime=new Intl.DateTimeFormat('pt-MZ',{dateStyle:'short',timeStyle:'short',timeZone:'Africa/Maputo'});
export const cashNoticeText=item=>[item.terminal,item.operator,Number.isFinite(Date.parse(item.at))?
 dateTime.format(new Date(item.at)):''].filter(Boolean).join(' · ');

export const cashNoticeLabels={
 cash:{notice:'Fecho de caixa pendente',list:'Fechos de caixa pendentes',detail:'Sessão de caixa',
  item:'data-cash-notice',all:'data-cash-notice-all',page:'data-cash-notice-page',render:renderCashNoticeSession},
 shift_handover:{notice:'Passagem de turno por confirmar',list:'Passagens de turno por confirmar',detail:'Passagem de turno',
  item:'data-shift-notice',all:'data-shift-notice-all',page:'data-shift-notice-page',
  render:(record,{userId})=>renderShiftHandoverCard(record,userId)}
};

export function renderCashNoticeQueue({target,incoming,selected,role,userId}){
 const labels=cashNoticeLabels[target];
 const detail=selected?'<section class="shop-box" aria-label="'+labels.detail+' seleccionada">'+
  '<h3 tabindex="-1" data-notice-detail-heading>'+labels.detail+' '+esc(selected.id.slice(0,8))+'</h3>'+
  (selected.record?labels.render(selected.record,{role,userId}):
   '<p role="status">'+esc(selected.error||'A abrir registo…')+'</p>')+'</section>':'';
 if(!incoming?.total)return detail;
 const items=incoming.items.map(item=>'<li><button type="button" '+labels.item+'="'+esc(item.id)+'">'+
  esc(cashNoticeText(item))+' · Ref. '+esc(item.id.slice(0,8))+'</button></li>').join('');
 return detail+'<section class="shop-box"><h3 tabindex="-1" data-notice-list-heading>'+labels.list+' ('+
  incoming.total+')</h3>'+(items?'<ul class="cash-notice-list">'+items+'</ul>':'')+
  '<div class="credit-debt-actions">'+(incoming.page>0?'<button type="button" '+labels.page+'="'+(incoming.page-1)+'">Anterior</button>':'')+
  ((incoming.page+1)*10<incoming.total?'<button type="button" '+labels.page+'="'+(incoming.page+1)+'">Seguinte</button>':'')+
  '</div></section>';
}
