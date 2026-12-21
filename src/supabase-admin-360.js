import {merchantState,merchantCounts,merchantLabel} from './admin-merchant-lifecycle.js';
import {licenseState} from './supabase-admin-model.js';
// Ubuntu Service administration: real-data charts and tenant-safe controls.
// All write permissions are re-verified by guarded server RPCs.
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('pt-MZ',{style:'currency',currency:'MZN'}).format((Number(n)||0)/100);
const roleName={owner:'Proprietário',manager:'Gerente',cashier:'Caixa',stock:'Stock',finance:'Financeiro'};
const time=v=>{if(!v)return '—';const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleDateString('pt-MZ',{timeZone:'Africa/Maputo'}):'—';};
const badge=(name,kind='neutral')=>'<span class="admin360-badge admin360-'+kind+'">'+escape(name)+'</span>';
const button=(op,id,label,kind='neutral',extra='')=>'<button type="button" data-admin-operation="'+escape(op)+'" data-admin-id="'+escape(id)+'" class="admin360-btn admin360-'+kind+'" '+extra+'>'+escape(label)+'</button>';
const input=(name,value='',attrs='')=>'<input name="'+name+'" value="'+escape(value)+'" '+attrs+'>';
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+escape(value)+'">';
const roles=selected=>'<select name="role">'+Object.entries(roleName).map(([id,title])=>'<option value="'+id+'" '+(selected===id?'selected':'')+'>'+title+'</option>').join('')+'</select>';
const form=(action,fields,label,kind='save')=>'<form data-admin-control="'+escape(action)+'" class="admin360-edit-form">'+fields+
 '<button class="admin360-btn admin360-'+kind+'" type="submit">'+escape(label)+'</button></form>';
const section=(name,body)=>'<section class="pronto-admin-panel admin360-panel"><h3>'+escape(name)+'</h3>'+body+'</section>';

export function admin360Metrics(data,insights={},at=new Date()){
 const shops=data.businesses||[],payments=insights.payments||[],plans=data.plans||[];
 const states=merchantCounts(shops,insights.businesses);
 const license=shops.filter(b=>merchantState(b,insights.businesses)==='active'&&
  licenseState(b,at)==='active');
 const total=insights.payments_total_cents;
 const collected=total!==null&&total!==undefined&&total!==''&&Number.isSafeInteger(Number(total))&&Number(total)>=0?Number(total):null;
 const expiring=license.filter(b=>new Date(b.expiresAt).getTime()-at.getTime()<=7*864e5);
 const byPlan=plans.map(p=>({name:p.name,count:shops.filter(b=>b.planId===p.id).length}));
 const byMonth=Array.from({length:6},(_,i)=>{
  const d=new Date(Date.UTC(at.getUTCFullYear(),at.getUTCMonth()-(5-i),1));
  const cutoff=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1));
  const count=shops.filter(s=>s.createdAt&&new Date(s.createdAt)<cutoff&&new Date(s.createdAt)<=at).length;
  return {name:d.toLocaleDateString('pt-PT',{timeZone:'UTC',month:'short'}),count};
 });
 return {total:shops.length,active:states.active,suspended:states.suspended,archived:states.archived,removed:states.removed,
  operators:shops.reduce((v,s)=>v+(s.operators||0),0),licenses:license.length,
  expiring:expiring.length,collected,payments:payments.length,byPlan,byMonth};
}
const barChart=(title,rows,caption='')=>{
 const max=Math.max(1,...rows.map(x=>x.count));
 return section(title,'<div class="admin360-chart" role="img" aria-label="'+escape(title)+'">'+
 rows.map(r=>'<div class="admin360-barline"><span>'+escape(r.name)+'</span>'+
 '<div class="admin360-track"><div class="admin360-fill" style="width:'+Math.round(100*r.count/max)+'%"></div></div>'+
 '<strong>'+r.count+'</strong></div>').join('')+'</div>'+
 (caption?'<p class="admin360-muted">'+escape(caption)+'</p>':''));
};
const adminKpis=(title,items,note='')=>'<section class="admin360-kpi-section"><h3>'+escape(title)+'</h3>'+
 (note?'<p class="admin360-context">'+escape(note)+'</p>':'')+
 '<div class="admin360-kpis">'+items.map(([value,label,tone='neutral'])=>'<article data-tone="'+escape(tone)+'"><span>'+escape(label)+'</span><strong>'+escape(value)+'</strong></article>').join('')+'</div></section>';
const jump=(tab,label)=>'<button type="button" data-admin-navigate="'+escape(tab)+'" class="admin360-btn">'+escape(label)+'</button>';
export function renderAdmin360Overview(data,insights={}, {trials=[],now=new Date()}={}){
 const m=admin360Metrics(data,insights,now),shops=data.businesses||[];
 const events=Array.isArray(insights.events)?insights.events:[];
 const expired=shops.filter(b=>licenseState(b,now)==='expired').length;
 const unassigned=shops.filter(b=>licenseState(b,now)==='unassigned').length;
 const cancelled=shops.filter(b=>licenseState(b,now)==='cancelled').length;
 const trialRows=Array.isArray(trials)?trials:[];
 const activeTrials=trialRows.filter(t=>t.status==='trial'&&Date.parse(t.license_expires_at)>now.getTime()).length;
 const converted=trialRows.filter(t=>t.status==='converted').length;
 const states=[{name:'Activos',count:m.active},{name:'Suspensos',count:m.suspended},{name:'Arquivados',count:m.archived},{name:'Retirados',count:m.removed}];
 const activity=events.slice(0,6).map(e=>'<div class="admin360-listrow"><div><strong>'+escape(String(e.action||'Intervenção').replace(/_/g,' '))+'</strong><small>'+escape(shops.find(s=>s.id===e.business_id)?.name||'Plataforma')+' · '+escape(time(e.created_at))+'</small></div></div>').join('');
 return '<div class="admin360-headline"><div>Controlo central da Ubuntu Service<p class="admin360-context">Dados reais da última consulta, não telemetria em tempo real.</p></div>'+badge('Consulta administrativa')+'</div>'+
 adminKpis('Visão executiva',[[m.total,'Comerciantes registados'],[m.active,'Lojas activas','good'],[m.licenses,'Licenças válidas em lojas activas'],[m.collected===null?'Indisponível':money(m.collected),'Recebimentos confirmados da Ubuntu']],'Os recebimentos da Ubuntu não correspondem às vendas dos comerciantes.')+
 adminKpis('Acompanhamento comercial',[[m.expiring,'Licenças a vencer em 7 dias',m.expiring?'warn':'neutral'],[expired,'Licenças expiradas',expired?'warn':'neutral'],[activeTrials,'Testes ainda válidos'],[converted,'Testes convertidos']],'Testes gratuitos e licenças não equivalem a pagamentos confirmados.')+
 '<div class="admin360-chart-grid">'+barChart('Evolução dos comerciantes',m.byMonth,'Total acumulado dos comerciantes existentes na consulta, por mês.')+
 barChart('Distribuição por planos',m.byPlan.length?m.byPlan:[{name:'Sem planos',count:0}],'Comerciantes associados a cada plano, independentemente do estado.')+
 barChart('Estado dos comerciantes',states,'Distribuição dos registos existentes.')+
 section('Atenção administrativa','<div class="admin360-attention">'+[
  ['Sem licença',unassigned,'licenses'],['Licenças canceladas',cancelled,'licenses'],['Lojas suspensas',m.suspended,'businesses'],['Colaboradores activos',m.operators,'members']
 ].map(([label,value,tab])=>'<div><span>'+escape(label)+'</span><strong>'+escape(value)+'</strong>'+jump(tab,'Consultar')+'</div>').join('')+'</div>')+'</div>'+
 '<div class="admin360-chart-grid">'+section('Conformidade e segurança','<p class="admin360-context">Consulte os estados verificados pelo servidor nas respectivas centrais. A emissão fiscal não é autorizada por este resumo.</p><div class="admin360-quicknav">'+jump('compliance','Conformidade fiscal')+jump('fiscal_control','Documentos e séries')+jump('vat_catalog','IVA central')+jump('pgc_catalog','Plano de contas')+jump('security','Segurança')+jump('documentation','Documentação')+'</div>')+
 section('Actividade administrativa recente',(activity||'<p class="admin360-context">Sem intervenções na consulta.</p>')+jump('audit','Consultar auditoria'))+'</div>'+
 section('Acções rápidas','<div class="admin360-quicknav">'+[['businesses','Gerir comerciantes'],['members','Gerir utilizadores'],['licenses','Licenças'],['plans','Planos'],['trials','Testes gratuitos'],['finance','Cobranças da Ubuntu']].map(([tab,label])=>jump(tab,label)).join('')+'</div>');
}
export function renderAdmin360Businesses(data,insights={}){
 const markers=insights.businesses||[];
 const branches=insights.branches||[],events=insights.events||[];
 return section('Controlo de comerciantes', '<p class="admin360-muted">Editar, suspender, reactivar, arquivar ou retirar da lista. O histórico de vendas e caixa nunca é apagado.</p>'+
 ((data.businesses||[]).length===0?'<p class="admin360-muted">Nenhum comerciante corresponde à consulta.</p>':'<div class="admin360-business-list">'+(data.businesses||[]).map(b=>{
  const current=merchantState(b,markers);
  const removed=current==='removed',archived=current==='archived';
  const rows=branches.filter(x=>x.business_id===b.id);
  const history=events.filter(e=>e.business_id===b.id).slice(0,5);
  return '<details class="admin360-shop" data-business-entry data-search="'+escape([b.name,b.phone,b.address,b.id].join(' '))+'">'+
   '<summary><strong>'+escape(b.name)+'</strong><span>'+
    badge(merchantLabel(current),current==='active'?'good':removed?'danger':'warn')+' · '+b.operators+' colaborador(es)</span></summary>'+
   '<div class="admin360-shop-actions">'+
    (!removed&&!archived?
      (b.status==='active'?button('business_suspend',b.id,'Suspender','danger'):button('business_activate',b.id,'Reactivar','positive'))+
      button('business_archive',b.id,'Arquivar','warn')+button('business_remove',b.id,'Retirar (reversível)','danger'):
     button('business_restore',b.id,removed?'Restaurar comerciante retirado':'Restaurar comerciante arquivado','positive'))+
     '</div>'+
   ((!removed&&!archived)?form('business_edit',hidden('business_id',b.id)+
     '<label>Nome'+input('name',b.name,'required minlength="2" maxlength="120"')+'</label>'+
     '<label>Telefone'+input('phone',b.phone,'maxlength="60"')+'</label>'+
     '<label>Localização'+input('address',b.address,'maxlength="250"')+'</label>','Guardar alterações'):
     '<p class="admin360-muted">Restaurar primeiro para editar. A restauração não reactiva automaticamente a loja.</p>')+
   '<details class="admin360-subpanel"><summary>Filiais ('+rows.length+')</summary>'+
    (rows.length?rows.map(br=>form('branch_edit',hidden('business_id',b.id)+hidden('branch_id',br.id)+
      '<label>Filial'+input('name',br.name,'required maxlength="120"')+'</label>'+
      '<label><input name="active" type="checkbox" '+(br.active?'checked':'')+'> Filial activa</label>','Guardar filial')).join(''):
      '<p>Sem filiais disponíveis.</p>')+'</details>'+
   '<details class="admin360-subpanel"><summary>Últimas intervenções ('+history.length+')</summary>'+
    (history.length?'<ul class="admin360-history">'+history.map(e=>
     '<li><strong>'+escape(String(e.action||'Intervenção').replace(/_/g,' '))+'</strong>'+
     ' <small>'+time(e.created_at)+'</small>'+
     (e.reason?'<p>'+escape(e.reason)+'</p>':'')+'</li>').join('')+'</ul>':
     '<p class="admin360-muted">Sem intervenções administrativas recentes.</p>')+'</details>'+
   '<p class="admin360-muted">Retirar é reversível: mantém vendas, dívidas e caixa. Após restaurar, a loja continua suspensa até ser activada separadamente.</p></details>';
 }).join('')+'</div>'));
}
export function renderAdmin360Members(data,query=''){
 const all=(data.businesses||[]).flatMap(b=>(b.members||[]).map(m=>({...m,businessId:b.id,businessName:b.name})));
 const term=String(query||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt');
 const members=term?all.filter(m=>[m.name,m.email,m.businessName,m.role,m.userId].some(value=>
  String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt').includes(term))):all;
 return section('Gestão de contas e perfis',
  '<p class="admin360-muted" role="status">A mostrar '+members.length+' de '+all.length+' conta(s) associada(s). Bloquear um utilizador é reversível e preserva o histórico.</p>'+
  (members.length?members.map(m=>
  '<details class="admin360-shop"><summary><strong>'+escape(m.name||m.email)+'</strong> '+
   badge(m.active?'Activo':'Bloqueado',m.active?'good':'danger')+
   ' <small>'+escape(m.businessName)+' · '+escape(roleName[m.role]||m.role)+'</small></summary>'+
   '<div class="admin360-shop-actions">'+button(m.active?'member_deactivate':'member_reactivate',m.businessId+'|'+m.userId,
     m.active?'Bloquear acesso':'Reactivar acesso',m.active?'danger':'positive')+'</div>'+
   form('member_edit',hidden('business_id',m.businessId)+hidden('user_id',m.userId)+
     '<label>Nome'+input('display_name',m.name||m.email,'required minlength="2" maxlength="120"')+'</label>'+
     '<label>Perfil'+roles(m.role)+'</label>','Actualizar colaborador')+
   '<details class="admin360-subpanel"><summary>Recuperar acesso — gerar senha provisória</summary>'+
   '<p class="admin360-muted">Confirme a identidade e, para funcionários, a autorização do proprietário. A senha antiga nunca é apresentada.</p>'+
   '<form class="admin360-recovery-form" data-admin-password-reset>'+
    hidden('business_id',m.businessId)+hidden('user_id',m.userId)+
    '<label>Motivo do atendimento<textarea name="reason" minlength="10" maxlength="500" required placeholder="Ex.: Proprietário confirmou a identidade do funcionário por telefone"></textarea></label>'+
    '<label class="admin360-recovery-check"><input type="checkbox" name="identity_verified" required> Confirmei a identidade e a autorização para recuperar esta conta.</label>'+
    '<button type="submit" class="admin360-btn admin360-warn">Repor palavra-passe</button>'+
   '</form></details>'+
   '</details>').join(''):(all.length?'<p>Nenhum utilizador corresponde à pesquisa.</p>':'<p>Nenhuma conta associada.</p>')));
}
export function renderAdmin360Licenses(data){
 const shops=data.businesses||[],now=new Date();
 return adminKpis('Estado das licenças',[
  ['active','Válidas'],['expired','Expiradas'],['cancelled','Canceladas'],['unassigned','Sem licença']
 ].map(([state,label])=>[shops.filter(b=>licenseState(b,now)===state).length,label,state==='expired'?'warn':'neutral']),'Validade contratual; uma loja suspensa continua sem acesso.')+
 section('Suspensões e renovações', shops.map(b=>
  '<div class="admin360-listrow"><div><strong>'+escape(b.name)+'</strong><small>'+escape(b.planName||'Sem plano')+
  ' · vence '+time(b.expiresAt)+'</small></div>'+badge(({active:'Válida',expired:'Expirada',cancelled:'Cancelada',unassigned:'Sem licença'})[licenseState(b,now)],licenseState(b,now)==='active'?'good':'warn')+(!b.licenseCancelled&&b.planId?
  button('license_cancel',b.id,'Cancelar licença','danger'):
  badge(b.licenseCancelled?'Cancelada':'Sem licença','warn'))+'</div>').join(''));
}
export function renderAdmin360Plans(data){
 return section('Editar e activar/desactivar planos',
 (data.plans||[]).map(p=>'<details class="admin360-shop"><summary><strong>'+escape(p.name)+'</strong>'+
 badge(p.active?'Disponível':'Inactivo',p.active?'good':'warn')+'</summary>'+
 '<div class="admin360-shop-actions">'+button('plan_toggle',p.id,p.active?'Desactivar plano':'Activar plano',p.active?'danger':'positive')+'</div>'+
 form('plan_edit',hidden('plan_id',p.id)+
 '<label>Nome'+input('name',p.name,/^(Básico|Comercial|Personalizado) /.test(p.name)?'readonly':'required minlength="2" maxlength="100"')+'</label>'+
 '<label>Preço (MT)'+input('price_mzn',(p.priceCents/100).toFixed(2),'type="number" step="0.01" min="0" required')+'</label>'+
 '<label>Duração (dias)'+input('duration_days',p.durationDays,'type="number" step="1" min="1" max="3660" required')+'</label>','Guardar plano')+
 '<p class="admin360-muted">A alteração não modifica licenças e cobranças anteriores.</p></details>').join(''));
}
export function renderAdmin360Finance(data,insights){
 const payments=insights.payments||[];
 const total=admin360Metrics(data,insights).collected;
 return adminKpis('Cobranças da Ubuntu',[[total===null?'Indisponível':money(total),'Recebimentos confirmados manualmente'],[payments.length,'Registos recentes']],'Total confirmado pelo servidor; os registos recentes podem não cobrir o total histórico.')+
 section('Registar pagamento recebido',
 '<p class="admin360-muted">Registe apenas valores efectivamente recebidos pela Ubuntu. Este formulário não confirma automaticamente M-Pesa nem e-Mola.</p>'+
 form('payment_record',
 '<label>Comerciante<select name="business_id" required><option value="">Seleccionar loja</option>'+
 (data.businesses||[]).map(b=>'<option value="'+escape(b.id)+'">'+escape(b.name)+'</option>').join('')+'</select></label>'+
 '<label>Plano (opcional)<select name="plan_id"><option value="">Não especificado</option>'+
 (data.plans||[]).map(p=>'<option value="'+escape(p.id)+'">'+escape(p.name)+'</option>').join('')+'</select></label>'+
 '<label>Valor recebido (MT)'+input('amount_mzn','','type="number" min="0.01" step="0.01" required')+'</label>'+
 '<label>Meio<select name="method"><option value="mpesa">M-Pesa</option><option value="emola">e-Mola</option>'+
 '<option value="bank">Banco</option><option value="cash">Dinheiro</option><option value="other">Outro</option></select></label>'+
 '<label>Referência comprovada'+input('external_reference','','required minlength="4" maxlength="160"')+'</label>'+
 '<label>Justificação'+input('reason','','required minlength="8" maxlength="500"')+'</label>',
 'Registar recebimento'))+
 section('Últimos recebimentos',payments.length?payments.map(p=>
 '<div class="admin360-listrow"><div><strong>'+escape((data.businesses||[]).find(b=>b.id===p.business_id)?.name||'Comerciante')+
 '</strong><small>'+time(p.paid_at)+' · '+escape(p.method)+' · Ref. '+escape(p.reference)+'</small></div>'+
 '<strong>'+money(p.amount_cents)+'</strong></div>').join(''):'<p>Ainda não existem cobranças confirmadas.</p>');
}
export function renderAdmin360Audit(data,insights){
 const events=insights.events||[];
 return section('Histórico de intervenções administrativas',
 '<button type="button" data-admin-export="audit" class="admin360-btn">Exportar CSV</button>'+
 '<p class="admin360-muted">Histórico das últimas 250 intervenções deste módulo. Nenhum registo pode ser apagado por aqui.</p>'+
 (events.length?events.map(ev=>
 '<div class="admin360-listrow"><div><strong>'+escape(ev.action)+'</strong><small>'+
 time(ev.created_at)+' · '+escape((data.businesses||[]).find(b=>b.id===ev.business_id)?.name||'Plataforma')+
 ' · '+escape(ev.reason)+'</small></div>'+badge('Registado','good')+'</div>').join(''):'<p>Ainda não existem intervenções registadas neste módulo.</p>'));
}
export function renderAdmin360Security(data,insights){
 return section('Centro de segurança e emergência',
 '<p>As acções críticas são acessíveis na ficha de cada comerciante e nos perfis. O bloqueio de acesso é aplicado no servidor.</p>'+
 '<div class="admin360-quicknav"><button data-admin-navigate="businesses" type="button" class="admin360-btn admin360-danger">Suspender estabelecimentos</button>'+
 '<button data-admin-navigate="members" type="button" class="admin360-btn admin360-danger">Bloquear utilizadores</button>'+
 '<button data-admin-navigate="licenses" type="button" class="admin360-btn">Interromper licenças</button>'+
 '<button data-admin-navigate="audit" type="button" class="admin360-btn">Consultar auditoria</button></div>'+
 '<p class="admin360-muted">Eliminar da lista é reversível e conserva vendas, clientes, caixa, auditoria e documentação financeira.</p>');
}
export function admin360AuditCSV(insights){
 const safe=x=>'"'+String(x??'').replace(/"/g,'""').replace(/^[=+\-@]/,"'$&")+'"';
 const rows=(insights.events||[]).map(x=>[x.created_at,x.action,x.business_id,x.actor_id,x.reason]
  .map(safe).join(';'));
 return '\ufeff'+[['Data','Acção','Comerciante','Responsável','Motivo'].map(safe).join(';'),...rows].join('\r\n');
}
