import {normaliseProductPhoto,compressProductPhoto} from './product-photo.js';
import {esc} from './supabase-shop-core.js';
import {icon} from './icons.js';
export const FAMILY_FIELDS=["family1_name","family1_relationship","family1_phone","family2_name","family2_relationship","family2_phone"];
export const PERSONAL_PROFILE_COLUMNS='phone,address,avatar,'+FAMILY_FIELDS.join(',');
const digits=s=>s.replace(/[^0-9]/g,'');
export function familyContactsComplete(value={}){
 return [1,2].every(i=>{
  const name=String(value['family'+i+'_name']||'').trim(),relation=String(value['family'+i+'_relationship']||'').trim(),phone=String(value['family'+i+'_phone']||'').trim();
  return name.length>=2&&name.length<=120&&relation.length>=2&&relation.length<=80&&phone.length<=32&&/^[+0-9 ()-]+$/.test(phone)&&digits(phone).length>=7&&digits(phone).length<=15;
 })&&digits(String(value.family1_phone||''))!==digits(String(value.family2_phone||''));
}
export function normalizePersonalProfile(value={},requireFamily=false){
 const phone=String(value.phone??'').trim(),address=String(value.address??'').trim();
 if(phone.length>32||!/^[+0-9 ()-]*$/.test(phone)||address.length>300)throw Error('profile_invalid');
 const contacts=Object.fromEntries(FAMILY_FIELDS.map(k=>[k,String(value[k]??'').trim()]));
 if(requireFamily&&!familyContactsComplete(contacts))throw Error('family_contacts_required');
 return {phone,address,avatar:normaliseProductPhoto(value.avatar),...contacts};
}
export function profileAvatar(profile){
 let src='';try{src=normaliseProductPhoto(profile?.avatar);}catch{}
 return src?'<img src="'+esc(src)+'" alt="" decoding="async">':icon('user');
}
// The dialog lives inside the merchant root so the existing PIN overlay makes it inert.
export function openPersonalProfile(root,{account,profile,save,allowed,onSaved,signal}){
 const old=root.querySelector('[data-personal-profile-dialog]');if(old)return old;
 const dialog=document.createElement('dialog');dialog.className='personal-profile-dialog';dialog.dataset.personalProfileDialog='';dialog.setAttribute('aria-labelledby','personal-profile-title');
 dialog.innerHTML='<form class="personal-profile-form"><header><div><h2 id="personal-profile-title">Meu perfil</h2><p>Dados pessoais da sua conta</p></div><button type="button" data-profile-close aria-label="Fechar">×</button></header>'+
 '<div class="personal-profile-body"><div class="personal-profile-picture"><span data-profile-preview>'+profileAvatar(profile)+'</span><div><label class="personal-profile-upload">Alterar fotografia<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><button type="button" data-profile-remove>Remover fotografia</button></div></div>'+
 '<label>E-mail da conta<input type="email" readonly value="'+esc(account.email)+'"></label>'+
 '<label>Número de celular<input name="phone" type="tel" autocomplete="tel" maxlength="32" value="'+esc(profile.phone)+'" placeholder="+258 84 000 0000"></label>'+
 '<label>Morada<textarea name="address" autocomplete="street-address" maxlength="300" rows="3" placeholder="Bairro, rua, cidade">'+esc(profile.address)+'</textarea></label>'+
 '<h3>Contactos familiares obrigatórios</h3><p class="personal-profile-note">Indique dois familiares com números diferentes, para contacto em caso de emergência. Informe-os de que forneceu os seus dados.</p>'+
 [1,2].map(i=>'<fieldset class="personal-family"><legend>Familiar '+i+' *</legend><label>Nome completo<input name="family'+i+'_name" maxlength="120" minlength="2" required value="'+esc(profile['family'+i+'_name'])+'"></label><label>Grau de parentesco<input name="family'+i+'_relationship" maxlength="80" minlength="2" required placeholder="Ex.: mãe, irmão" value="'+esc(profile['family'+i+'_relationship'])+'"></label><label>Telefone<input type="tel" name="family'+i+'_phone" maxlength="32" required value="'+esc(profile['family'+i+'_phone'])+'"></label></fieldset>').join('')+
 '<p class="personal-profile-note">O proprietário de uma empresa à qual está associado como colaborador activo pode consultar estes dados para fins de gestão e emergência. Não alteram as suas permissões nem o número de autenticação.</p><p data-profile-status role="status" aria-live="polite"></p></div>'+
 '<footer><button type="button" data-profile-close>Cancelar</button><button type="submit">Guardar alterações</button></footer></form>';
 const form=dialog.querySelector('form'),status=dialog.querySelector('[data-profile-status]'),submit=form.querySelector('[type=submit]');
 let avatar=profile.avatar,revision=0,saving=false,processing=false;
 const current=()=>dialog.isConnected&&!signal?.aborted&&allowed();
 const close=()=>{revision++;if(dialog.open)dialog.close();dialog.remove();signal?.removeEventListener('abort',close);};
 dialog.addEventListener('close',close,{once:true});signal?.addEventListener('abort',close,{once:true});
 dialog.querySelectorAll('[data-profile-close]').forEach(b=>b.addEventListener('click',close));
 const preview=()=>{dialog.querySelector('[data-profile-preview]').innerHTML=profileAvatar({avatar});};
 form.querySelector('[data-profile-remove]').addEventListener('click',()=>{revision++;processing=false;avatar='';form.elements.photo.value='';preview();submit.disabled=saving;});
 form.elements.photo.addEventListener('change',async()=>{
  const file=form.elements.photo.files?.[0];if(!file)return;
  const token=++revision;processing=true;submit.disabled=true;status.textContent='A preparar fotografia…';
  try{const photo=await compressProductPhoto(file);if(current()&&token===revision){avatar=photo;preview();status.textContent='';}}
  catch{if(current()&&token===revision)status.textContent='Não foi possível carregar esta fotografia.';}
  finally{if(token===revision){processing=false;submit.disabled=saving;}}
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();event.stopPropagation();
  if(saving||processing||!current())return;
  saving=true;submit.disabled=true;status.textContent='A guardar…';
  try{
   const contacts=Object.fromEntries(FAMILY_FIELDS.map(k=>[k,form.elements[k].value]));
   const value=normalizePersonalProfile({phone:form.elements.phone.value,address:form.elements.address.value,avatar,...contacts},true);
   const result=await save(value);
   if(!current())return;
   close();onSaved(result);
  }catch(error){if(current())status.textContent=error.message==='family_contacts_required'?'Preencha os dois contactos familiares com nomes, parentesco e números válidos e diferentes.':'Não foi possível guardar. Confira os campos e a ligação à Internet.';}
  finally{saving=false;submit.disabled=processing;}
 });
 root.append(dialog);dialog.showModal();return dialog;
}

export function openStaffPersonalProfile(root,{employee,profile,signal}){
 const dialog=document.createElement('dialog');
 dialog.className='personal-profile-dialog';dialog.dataset.personalProfileDialog='';dialog.setAttribute('aria-labelledby','staff-personal-profile-title');
 const field=(label,value)=>'<dt>'+esc(label)+'</dt><dd>'+esc(value||'Não preenchido')+'</dd>';
 dialog.innerHTML='<div class="personal-profile-form"><header><div><h2 id="staff-personal-profile-title">Perfil do colaborador</h2><p>'+esc(employee.name)+'</p></div><button type="button" data-profile-close aria-label="Fechar">×</button></header><div class="personal-profile-body">'+
 (profile?'<div class="personal-profile-picture"><span>'+profileAvatar(profile)+'</span><strong>'+esc(employee.name)+'</strong></div><dl>'+field('Celular',profile.phone)+field('Morada',profile.address)+'</dl>'+
 [1,2].map(i=>'<fieldset class="personal-family"><legend>Familiar '+i+'</legend><dl>'+field('Nome',profile['family'+i+'_name'])+field('Parentesco',profile['family'+i+'_relationship'])+field('Telefone',profile['family'+i+'_phone'])+'</dl></fieldset>').join('')+
 '<p class="personal-profile-note">'+(familyContactsComplete(profile)?'Contactos completos.':'Perfil com contactos familiares por completar.')+'</p>':'<p>O colaborador ainda não preencheu o perfil.</p>')+
 '</div><footer><button type="button" data-profile-close>Fechar</button></footer></div>';
 const close=()=>{if(dialog.open)dialog.close();dialog.remove();signal?.removeEventListener('abort',close);};
 dialog.addEventListener('close',close,{once:true});signal?.addEventListener('abort',close,{once:true});
 dialog.querySelectorAll('[data-profile-close]').forEach(b=>b.addEventListener('click',close));
 root.append(dialog);dialog.showModal();return dialog;
}
