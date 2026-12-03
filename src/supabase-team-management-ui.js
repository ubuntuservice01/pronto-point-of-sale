// Owner-only employee management; PINs/passwords are never shown or changed here.
import {esc} from './supabase-shop-core.js';
import {prontoKPIGroup} from './ui/pronto-components.js';
const titles={manager:'Gerente',cashier:'Caixa / Vendedor',stock:'Stock',finance:'Financeiro',kitchen:'Cozinha',comanda:'Atendimento de mesas'};
const dayNames=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const validTime=s=>typeof s==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s);
export function normalizeStaffSnapshot(raw){
 if(!raw||!Array.isArray(raw.staff))throw Error('staff_snapshot_invalid');
 return {staff:raw.staff.filter(x=>x&&x.user_id&&titles[x.role]).map(x=>({
  id:String(x.user_id),name:String(x.name||''),email:String(x.email||''),
  role:x.role,active:x.active===true,joinedAt:x.joined_at,
  manualMode:['auto','allow','block'].includes(x.manual_mode)?x.manual_mode:'auto',
  scheduleEnabled:x.schedule_enabled===true,
  startTime:validTime(x.start_time)?x.start_time:'07:00',
  endTime:validTime(x.end_time)?x.end_time:'19:00',
  weekdays:Array.isArray(x.weekdays)?[...new Set(x.weekdays.filter(d=>Number.isInteger(d)&&d>=0&&d<=6))]:[0,1,2,3,4,5,6],
  branchIds:Array.isArray(x.branch_ids)?x.branch_ids.map(String):null,
  allowedNow:x.allowed_now===true
 }))};
}
export function renderStaffBranchChoices(branches,branchIds){
 const all=branchIds===null;
 const restricted=branchIds??[];
 return '<fieldset class="shop-staff-branches"><legend>Filiais permitidas</legend>'+
  '<label><input type="radio" name="branch_scope" value="all"'+(all?' checked':'')+'> Todas as filiais</label>'+
  '<label><input type="radio" name="branch_scope" value="selected"'+(!all?' checked':'')+'> Só as filiais seleccionadas</label>'+
  branches.map(branch=>'<label><input type="checkbox" name="staff_branch_id" value="'+esc(branch.id)+'"'+
   (restricted.includes(branch.id)?' checked':'')+'> '+esc(branch.name)+'</label>').join('')+
  (restricted.some(id=>!branches.some(b=>b.id===id))?
   '<p class="shop-help">Uma ou mais filiais atribuídas estão inactivas. Confirme a lista antes de guardar.</p>':'')+
  '</fieldset>';
}
export function readStaffBranchChoices(fields){
 if(fields.get('branch_scope')==='all')return null;
 const ids=fields.getAll('staff_branch_id');
 if(fields.get('branch_scope')!=='selected'||!ids.length)
  throw Error('Seleccione pelo menos uma filial ou escolha «Todas as filiais».');
 return ids;
}
export function staffOverview(staff){
 return {total:staff.length,active:staff.filter(p=>p.active).length,suspended:staff.filter(p=>!p.active).length,
  allowed:staff.filter(p=>p.active&&p.allowedNow).length,blocked:staff.filter(p=>p.active&&!p.allowedNow).length};
}
function staffHeading(person,branches){
 const tone=!person.active?'neutral':person.allowedNow?'success':'warning';
 const state=!person.active?'Conta suspensa':person.allowedNow?'Acesso permitido':'Acesso bloqueado';
 const branchIds=person.branchIds??null;
 const branchLabel=branchIds===null?'Todas as filiais':branchIds.map(id=>branches.find(b=>b.id===id)?.name||'Filial indisponível').join(', ')||'Nenhuma filial';
 return '<div class="pronto-staff-heading"><div><h4>'+esc(person.name||'Colaborador')+'</h4><p>'+esc(person.email)+'</p></div>'+
  '<span class="pronto-staff-state" data-tone="'+tone+'">'+state+'</span></div>'+
  '<dl class="pronto-staff-context"><div><dt>Função actual</dt><dd>'+esc(titles[person.role]||person.role)+'</dd></div>'+
  '<div><dt>Filiais atribuídas</dt><dd>'+esc(branchLabel)+'</dd></div>'+
  '<div><dt>Horário de acesso</dt><dd>'+esc(person.scheduleEnabled?person.startTime+' – '+person.endTime:'Sem horário configurado')+'</dd></div></dl>';
}
export function renderStaffManagement(snapshot,branches=[],allowKitchen=true){
 if(!snapshot)return '<p class="shop-help"></p>';
 const staff=snapshot.staff,summary=staffOverview(staff);
 return '<div class="shop-box pronto-staff-workspace"><h3>Colaboradores registados</h3>'+
  prontoKPIGroup({items:[['Colaboradores',summary.total],['Contas activas',summary.active,'success'],['Contas suspensas',summary.suspended],['Acesso permitido agora',summary.allowed,'success'],['Activos sem acesso agora',summary.blocked,'warning']]})+
  '<p class="shop-help">Acesso permitido indica autorização no servidor, não presença física ou início de turno.</p>'+
  '<p class="shop-help">Só o proprietário define o acesso individual. Horários seguem a hora de Moçambique. O bloqueio é aplicado no servidor, inclusive a sessões abertas. A autorização manual mantém-se até escolher «Usar horário». Suspensão da conta tem sempre prioridade.</p>'+
  (staff.length?'<div class="pronto-staff-list">'+staff.map(person=>
   '<article class="credit-debt-item pronto-staff-card">'+staffHeading(person,branches)+(person.active?'<button type="button" class="secondary" data-staff-personal-profile="'+esc(person.id)+'">Consultar perfil e contactos familiares</button>':'')+
   '<details class="pronto-staff-section"><summary>Função e filiais</summary>'+
   '<form class="shop-form" data-shop-form="staff_role_change">'+
   '<input type="hidden" name="user_id" value="'+esc(person.id)+'">'+
   '<label>Função<select name="role" required>'+
   Object.entries(titles).filter(([id])=>allowKitchen||!['kitchen','comanda'].includes(id)).map(([id,title])=>'<option value="'+id+'"'+(id===person.role?' selected':'')+'>'+
    esc(title)+'</option>').join('')+'</select></label>'+
   '<button type="submit">Guardar função</button></form>'+
   '<form class="shop-form" data-shop-form="staff_branches_change">'+
   '<input type="hidden" name="user_id" value="'+esc(person.id)+'">'+
   renderStaffBranchChoices(branches,person.branchIds??null)+
   '<button type="submit">Guardar filiais</button></form></details>'+
   '<div class="credit-debt-actions">'+
   (person.active?'<button type="button" data-staff-suspend="'+esc(person.id)+'">Suspender conta</button>':
    '<button type="button" data-staff-reactivate="'+esc(person.id)+'">Reactivar conta</button>')+
   '</div>'+
   '<details class="pronto-staff-section"><summary>Controlo remoto do acesso e horário</summary>'+
   '<p class="shop-help">Modo: '+esc(person.manualMode==='block'?'Bloqueado manualmente':person.manualMode==='allow'?'Autorizado manualmente':'Horário automático')+'.</p>'+
   '<div class="credit-debt-actions">'+
   '<button type="button" data-staff-access-mode="block" data-staff-user="'+esc(person.id)+'">Bloquear agora</button>'+
   '<button type="button" data-staff-access-mode="allow" data-staff-user="'+esc(person.id)+'">Autorizar agora</button>'+
   '<button type="button" data-staff-access-mode="auto" data-staff-user="'+esc(person.id)+'">Usar horário</button>'+
   '</div>'+
   '<form class="shop-form" data-shop-form="staff_access_schedule">'+
   '<input type="hidden" name="user_id" value="'+esc(person.id)+'">'+
   '<label><input type="checkbox" name="schedule_enabled"'+(person.scheduleEnabled?' checked':'')+'> Activar horário de acesso</label>'+
   '<label>Abre às<input type="time" name="start_time" value="'+esc(person.startTime)+'" required></label>'+
   '<label>Fecha às<input type="time" name="end_time" value="'+esc(person.endTime)+'" required></label>'+
   '<div><strong>Dias de trabalho (início do turno)</strong><div class="credit-debt-actions">'+
   dayNames.map((name,n)=>'<label><input type="checkbox" name="weekdays" value="'+n+'"'+(person.weekdays.includes(n)?' checked':'')+'> '+name+'</label>').join('')+
   '</div></div>'+
   '<button type="submit">Guardar horário</button>'+
   '<small>Turnos que passam da meia-noite também são permitidos. O horário só actua no modo automático.</small></form>'+
   '</details></article>').join('')+'</div>':
   '<p class="shop-help">Ainda não existem colaboradores associados. Utilize o formulário de criação de acesso acima.</p>')+
  '</div>';
}
