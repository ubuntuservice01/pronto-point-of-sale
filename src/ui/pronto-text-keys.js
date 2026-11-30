const letters=['qwertyuiop','asdfghjklç','zxcvbnm'];
const accents=['áàâãéêíóôõ','úü','.,-?!'];
const symbols=['1234567890','@._-+/():','&!?#%=*[]','{};$^~|<>','\\`"\''];
const controls={
 shift:['⇧','Maiúsculas'],backspace:['⌫','Apagar último carácter'],space:['Espaço','Espaço'],
 newline:['↵','Nova linha'],done:['OK','Concluir introdução'],symbols:['123','Números e símbolos'],
 accents:['Áé','Letras com acento'],letters:['ABC','Voltar às letras']
};

export function makeTextKeys(doc){
 const element=doc.createElement('div');
 element.className='pronto-text-pad-keys';
 let layout='letters',uppercase=false,multiline=false;
 const row=keys=>{
  const container=doc.createElement('div');
  container.className='pronto-text-pad-row';
  for(const key of keys){
   const button=doc.createElement('button');
   const control=controls[key];
   button.type='button';button.dataset.numberKey=key;
   button.textContent=control?.[0]||key;
   if(control)button.setAttribute('aria-label',control[1]);
   if(key==='shift')button.setAttribute('aria-pressed',String(uppercase));
   container.append(button);
  }
  return container;
 };
 const render=()=>{
  const lines=layout==='letters'?letters:layout==='accents'?accents:symbols;
  const rows=lines.map((line,index)=>{
   const keys=[...(uppercase?line.toUpperCase():line)];
   if(index===lines.length-1&&layout!=='symbols')keys.unshift('shift');
   if(index===lines.length-1)keys.push('backspace');
   return row(keys);
  });
  rows.push(row([layout==='symbols'?'letters':'symbols',layout==='accents'?'letters':'accents',
   'space',...(multiline?['newline']:[]),'done']));
  element.replaceChildren(...rows);
 };
 return {
  element,
  reset(isMultiline){layout='letters';uppercase=false;multiline=isMultiline;render();},
  key(value){
   if(value==='shift'){uppercase=!uppercase;render();return null;}
   if(['symbols','accents','letters'].includes(value)){layout=value;render();return null;}
   if(value==='space')return ' ';
   if(value==='newline')return '\n';
   if(uppercase&&value!=='backspace'){uppercase=false;render();}
   return value;
  }
 };
}

export function editTextField(input,character){
 const previous=input.value;
 // Email inputs do not expose a selection range. They are edited from the end.
 const start=input.selectionStart??previous.length,end=input.selectionEnd??start;
 const remove=character==='backspace';
 const preceding=[...previous.slice(0,start)].at(-1)||'';
 const from=remove&&start===end?start-preceding.length:start;
 const insert=remove?'':character;
 const next=previous.slice(0,from)+insert+previous.slice(end);
 if(next===previous||input.maxLength>=0&&next.length>input.maxLength)return false;
 if(input.selectionStart===null)input.value=next;
 else input.setRangeText(insert,from,end,'end');
 return input.value!==previous;
}
