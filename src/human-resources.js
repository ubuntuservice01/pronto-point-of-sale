import {esc,MONEY} from './supabase-shop-core.js';
export const HR_KINDS={vacation:'Férias',leave:'Dispensa',absence:'Justificação de falta',schedule:'Alteração de horário',shift_swap:'Troca de turno'};
export const HR_STATUS={pending:'Pendente',approved:'Aprovada',rejected:'Rejeitada'};
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const iso=ms=>new Date(ms).toISOString().slice(0,10);
export function hrMonthRange(month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('hr_month_invalid');
 const from=month+'-01';if(!day(from)||month.slice(0,4)<'1900'||month.slice(0,4)>'2100')throw Error('hr_month_invalid');
 const end=new Date(from);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
 return {from,to:iso(end)};
}
export function hrRequestFields(value){
 const {kind,start_date,end_date}=value,reason=String(value.reason||'').trim();
 if(!Object.hasOwn(HR_KINDS,kind)||!day(start_date)||!day(end_date)||end_date<start_date||(Date.parse(end_date)-Date.parse(start_date))/86400000>365||reason.length<3||reason.length>500)throw Error('hr_request_invalid');
 return {kind,start_date,end_date,reason};
}
export function hrDecisionFields(status,note=''){
 const decision_note=String(note||'').trim();
 if(!['approved','rejected'].includes(status)||decision_note.length>500||(status==='rejected'&&decision_note.length<3))throw Error('hr_decision_invalid');
 return {status,decision_note};
}
export function hrCalendar(month,rows){
 const {from,to}=hrMonthRange(month),count=Number(to.slice(-2)),first=(new Date(from).getUTCDay()+6)%7;
 return [...Array(first).fill(null),...Array.from({length:count},(_,i)=>{
  const date=month+'-'+String(i+1).padStart(2,'0');
  const matches=rows.filter(r=>r.kind==='vacation'&&r.start_date<=date&&r.end_date>=date);
  return {date,number:i+1,approved:matches.filter(r=>r.status==='approved').length,pending:matches.filter(r=>r.status==='pending').length};
 })];
}
export function renderAdminHrActivation(businesses,settings=null){
 const states=new Map((settings||[]).map(s=>[s.business_id,s.enabled]));
 return '<section class="pronto-admin-panel"><h3>Activação central de Recursos Humanos</h3><p>O Super Admin controla a disponibilidade do módulo. Desactivar não elimina os registos. A folha salarial não é alterada por esta operação.</p>'+
 (settings===null?'<p role="status">Não foi possível consultar o estado do RH. Actualize os dados antes de alterar.</p>':'<form data-admin-hr-settings class="pronto-admin-form"><label>Empresa<select name="business_id" required><option value="">Seleccione uma empresa</option>'+businesses.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+' · '+(states.get(b.id)===true?'Activo':'Desactivado')+'</option>').join('')+'</select></label><label>Operação<select name="enabled" required><option value="">Seleccione</option><option value="true">Activar RH</option><option value="false">Desactivar RH</option></select></label><button type="submit">Confirmar alteração</button></form>')+'</section>';
}
export function hrOverview(rows){
 return {total:rows.length,pending:rows.filter(r=>r.status==='pending').length,approved:rows.filter(r=>r.status==='approved').length,rejected:rows.filter(r=>r.status==='rejected').length};
}
function hrIndicators(rows){
 const n=hrOverview(rows);
 return '<dl class="hr-overview">'+[['Solicitações na lista',n.total,'neutral'],['Pendentes',n.pending,'warning'],['Aprovadas',n.approved,'success'],['Rejeitadas',n.rejected,'danger']].map(([label,value,tone])=>'<div data-tone="'+tone+'"><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
}
export function renderHrContent({owner,enabled,month,rows,names={},truncated=false,salaryBalances=[],salaryUnavailable=false}){
 const status=k=>HR_STATUS[k]||'Desconhecido';
 const name=r=>owner?esc(names[r.requester_id]||'Colaborador'):'';
 return (owner?'<section class="hr-activation"><div><strong>Módulo opcional de Recursos Humanos</strong><p>'+ (enabled?'Activo nesta empresa':'Desactivado nesta empresa')+'</p><p>A activação é administrada pelo Super Admin da Ubuntu Service.</p></div></section>':'')+
 (!enabled?'<p>O módulo está desactivado. O histórico permanece disponível; não é possível enviar nem decidir pedidos.</p>':'')+
 '<div class="hr-month"><label>Mês de consulta<input type="month" data-hr-month value="'+esc(month)+'" min="1900-01" max="2100-12"></label><button type="button" data-hr-refresh>Actualizar</button></div>'+
 (truncated?'<p role="status">Existem mais de 200 pedidos neste mês. O calendário e a lista mostram apenas os primeiros 200; não representam o total.</p>':'')+
 hrIndicators(rows)+
 '<h3>Calendário de férias</h3><p class="personal-profile-note">Dias de calendário com pedidos aprovados ou pendentes. Não calcula direitos legais nem saldos de férias.</p>'+
 '<div class="hr-calendar">'+['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(s=>'<strong>'+s+'</strong>').join('')+hrCalendar(month,rows).map(c=>c?'<div class="hr-calendar-day'+(c.approved?' hr-approved':c.pending?' hr-pending':'')+'"><span>'+c.number+'</span>'+(c.approved?'<small>'+c.approved+' aprov.</small>':'')+(c.pending?'<small>'+c.pending+' pend.</small>':'')+'</div>':'<div></div>').join('')+'</div>'+
 (!owner&&enabled?'<form class="hr-request-form"><h3>Nova solicitação</h3><label>Tipo<select name="kind">'+Object.entries(HR_KINDS).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><div class="hr-dates"><label>De<input type="date" name="start_date" required></label><label>Até<input type="date" name="end_date" required></label></div><label>Motivo<textarea name="reason" minlength="3" maxlength="500" required rows="3" placeholder="Não inclua diagnósticos ou outros dados sensíveis."></textarea></label><button type="submit">Enviar solicitação</button></form>':'')+
 (enabled?'<h3>Saldos salariais finalizados</h3><p class="personal-profile-note">Consulta dos valores autorizados pelo servidor para o mês seleccionado. Não efectua pagamentos nem altera folhas salariais.</p>'+
 (salaryUnavailable?'<p role="status">Consulta salarial indisponível.</p>':salaryBalances.length?'<div class="hr-request-list">'+salaryBalances.map(s=>'<article class="hr-record"><strong>'+esc(owner?(names[s.user_id]||'Colaborador'):'Meu salário')+'</strong><p>Salário líquido: '+esc(MONEY(s.net_cents))+' · Pago: '+esc(MONEY(s.paid_cents))+' · Saldo: '+esc(MONEY(s.balance_cents))+'</p><p>'+esc(({paid:'Liquidado',partial:'Parcialmente pago',unpaid:'Por pagar'})[s.payment_status]||'Por verificar')+'</p></article>').join('')+'</div>':'<p>Sem saldos salariais disponíveis para esta consulta.</p>'):'')+
 '<h3>'+(owner?'Solicitações dos colaboradores':'Minhas solicitações')+'</h3>'+
 (rows.length?'<div class="hr-request-list">'+rows.slice().sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')||String(a.start_date).localeCompare(String(b.start_date))).map(r=>'<article class="hr-record"><div class="hr-record-heading"><strong>'+esc(HR_KINDS[r.kind]||'Solicitação')+'</strong><span class="hr-state-'+esc(r.status)+'">'+esc(status(r.status))+'</span></div>'+(owner?'<p>'+name(r)+'</p>':'')+'<p>'+esc(r.start_date)+' a '+esc(r.end_date)+'</p><p>'+esc(r.reason)+'</p>'+(r.decided_at?'<p>Decisão: '+esc(r.decision_note||status(r.status))+' · '+esc(r.decided_at.slice(0,10))+'</p>':'')+
 (owner&&enabled&&r.status==='pending'?'<form class="hr-decision-form" data-hr-id="'+esc(r.id)+'"><label>Observação (obrigatória na rejeição)<textarea name="note" maxlength="500" rows="2"></textarea></label><div class="hr-actions"><button type="submit" value="approved">Aprovar</button><button type="submit" value="rejected">Rejeitar</button></div></form>':'')+'</article>').join('')+'</div>':'<p>Não existem solicitações neste período.</p>');
}
export function openHumanResources(root,{owner,businessName,today,api,allowed,signal,onEnabled}){
 const dialog=document.createElement('dialog');dialog.className='personal-profile-dialog hr-dialog';dialog.dataset.personalProfileDialog='';dialog.setAttribute('aria-label','Recursos Humanos');
 dialog.innerHTML='<div class="personal-profile-form"><header><div><h2>Recursos Humanos</h2><p>'+esc(businessName)+'</p></div><button type="button" data-hr-close aria-label="Fechar">×</button></header><div class="personal-profile-body"><p data-hr-status role="status" aria-live="polite">A carregar…</p><div data-hr-body></div></div></div>';
 const body=dialog.querySelector('[data-hr-body]'),status=dialog.querySelector('[data-hr-status]');
 let month=today.slice(0,7),busy=false,closed=false;
 const current=()=>!closed&&dialog.isConnected&&!signal.aborted&&allowed();
 const close=()=>{if(closed)return;closed=true;if(dialog.open)dialog.close();dialog.remove();signal.removeEventListener('abort',close);};
 dialog.addEventListener('close',close,{once:true});signal.addEventListener('abort',close,{once:true});dialog.querySelector('[data-hr-close]').addEventListener('click',close);
 async function refresh(message=''){
  const range=hrMonthRange(month),snapshot=await api.snapshot(range);
  if(!current())return;
  onEnabled(snapshot.enabled);
  body.innerHTML=renderHrContent({owner,month,...snapshot});status.textContent=message;
 }
 async function run(action,message=''){
  if(busy||!current())return;
  busy=true;body.inert=true;status.textContent='A processar…';
  try{if(action)await action();if(current())await refresh(message);}
  catch(error){if(current())status.textContent=error.message==='hr_decision_invalid'?'Indique uma justificação para rejeitar.':error.message==='hr_request_invalid'?'Confira as datas e o motivo.':'Não foi possível concluir. Actualize e verifique o histórico antes de repetir.';}
  finally{busy=false;body.inert=false;}
 }
 body.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button||!current())return;
  if(button.hasAttribute('data-hr-refresh'))void run();
 });
 body.addEventListener('change',event=>{
  if(event.target.hasAttribute('data-hr-month')&&!busy){try{hrMonthRange(event.target.value);month=event.target.value;void run();}catch{status.textContent='Seleccione um mês válido.';}}
 });
 body.addEventListener('submit',event=>{
  event.preventDefault();event.stopPropagation();if(!current()||busy)return;
  const form=event.target,fields=Object.fromEntries(new FormData(form));
  if(form.matches('.hr-request-form')&&!owner){void run(()=>api.submit(hrRequestFields(fields)),'Solicitação enviada. Consulte o período solicitado.');}
  else if(owner&&form.matches('.hr-decision-form')){const decision=event.submitter?.value;void run(()=>api.decide(form.dataset.hrId,hrDecisionFields(decision,fields.note)),'Decisão registada.');}
 });
 root.append(dialog);dialog.showModal();void run();return dialog;
}
