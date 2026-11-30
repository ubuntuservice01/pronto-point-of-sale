import {makeTextKeys,editTextField} from './pronto-text-keys.js';

const numericFields='input[type="number"],input[inputmode="numeric"],input[inputmode="decimal"],input[type="tel"]';
const textFields='textarea,input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="url"],input[type="password"]';
const unavailable='[inert],[hidden],dialog:not([open])';
const eligible=input=>input?.matches?.(numericFields+','+textFields)&&input.inputMode!=='none'&&!input.disabled&&!input.readOnly&&
 !input.closest(unavailable);

export function useNumberPad(win){
 const nav=win.navigator;
 return Boolean(win.prontoWindowsPrint||win.prontoCustomerDisplay)||
  nav.maxTouchPoints>0&&/Win/i.test(nav.userAgentData?.platform||nav.platform||'');
}

export function mountNumberPad({doc=document,win=window}={}){
 if(!useNumberPad(win))return;
 const pad=doc.createElement('div');
 pad.className='pronto-number-pad';
 pad.hidden=true;
 pad.setAttribute('role','group');
 pad.setAttribute('aria-label','Teclado numérico');
 pad.innerHTML='<div class="pronto-number-pad-header"><strong>Teclado numérico</strong>'+
  '<output hidden></output><button type="button" data-number-key="close" aria-label="Fechar teclado">×</button></div>'+
  '<div class="pronto-number-pad-grid">'+
  ['7','8','9','4','5','6','1','2','3','-','0','.', 'clear','backspace','done'].map(key=>{
   const titles={'.':',',clear:'Limpar',backspace:'⌫',done:'OK'};
   const labels={'-':'Menos','.':'Separador decimal',backspace:'Apagar último dígito',done:'Concluir introdução'};
   return '<button type="button" data-number-key="'+key+'"'+(labels[key]?' aria-label="'+labels[key]+'"':'')+'>'+
    (titles[key]||key)+'</button>';
  }).join('')+'</div>';
 const heading=pad.querySelector('strong');
 const numbers=pad.querySelector('.pronto-number-pad-grid');
 const textKeys=makeTextKeys(doc);
 pad.append(textKeys.element);
 let field=null,mode=null,initial='',draft='',replace=false,continued='',decimal=false,negative=false,textMode=false;

 const partial=pad.querySelector('output');
 const position=()=>{
  if(!field?.isConnected)return;
  const rectangle=field.getBoundingClientRect();
  const {offsetLeft=0,offsetTop=0,width=win.innerWidth,height=win.innerHeight}=win.visualViewport||{};
  const {width:padWidth,height:padHeight}=pad.getBoundingClientRect();
  const right=offsetLeft+width-8,bottom=offsetTop+height-8;
  let left=Math.min(Math.max(offsetLeft+8,rectangle.left),right-padWidth);
  let top=rectangle.bottom+8;
  if(top+padHeight>bottom){
   if(rectangle.top-padHeight-8>=offsetTop+8)top=rectangle.top-padHeight-8;
   else if(rectangle.right+8+padWidth<=right)left=rectangle.right+8;
   else if(rectangle.left-padWidth-8>=offsetLeft+8)left=rectangle.left-padWidth-8;
  }
  pad.style.left=Math.max(offsetLeft+8,left)+'px';
  pad.style.top=Math.max(offsetTop+8,Math.min(top,bottom-padHeight))+'px';
 };
 const close=({commit=true}={})=>{
  if(!field)return;
  const old=field,prior=initial,originalMode=mode;
  field=null;
  pad.hidden=true;pad.remove();
  if(originalMode===null)old.removeAttribute('inputmode');
  else old.setAttribute('inputmode',originalMode);
  if(commit&&old.isConnected&&!old.closest(unavailable)&&old.value!==prior){
   old.dispatchEvent(new win.Event('change',{bubbles:true}));
  }
 };
 const open=input=>{
  if(field===input){position();return;}
  if(!eligible(input))return;
  close();
  if(!input.isConnected)return;
  field=input;initial=draft=continued=input.value;replace=true;
  textMode=!input.matches(numericFields);
  pad.classList.toggle('pronto-text-pad',textMode);
  const title=textMode?'Teclado de texto':'Teclado numérico';
  pad.setAttribute('aria-label',title);heading.textContent=title;
  numbers.hidden=textMode;textKeys.element.hidden=!textMode;
  if(textMode)textKeys.reset(input.tagName==='TEXTAREA');
  mode=input.getAttribute('inputmode');
  partial.hidden=true;partial.textContent='';
  decimal=mode==='decimal'||input.type==='number'&&
   (input.step==='any'||input.step!==''&&Number(input.step)%1!==0||Number(input.min)%1!==0);
  negative=input.type==='number'&&(input.min===''||Number(input.min)<0);
  input.setAttribute('inputmode','none');
  pad.querySelector('[data-number-key="."]').disabled=!decimal;
  pad.querySelector('[data-number-key="-"]').disabled=!negative;
  const surface=input.closest('dialog[open],.pronto-pin-backdrop')||doc.body;
  surface.append(pad);pad.hidden=false;
  position();
 };

 pad.addEventListener('pointerdown',event=>event.preventDefault());
 pad.addEventListener('click',event=>{
  const key=event.target.closest('[data-number-key]')?.dataset.numberKey;
  if(!key||!field)return;
  if(key==='close'||key==='done'){close();return;}
  const input=field;
  if(textMode){
   const character=textKeys.key(key);
   if(character!==null&&editTextField(input,character))input.dispatchEvent(new win.Event('input',{bubbles:true}));
   return;
  }
  if(input.value!==continued){draft=input.value;replace=false;}
  const current=replace?'':draft;
  let next=current;
  if(key==='clear')next='';
  else if(key==='backspace')next=replace?draft.slice(0,-1):current.slice(0,-1);
  else if(key==='-'){
   if(!negative)return;
   next=current.startsWith('-')?current.slice(1):'-'+current;
  }else if(key==='.'){
   if(!decimal||/[.,]/.test(current))return;
   next=current+(current===''||current==='-'?'0.':'.');
  }else next=current+key;
  if(input.maxLength>=0&&next.length>input.maxLength)return;
  draft=next;replace=false;
  partial.hidden=input.type!=='number'||!(/\.$/.test(next)||next==='-');
  partial.textContent=partial.hidden?'':next.replace('.',',');
  const value=input.type==='number'?next.replace(',','.').replace(/\.$/,'').replace(/^[-]$/,''):next;
  if(input.value===value)return;
  input.value=value;continued=input.value;
  input.dispatchEvent(new win.Event('input',{bubbles:true}));
 });
 doc.addEventListener('pointerdown',event=>{
  if(pad.contains(event.target))return;
  const target=event.target.closest?.('label')?.control||event.target;
  if(target!==field&&eligible(target))open(target);
 },true);
 doc.addEventListener('focusin',event=>{
  if(!field||event.target===field)open(event.target);
 });
 doc.addEventListener('click',event=>{
  if(pad.contains(event.target)||event.target===field||field&&event.target.closest?.('label')?.control===field)return;
  const target=event.target;
  close();
  // A quantity change can replace the checkout. A stale button must not submit it.
  if(!target.isConnected){
   event.preventDefault();event.stopImmediatePropagation();return;
  }
  open(target.closest?.('label')?.control||target);
 },true);
 doc.addEventListener('submit',event=>{
  close();
  if(!event.target.isConnected){
   event.preventDefault();event.stopImmediatePropagation();
  }
 },true);
 doc.addEventListener('keydown',event=>{
  if(!field||event.key!=='Escape')return;
  event.preventDefault();event.stopPropagation();close();
 },true);
 doc.addEventListener('scroll',position,true);
 win.addEventListener('resize',position);
 win.visualViewport?.addEventListener('resize',position);
 new win.MutationObserver(()=>{
  if(field&&(!field.isConnected||field.disabled||field.readOnly||field.closest(unavailable)))close({commit:false});
 }).observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['inert','hidden','disabled','readonly','open']});
}
