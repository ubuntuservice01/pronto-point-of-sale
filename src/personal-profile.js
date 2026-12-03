import {normaliseProductPhoto,compressProductPhoto} from './product-photo.js';
import {esc} from './supabase-shop-core.js';
import {icon} from './icons.js';
export function normalizePersonalProfile(value={}){
 const phone=String(value.phone??'').trim(),address=String(value.address??'').trim();
 if(phone.length>32||!/^[+0-9 ()-]*$/.test(phone)||address.length>300)throw Error('profile_invalid');
 return {phone,address,avatar:normaliseProductPhoto(value.avatar)};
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
 '<p class="personal-profile-note">Estes dados são privados. Não alteram as permissões, a empresa nem o número de autenticação.</p><p data-profile-status role="status" aria-live="polite"></p></div>'+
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
   const value=normalizePersonalProfile({phone:form.elements.phone.value,address:form.elements.address.value,avatar});
   const result=await save(value);
   if(!current())return;
   close();onSaved(result);
  }catch{if(current())status.textContent='Não foi possível guardar. Confira os campos e a ligação à Internet.';}
  finally{saving=false;submit.disabled=processing;}
 });
 root.append(dialog);dialog.showModal();return dialog;
}
