// The registration label is kept on the trial. Bar and restaurant share one
// business type, permissions and billing model.
const sectors=[
 ['general','Loja','Loja / Comércio geral'],
 ['grocery','Mercearia'],['hardware','Ferragem'],['fashion','Roupa e calçado'],
 ['cosmetics','Cosméticos'],['other','Outro comércio','Outro negócio'],
 ['restaurant','Restaurante'],['bar','Bar'],['pharmacy','Farmácia']
];
export function establishmentType(value){
 const code=sectors.find(([id,title])=>value===id||value===title)?.[0];
 return code==='bar'?'restaurant':code||'other';
}
export function establishmentFields(admin=false){
 const value=([code,label])=>admin?code:label;
 const groups=[
  ['Loja','Produtos e stock',sectors.slice(0,6)],
  ['Restaurante e bar','Mesas e balcão',sectors.slice(6,8)],
  ['Farmácia','Medicamentos e lotes',sectors.slice(8)]
 ];
 return '<fieldset class="establishment"><legend>Tipo de estabelecimento</legend>'+
  '<div class="establishment-cards">'+groups.map(([title,hint,items],i)=>
   '<button type="button" data-establishment="'+value(items[0])+'" aria-pressed="'+(i===0)+'"><strong>'+title+'</strong><small>'+hint+'</small></button>'
  ).join('')+'</div><label>Actividade<select name="'+(admin?'business_type':'industry')+'" required>'+
  groups.map(([title,,items])=>'<optgroup label="'+title+'">'+items.map(item=>
   '<option value="'+value(item)+'">'+(item[2]||item[1])+'</option>').join('')+'</optgroup>').join('')+
  '</select></label></fieldset>';
}
export function bindEstablishment(root,signal){
 root.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-establishment]');
  if(!button)return;
  const select=button.closest('fieldset').querySelector('select');
  select.value=button.dataset.establishment;
  select.dispatchEvent(new Event('change',{bubbles:true}));
 },{signal});
 root.addEventListener('change',event=>{
  if(!event.target.matches?.('.establishment select'))return;
  const group=event.target.selectedOptions[0]?.parentElement;
  for(const b of event.target.closest('fieldset').querySelectorAll('[data-establishment]')){
   b.setAttribute('aria-pressed',String(b.dataset.establishment===group?.querySelector('option')?.value));
  }
 },{signal});
}
