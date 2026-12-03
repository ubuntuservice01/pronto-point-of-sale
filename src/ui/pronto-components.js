// Reusable presentation primitives. No actions, data fetching or business rules.
// Text and attribute values are escaped. Slots named *HTML must be composed
// from trusted local renderers; never pass raw user or database text to them.
import {esc} from '../supabase-shop-core.js';
export {showInfoModal,showSuccessModal,showConfirmModal,showPromptModal,closeModal} from './pronto-modal.js';
const classes=s=>esc(String(s||''));
const headingTags=new Set(['h2','h3','h4']);
const variantNames=new Set(['primary','secondary','danger','quiet']);
const safeAttrs=/^(?:id|name|value|title|form|role|autocomplete|inputmode|min|max|step|minlength|maxlength|placeholder|pattern|type|data-[a-z][a-z0-9_-]*|aria-[a-z][a-z0-9_-]*)$/;
function attrs(values={}){
 return Object.entries(values).map(([key,value])=>{
  if(!safeAttrs.test(key)||['type'].includes(key))throw Error('pronto_component_attribute');
  return value===null||value===undefined?'':' '+key+'="'+esc(value)+'"';
 }).join('');
}
export function prontoCard({title='',description='',bodyHTML='',actionsHTML='',className='pronto-card',heading='h3',titleClass='',descriptionClass='shop-help',attributes={},alwaysDescription=false}={}){
 if(!headingTags.has(heading))throw Error('pronto_component_heading');
 const headingClass=titleClass||(className.split(/\s+/).includes('pronto-card')?'pronto-card-title':'');
 const headingHTML=title?'<'+heading+(headingClass?' class="'+classes(headingClass)+'"':'')+'>'+esc(title)+'</'+heading+'>':'';
 return '<section class="'+classes(className)+'"'+attrs(attributes)+'>'+headingHTML+
 (description||alwaysDescription?'<p class="'+classes(descriptionClass)+'">'+esc(description)+'</p>':'')+
 bodyHTML+(actionsHTML?'<div class="pronto-card-actions">'+actionsHTML+'</div>':'')+'</section>';
}
export function prontoButton({label='',type='button',variant='secondary',disabled=false,busy=false,attributes={},className='pronto-button'}={}){
 if(!['button','submit','reset'].includes(type)||!variantNames.has(variant))throw Error('pronto_component_button');
 return '<button type="'+type+'" class="'+classes(className)+'" data-variant="'+variant+'"'+attrs(attributes)+
 (disabled||busy?' disabled':'')+(busy?' aria-busy="true"':'')+'>'+esc(label)+'</button>';
}
export function prontoForm({bodyHTML='',actionsHTML='',className='pronto-form',attributes={}}={}){
 return '<form class="'+classes(className)+'"'+attrs(attributes)+'>'+bodyHTML+
 (actionsHTML?'<div class="pronto-form-actions">'+actionsHTML+'</div>':'')+'</form>';
}
export function prontoField({name,label,type='text',value='',required=false,disabled=false,attributes={}}={}){
 if(!['text','email','tel','number','date','search','password','url','time','month'].includes(type))throw Error('pronto_component_field');
 return '<label class="pronto-field">'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'"'+attrs(attributes)+(required?' required':'')+(disabled?' disabled':'')+'></label>';
}
// Report table: values are plain text; caller supplies existing formatted amounts.
// No implicit sorting, filtering, truncation or financial computation.
export function prontoTable({columns=[],rows=[],label='',className='pronto-table',wrapperClass='pronto-table-wrap',emptyText='Sem registos.',legacy=false}={}){
 if(!columns.length||rows.some(row=>!Array.isArray(row)||row.length!==columns.length))throw Error('pronto_component_table');
 return '<div class="'+classes(wrapperClass)+'"><table class="'+classes(className)+'"'+(label?' aria-label="'+esc(label)+'"':'')+'><thead><tr>'+
 columns.map(column=>'<th'+(legacy?'':' scope="col"')+'>'+esc(column)+'</th>').join('')+'</tr></thead><tbody>'+
 (rows.length?rows.map(row=>'<tr>'+row.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>').join(''):legacy?'':'<tr><td colspan="'+columns.length+'">'+esc(emptyText)+'</td></tr>')+'</tbody></table></div>';
}
export function prontoKPI({label='',value='—',tone='neutral',className='pronto-kpi'}={}){
 // dt/dd must be rendered inside a dl (prontoKPIGroup or an existing dl).
 return '<div class="'+classes(className)+'" data-tone="'+esc(tone)+'"><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>';
}
export function prontoKPIGroup({items=[],className='pronto-kpis',itemClass='pronto-kpi'}={}){
 return '<dl class="'+classes(className)+'">'+items.map(([label,value,tone='neutral'])=>prontoKPI({label,value,tone,className:itemClass})).join('')+'</dl>';
}
// Pronto Modal is the existing accessible dialog service, re-exported above.
// One dialog at a time, textContent only, cancel/Escape, focus restoration.
