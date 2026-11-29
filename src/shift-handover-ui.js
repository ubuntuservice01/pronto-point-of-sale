import {esc,MONEY} from './supabase-shop-core.js';

const timestamp=value=>new Intl.DateTimeFormat('pt-MZ',{
 timeZone:'Africa/Maputo',dateStyle:'short',timeStyle:'short'
}).format(new Date(value));
const quantity=new Intl.NumberFormat('pt-MZ',{maximumFractionDigits:3});

export function readShiftCounts(fields,products){
 return Object.fromEntries(products.map(({id,name})=>{
  const raw=String(fields.get('count_'+id)??'').trim().replace(',','.');
  if(!/^\d{1,13}(\.\d{1,3})?$/.test(raw))throw Error('Indique a quantidade contada de '+name+'.');
  return [id,raw];
 }));
}

export function renderShiftHandoverCard(h,userId){
 const cash=h.counted_cash_cents===null||h.expected_cash_cents===null?'':(
  '<p>Caixa esperado <strong>'+MONEY(h.expected_cash_cents)+'</strong> · Contado <strong>'+MONEY(h.counted_cash_cents)+
  '</strong> · Diferença <strong>'+MONEY(h.counted_cash_cents-h.expected_cash_cents)+'</strong></p>');
 const stock='<ul>'+h.stock_counts.map(p=>'<li><strong>'+esc(p.name)+'</strong> · Esperado '+quantity.format(p.expected)+
  ' · Contado '+quantity.format(p.counted)+' · Diferença '+quantity.format(Math.round((p.counted-p.expected)*1000)/1000)+
  ' '+esc(p.unit)+'</li>').join('')+'</ul>';
 const receipt=h.received_at?
  '<p>Recebido por <strong>'+esc(h.incoming_name||'Operador')+'</strong> em '+esc(timestamp(h.received_at))+'.</p>'+
   (h.receipt_issue?'<p class="shop-help">Divergência na recepção · '+esc(h.receipt_issue)+'</p>':''):
  h.outgoing_id===userId?'<p class="shop-help">A aguardar confirmação do colega que entra.</p>':
  '<form data-shop-form="shift_receive" class="shop-form"><input type="hidden" name="session_id" value="'+esc(h.session_id)+'">'+
   '<label>Observação se encontrou diferença<textarea name="receipt_issue" maxlength="250" minlength="3"></textarea></label>'+
   '<button type="submit">Confirmar recepção</button></form>';
 return '<article class="cash-session-card"><strong>'+esc(h.terminal)+'</strong><p>'+
  esc(h.outgoing_name)+' entregou em '+esc(timestamp(h.submitted_at))+'.</p>'+cash+stock+receipt+'</article>';
}

export function renderShiftHandover({snapshot,catalog,role,userId,selectedSessionId=null}){
 const header='<section class="shop-box"><h3>Passagem de turno</h3>'+
  '<p class="shop-help">Feche o caixa, conte os produtos seleccionados e registe a entrega. O colega que entra confirma a recepção com a sua própria conta.</p>'+
  '<button type="button" data-shop-view="cash">Voltar ao caixa</button></section>';
 if(!snapshot)return header+'<section class="shop-box"><p class="shop-help">Abra a passagem de turno com ligação à Internet para carregar os registos.</p></section>';
 const {products,sessions,handovers}=snapshot;
 const visible=handovers.filter(h=>h.session_id!==selectedSessionId);
 const selected=new Set(products.map(p=>p.id));
 const choices=[...catalog,...products.filter(p=>!catalog.some(c=>c.id===p.id))];
 const settings=role==='owner'?'<section class="shop-box"><h3>Produtos a contar neste balcão</h3>'+
  '<form data-shop-form="shift_settings" class="shop-form"><label>Seleccione até 30 produtos'+
  '<select name="shift_product_ids" multiple size="8">'+choices.map(p=>
   '<option value="'+esc(p.id)+'"'+(selected.has(p.id)?' selected':'')+'>'+esc(p.name)+' · '+esc(p.unit)+'</option>').join('')+
  '</select></label><p class="shop-help">No computador, use Ctrl ou Cmd para seleccionar vários. No telemóvel, toque nos produtos.</p>'+
  '<button type="submit">Guardar produtos</button></form></section>':'';
 const submit='<section class="shop-box"><h3>Entregar turno</h3>'+
  (!products.length?'<p class="shop-help">O proprietário precisa de seleccionar os produtos a contar neste balcão.</p>':
   !sessions.length?'<p class="shop-help">Ainda não tens um caixa fechado com contagem por entregar neste balcão.</p>':
   '<form data-shop-form="shift_submit" class="shop-form"><label>Caixa encerrado<select name="session_id" required>'+
    sessions.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.terminal)+' · '+esc(timestamp(s.closed_at))+'</option>').join('')+'</select></label>'+
    products.map(p=>'<label>'+esc(p.name)+' · '+esc(p.unit)+
     '<input type="text" inputmode="decimal" name="count_'+esc(p.id)+'" required autocomplete="off"></label>').join('')+
    '<button type="submit" class="shop-submit">Registar entrega</button></form>')+'</section>';
 const history='<section class="shop-box"><h3>Recepções e histórico</h3>'+
  (visible.length?visible.map(h=>renderShiftHandoverCard(h,userId)).join(''):selectedSessionId?'':'<p class="shop-help">Ainda não há passagens de turno registadas neste balcão.</p>')+
  '<p class="shop-help">O stock esperado corresponde ao momento em que a entrega é registada. As diferenças ficam para revisão, sem lançar ajustes de stock ou movimentos de caixa.</p></section>';
 return header+settings+submit+history;
}
