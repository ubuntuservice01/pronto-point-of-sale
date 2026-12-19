import {supportButton,appearanceButton,searchButton} from './ui/workspace.js';
import {merchantCounts,merchantState,merchantLabel,merchantStates} from './admin-merchant-lifecycle.js';
import {renderAdmin360Overview,renderAdmin360Businesses,renderAdmin360Members,renderAdmin360Licenses,renderAdmin360Plans,renderAdmin360Finance,renderAdmin360Audit,renderAdmin360Security} from './supabase-admin-360.js';
import {ADMIN_TABS,adminSummary,licenseState,matchAdminBusiness} from './supabase-admin-model.js';
import {icon} from './icons.js';
const adminIcons={overview:'home',businesses:'branches',members:'team',licenses:'audit',restaurant_premium:'products',plans:'products',trials:'held',finance:'cash',audit:'history',security:'audit',compliance:'audit',vat_catalog:'reports',pgc_catalog:'inventory',fiscal_control:'suppliers',documentation:'shopping_list'};

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const date=s=>{
 if(!s)return '—';
 const d=new Date(s);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('pt-PT',{timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit',year:'numeric'}).format(d):'—';
};
const currency=cents=>{const whole=String(Math.floor(cents/100)).replace(/\B(?=(\d{3})+(?!\d))/g,'.');return whole+','+String(cents%100).padStart(2,'0')+' MT';};
const status=s=>({active:'Activo',suspended:'Suspenso',unassigned:'Sem licença',cancelled:'Cancelada',expired:'Expirada'})[s]||'—';
const badge=s=>'<span class="pronto-admin-chip pronto-admin-'+esc(s)+'">'+esc(status(s))+'</span>';
const empty=(title,help)=>'<div class="pronto-admin-empty"><strong>'+esc(title)+'</strong><p>'+esc(help)+'</p></div>';
const sub='Registos, associações e licenças são protegidos por permissões e histórico de alterações.';
const tabs=[
 ['overview','Visão geral','layout-dashboard'],['businesses','Comerciantes','store'],['members','Utilizadores','users'],
 ['licenses','Licenças','shield-check'],['restaurant_premium','Restaurante Premium','package'],['plans','Planos','package'],['trials','Testes gratuitos','gift'],['finance','Financeiro','wallet'],['audit','Auditoria','clipboard-list'],['security','Segurança','lock-keyhole'],['compliance','Conformidade fiscal','shield-check'],['vat_catalog','IVA e regras fiscais','percent'],['pgc_catalog','Plano Geral de Contas','book-open'],['fiscal_control','Documentos e séries fiscais','files'],['documentation','Documentação','file-text']
];

const adminNavGroups=[
 ['Plataforma',['overview','businesses','members']],
 ['Comercial',['licenses','restaurant_premium','plans','trials','finance']],
 ['Fiscal e conformidade',['compliance','vat_catalog','pgc_catalog','fiscal_control','documentation']],
 ['Controlo',['audit','security']]
];
export function renderUbuntuAdminShell(account){
 const remaining=new Map(tabs.map(tab=>[tab[0],tab]));
 const groups=adminNavGroups.map(([label,keys])=>[label,keys.flatMap(key=>{
  if(!remaining.has(key))return [];
  const tab=remaining.get(key);remaining.delete(key);return [tab];
 })]).filter(([,items])=>items.length);
 if(remaining.size)groups.push(['Outras funcionalidades',[...remaining.values()]]);
 const menu=groups.map(([label,items])=>'<div class="pronto-admin-nav-group" role="group" aria-label="'+esc(label)+'"><div class="pronto-admin-nav-title" aria-hidden="true">'+esc(label)+'</div>'+items.map(([key,name])=>
   '<button type="button" data-admin-tab="'+key+'" aria-current="'+(key==='overview'?'page':'false')+'">'+'<span class="admin-nav-icon">'+icon(adminIcons[key])+'</span><span>'+esc(name)+'</span></button>').join('')+'</div>').join('');
 return '<div class="pronto-admin-shell">'+
  '<aside class="pronto-admin-sidebar"><div class="pronto-admin-brand"><img src="/icon.svg" alt=""><span><strong>Pronto POS</strong><small>Ubuntu Service, Lda.</small></span></div>'+
  '<div class="pronto-admin-user"><span class="pronto-admin-avatar">U</span><div><strong>Super Administrador</strong><small>'+esc(account.email)+'</small></div></div>'+
  '<nav class="pronto-admin-nav" aria-label="Administração Ubuntu">'+menu+'</nav>'+
  '<div class="pronto-admin-sidebar-bottom"><span class="pronto-admin-secure">Acesso protegido</span>'+
  '<button type="button" class="secondary" id="pronto-admin-logout">Terminar sessão</button></div></aside>'+
  '<div class="pronto-admin-workspace"><header class="pronto-admin-topbar"><div><span>UBUNTU SERVICE</span><h1>Administração Pronto POS</h1><p class="pronto-admin-scope">Gestão central da plataforma · Super Admin</p></div>'+
  '<div class="pronto-admin-top-actions">'+searchButton()+supportButton()+appearanceButton()+'<label class="pronto-admin-search" id="pronto-admin-search-wrap" hidden><span class="pronto-admin-sr-only">Pesquisar comerciantes</span><input id="pronto-admin-search" autocomplete="off" placeholder="Pesquisar comerciante ou contacto"></label><span class="pronto-admin-live" id="pronto-admin-connection" role="status" data-state="waiting">A consultar dados</span>'+
  '<button type="button" class="secondary" id="pronto-admin-refresh">Actualizar dados</button></div></header>'+
  '<main class="pronto-admin-main"><div id="pronto-admin-message" role="status" aria-live="polite"></div>'+
  '<div id="pronto-admin-content"></div></main></div></div>';
}

const title=(name,description)=>'<div class="pronto-admin-page-title"><h2>'+esc(name)+'</h2><p>'+esc(description)+'</p></div>';
const stats=(value,label,info='')=>'<article class="pronto-admin-stat"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong>'+(info?'<span>'+esc(info)+'</span>':'')+'</article>';
export function renderUbuntuAdminTab(key,data,{query='',now=new Date(),insights={},trials=[],businessFilter='all'}={}){
 if(key==='trials'){
  const safe=Array.isArray(trials)?trials:[];
  const num=s=>safe.filter(x=>x.status===s).length;
  const fmt=s=>s?date(s):'—';
  const total=safe.length;
  const soon=safe.filter(x=>x.status==='trial'&&Number.isFinite(Date.parse(x.license_expires_at))&&
   Date.parse(x.license_expires_at)-now.getTime()<=2*86400000).length;
  const newToday=safe.filter(x=>Number.isFinite(Date.parse(x.started_at))&&
   now.getTime()-Date.parse(x.started_at)>=0&&now.getTime()-Date.parse(x.started_at)<86400000).length;
  const rows=safe.map(item=>{
   const whatsapp=String(item.whatsapp||'').replace(/[^\d]/g,'');
   const link=item.marketing_consent===true&&whatsapp.length>=7?
    '<a href="https://wa.me/'+whatsapp+'" target="_blank" rel="noopener noreferrer">WhatsApp</a>':'Sem autorização comercial';
   const days=item.status==='trial'&&Number.isFinite(Date.parse(item.license_expires_at))?
    Math.max(0,Math.ceil((Date.parse(item.license_expires_at)-now.getTime())/86400000)):0;
   return '<tr><td><strong>'+esc(item.name)+'</strong><small>'+esc(item.owner_name)+' · '+esc(item.email)+'</small></td>'+
    '<td>'+esc(item.phone)+'<small>'+esc(item.industry)+'</small></td>'+
    '<td>'+esc(item.plan_name)+'<small>'+fmt(item.started_at)+' → '+fmt(item.license_expires_at)+'</small></td>'+
    '<td>'+esc(item.status==='trial'?'Em teste · '+days+' dia(s) restantes':item.status==='converted'?'Convertido':'Expirado')+'</td>'+
    '<td>'+link+'</td></tr>';
  }).join('');
  return title('Testes gratuitos','Acompanhe os 10 dias de experiência, expirações e oportunidades de conversão.')+
   '<div class="admin360-kpis">'+stats(total,'Inscritos')+stats(num('trial'),'Em teste')+
   stats(num('expired'),'Expirados')+stats(num('converted'),'Convertidos')+'</div>'+
   '<div class="pronto-admin-panel" role="status" aria-live="polite"><strong>Alertas de testes</strong>'+
    '<p>'+newToday+' novo(s) registo(s) nas últimas 24 horas · '+soon+' teste(s) a terminar em até 48 horas · '+num('expired')+' expirado(s).</p>'+
    '<p>Os alertas são apresentados ao abrir ou actualizar este painel. Mensagens automáticas ainda não estão activadas.</p></div>'+
   '<section class="pronto-admin-panel"><h3>Comerciantes registados</h3>'+
   (rows?'<div class="pronto-admin-table-wrap"><table class="pronto-admin-table"><thead><tr><th>Negócio / Proprietário</th><th>Contacto</th><th>Plano e validade</th><th>Estado</th><th>Acção</th></tr></thead><tbody>'+rows+'</tbody></table></div>':
    empty('Nenhum teste registado','Quando um comerciante concluir o registo autónomo, aparecerá nesta lista.'))+'</section>';
 }

 if(!ADMIN_TABS.includes(key))throw Error('admin_tab');
 if(key==='overview')return title('Painel de controlo','Gestão integral da plataforma e dos seus comerciantes.')+renderAdmin360Overview(data,insights,{trials,now});
 if(key==='businesses'){
  const counts=merchantCounts(data.businesses,insights.businesses);
  const selected=merchantStates.includes(businessFilter)?businessFilter:'all';
  const list=data.businesses.filter(b=>matchAdminBusiness(b,query)&&(selected==='all'||merchantState(b,insights.businesses)===selected));
  return title('Comerciantes','Editar, suspender, arquivar e recuperar lojas com rastreabilidade.')+
   '<div class="admin360-state-filter" role="group" aria-label="Filtrar comerciantes por estado">'+
    merchantStates.map(s=>'<button type="button" data-admin-business-filter="'+s+'" aria-pressed="'+(s===selected?'true':'false')+'">'+
      esc(s==='all'?'Todos':merchantLabel(s))+' <strong>'+counts[s]+'</strong></button>').join('')+'</div>'+
   '<p class="admin360-filter-count" role="status">A mostrar '+list.length+' de '+data.businesses.length+' comerciante(s).</p>'+
   renderAdmin360Businesses({...data,businesses:list},insights);
 }
 if(key==='members')return title('Utilizadores e acessos','Pesquisar, criar, editar, bloquear e reactivar perfis.')+renderAdmin360Members(data,query);
 if(key==='licenses')return title('Licenças e subscrições','Atribuir, renovar ou cancelar licenças.')+renderAdmin360Licenses(data);
 if(key==='plans')return title('Planos comerciais','Definir e gerir as condições comerciais.')+renderAdmin360Plans(data);
 if(key==='finance')return title('Cobranças da Ubuntu','Apenas pagamentos efectivamente recebidos e registados.')+renderAdmin360Finance(data,insights);
 if(key==='audit')return title('Auditoria','Operações e intervenções administrativas registadas.')+renderAdmin360Audit(data,insights);
 if(key==='security')return title('Controlo e segurança','Bloqueios, protecção da conta e suspensão dos serviços.')+
  '<section class="pronto-admin-panel admin360-password-panel" aria-label="Alterar a minha palavra-passe">'+
   '<h3>Alterar a minha palavra-passe</h3>'+
   '<p class="admin360-password-note">Super Administrador: altere apenas a palavra-passe desta conta. O seu PIN mantém-se. Após guardar, deverá iniciar sessão novamente.</p>'+
   '<form data-admin-password-change class="admin360-password-form" autocomplete="on">'+
    '<label>Palavra-passe actual<input type="password" name="current_password" autocomplete="current-password" required maxlength="200"></label>'+
    '<label>Nova palavra-passe<input type="password" name="new_password" autocomplete="new-password" minlength="12" maxlength="128" required></label>'+
    '<label>Confirmar nova palavra-passe<input type="password" name="confirm_password" autocomplete="new-password" minlength="12" maxlength="128" required></label>'+
    '<p class="admin360-password-note">Use pelo menos 12 caracteres e uma palavra-passe diferente da actual.</p>'+
    '<button type="submit" class="admin360-btn admin360-save">Guardar nova palavra-passe</button>'+
   '</form></section>'+renderAdmin360Security(data,insights);

 const summary=adminSummary(data,now);
 if(key==='overview'){
  return title('Visão geral','Empresas e licenças registadas no Pronto POS.')+
   '<section class="pronto-admin-stats" aria-label="Estatísticas administrativas">'+
   stats(summary.total,'Comerciantes registados')+stats(summary.activeBusinesses,'Empresas activas')+
   stats(summary.activeLicenses,'Licenças activas')+stats(summary.expiredLicenses+summary.cancelledLicenses,'Licenças vencidas ou canceladas')+
   stats(summary.branches,'Filiais')+stats(summary.operators,'Colaboradores activos')+'</section>'+
   '<section class="pronto-admin-grid"><article class="pronto-admin-panel"><h3>Estado das licenças</h3>'+
   '<div class="pronto-admin-status-grid"><p>Sem licença <strong>'+summary.unassignedLicenses+'</strong></p>'+
   '<p>Expiradas <strong>'+summary.expiredLicenses+'</strong></p><p>Canceladas <strong>'+summary.cancelledLicenses+'</strong></p></div></article>'+
   '<article class="pronto-admin-panel"><h3>Começar a utilizar</h3>'+
   '<p>1. Em Comerciantes, registe a mercearia. 2. Em Planos, crie um plano de teste. 3. Em Utilizadores, crie o proprietário com o email dele, copie a senha gerada e envie-a por mensagem privada. 4. Em Licenças, atribua o plano à mercearia. 5. O proprietário entra, define o PIN e começa a cadastrar produtos.</p>'+
   '<p class="pronto-admin-note">Não estão disponíveis operações de alteração ou acesso às vendas dos comerciantes neste painel.</p></article></section>';
 }
 if(key==='businesses'){
  const rows=data.businesses.filter(b=>matchAdminBusiness(b,query));
  return title('Comerciantes','Empresas registadas, sem exposição das vendas ou contas de caixa.')+
   '<section class="pronto-admin-panel"><h3>Lista de comerciantes <span class="pronto-admin-count">'+rows.length+'</span></h3>'+
   (rows.length?'<div class="pronto-admin-table-wrap"><table class="pronto-admin-table"><thead><tr><th>Empresa</th><th>Estado</th><th>Filiais</th><th>Colaboradores</th><th>Criada em</th></tr></thead><tbody>'+
   rows.map(b=>'<tr><td><strong>'+esc(b.name)+'</strong><small>'+esc(b.phone||b.address||'Sem contacto registado')+'</small></td><td>'+badge(b.status)+'</td><td>'+b.branches+'</td><td>'+b.operators+'</td><td>'+date(b.createdAt)+'</td></tr>').join('')+'</tbody></table></div>':
   empty('Nenhum comerciante encontrado',query?'Experimente outro nome, contacto ou código.':'Utilize o formulário «Registar comerciante» abaixo para criar a primeira loja.'))+
   '<p class="pronto-admin-note">'+esc(sub)+'</p></section>';
 }
 if(key==='members')return title('Utilizadores e perfis','Criar acessos com palavra-passe inicial para entregar directamente ao utilizador.');
 if(key==='licenses'){
  return title('Licenças e subscrições','Consulte as licenças e atribua ou renove planos através do formulário protegido.')+
   '<section class="pronto-admin-panel"><h3>Licenças por empresa</h3>'+
   (data.businesses.length?'<div class="pronto-admin-table-wrap"><table class="pronto-admin-table"><thead><tr><th>Empresa</th><th>Plano</th><th>Licença</th><th>Validade</th></tr></thead><tbody>'+
    data.businesses.map(b=>'<tr><td><strong>'+esc(b.name)+'</strong></td><td>'+esc(b.planName||'Não atribuído')+'</td><td>'+badge(licenseState(b,now))+'</td><td>'+date(b.expiresAt)+'</td></tr>').join('')+'</tbody></table></div>':
    empty('Ainda não existem licenças','Cadastre uma empresa e atribua-lhe um plano na fase de provisionamento.'))+
   '<p class="pronto-admin-note">'+esc(sub)+'</p></section>';
 }
 if(key==='plans'){
  return title('Planos comerciais','Consulte planos existentes ou crie um novo plano no formulário abaixo.')+
   '<section class="pronto-admin-panel"><h3>Planos disponíveis <span class="pronto-admin-count">'+data.plans.length+'</span></h3>'+
   (data.plans.length?'<div class="pronto-admin-table-wrap"><table class="pronto-admin-table"><thead><tr><th>Plano</th><th>Preço</th><th>Duração</th><th>Estado</th></tr></thead><tbody>'+
    data.plans.map(p=>'<tr><td><strong>'+esc(p.name)+'</strong></td><td>'+currency(p.priceCents)+'</td><td>'+p.durationDays+' dias</td><td>'+badge(p.active?'active':'suspended')+'</td></tr>').join('')+'</tbody></table></div>':
    empty('Nenhum plano configurado','Utilize o formulário abaixo para criar um plano comercial.'))+
   '<p class="pronto-admin-note">'+esc(sub)+'</p></section>';
 }
 return title('Segurança e preparação','Estado técnico da migração para operação comercial.')+
  '<section class="pronto-admin-panel"><h3>Protecção de acesso</h3>'+
  '<div class="pronto-admin-check"><strong>Identidade do Super Administrador</strong><span>Confirmada por autenticação e permissões do sistema</span></div>'+
  '<div class="pronto-admin-check"><strong>Leitura administrativa</strong><span>Empresas e contratos; sem acesso directo a vendas e caixas</span></div>'+
  '<div class="pronto-admin-check"><strong>Operações financeiras</strong><span>Bloqueadas nesta fase; devem ser transaccionais no servidor</span></div>'+
  '<div class="pronto-admin-check"><strong>Sessão</strong><span>As credenciais de sessão ficam apenas na memória desta página; actualizar a página exige novo login</span></div>'+
  '<div class="pronto-admin-check"><strong>Próxima fase</strong><span>Validar o fluxo completo com a primeira mercearia e respectivo proprietário</span></div></section>';
}
export function ubuntuAdminTabTitle(key){return tabs.find(([id])=>id===key)?.[1]||'Administração';}
