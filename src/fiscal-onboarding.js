import {vatCatalogRate} from './central-vat.js';

export const fiscalRegimes=[
 ['vat_registered','Regime normal de IVA'],['small_taxpayer','Pequeno contribuinte'],
 ['exempt','Isento'],['not_registered','Não registado para IVA']
];

export function fiscalRegistrationFields(){
 return '<p>Confirme o regime da empresa com o contabilista. Pode concluir o registo e configurar a fiscalidade mais tarde.</p>'+
  '<label>Enquadramento fiscal<select name="tax_regime"><option value="">Ainda não sei · configurar mais tarde</option>'+
  fiscalRegimes.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+'</select></label>'+
  '<label hidden>Data de início das regras<input type="date" name="effective_from"></label>'+
  '<p data-regime-note hidden>As taxas seguem o catálogo central. Os preços finais incluem o IVA aplicável. A emissão de facturas exige autorização e uma série activa.</p>';
}

export function bindRegistrationSteps(form){
 const steps=[...form.querySelectorAll('[data-step]')],fields=form.elements;
 const back=form.querySelector('[data-previous]'),heading=form.querySelector('[data-progress]');
 const submit=form.querySelector('[type="submit"]'),finalText=submit.textContent;
 const error=form.querySelector('[role="alert"]');
 let index=0;
 const sync=()=>{
  const chosen=!!fields.tax_regime.value;
  fields.effective_from.required=chosen;
  fields.effective_from.closest('label').hidden=!chosen;
  form.querySelector('[data-regime-note]').hidden=!chosen;
  fields.confirm.setCustomValidity(fields.confirm.value===fields.password.value?'':'As palavras-passe não coincidem.');
 };
 const show=n=>{
  index=n;
  steps.forEach((el,i)=>el.hidden=i!==index);
  heading.textContent='Passo '+(index+1)+' de '+steps.length+' · '+steps[index].dataset.step;
  back.hidden=index===0;
  const last=index===steps.length-1;
  submit.textContent=last?(form.dataset.retried?'Repetir activação do negócio':finalText):'Continuar';
  if(last){
   const review=form.querySelector('[data-review]');
   review.replaceChildren();
   const date=fields.effective_from.value;
   for(const [label,value] of [['Proprietário',fields.owner_name.value],['Negócio',fields.business_name.value],
    ['NUIT',fields.nuit.value||'Por indicar'],['Sede',fields.address.value||'Por indicar'],
    ['Actividade',fields.industry.selectedOptions[0]?.textContent],['Regime',fields.tax_regime.selectedOptions[0].textContent],
    ['Início',fields.tax_regime.value&&date.split('-').reverse().join('/')]]){
    if(!value)continue;
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=label;dd.textContent=value;review.append(dt,dd);
   }
  }
  heading.focus();
 };
 fields.tax_regime.addEventListener('change',sync);
 back.onclick=()=>{if(!submit.disabled&&index){error.textContent='';show(index-1);}};
 form.noValidate=true;
 form.addEventListener('submit',event=>{
  event.preventDefault();
  if(submit.disabled){event.stopImmediatePropagation();return;}
  sync();
  error.textContent='';
  for(let i=0;i<=index;i++){
   const invalid=steps[i].querySelector('input:invalid,select:invalid');
   if(invalid){
    event.stopImmediatePropagation();show(i);invalid.reportValidity();return;
   }
  }
  if(index<steps.length-1){event.stopImmediatePropagation();show(index+1);}
 });
 sync();show(0);
}

// Only initialise an explicitly confirmed, newly created business. Never replay
// fiscal writes on account recovery, or substitute a tax regime when undecided.
export async function initialiseFiscalProfile(client,businessId,choice){
 const {nuit,tax_regime,effective_from}=choice;
 if(!nuit&&!tax_regime)return 'Configure o NUIT e o regime em Definições antes de emitir facturas.';
 try{
  if(nuit){
   const current=await client.documentSettings(businessId);
   if(current.nuit&&current.nuit!==nuit)throw Error('existing_nuit');
   if(!current.nuit)await client.saveDocumentSettings(businessId,{...current,nuit});
   if((await client.documentSettings(businessId)).nuit!==nuit)throw Error('nuit_unconfirmed');
  }
  if(!tax_regime)return 'NUIT confirmado. Escolha o regime em Definições → Fiscal e IVA.';
  if(!fiscalRegimes.some(([key])=>key===tax_regime)||!effective_from)throw Error('invalid_regime');
  const {settings,rules,catalog}=await client.fiscalSnapshot(businessId);
  if(settings||rules.length)throw Error('existing_configuration');
  await client.saveFiscalSettings(businessId,{tax_regime,effective_from,prices_include_vat:true,
   category_rules:[],default_rate_bps:vatCatalogRate(catalog,'standard',effective_from)});
  const saved=(await client.fiscalSnapshot(businessId)).settings;
  if(saved?.taxRegime!==tax_regime||saved.effectiveFrom!==effective_from)throw Error('regime_unconfirmed');
  return 'Regime confirmado. '+(nuit?'Consulte o processo em Autoridade Tributária.':'Complete o NUIT em Definições → Personalização.');
 }catch{
  return 'A configuração fiscal ficou por confirmar. Verifique Personalização e Fiscal e IVA nas Definições antes de vender.';
 }
}
