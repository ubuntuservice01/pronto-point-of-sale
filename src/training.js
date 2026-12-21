import {icon} from './icons.js';
import {esc} from './supabase-shop-core.js';
import {downloadDocumentPDF,textDocumentPDF} from './pronto-formal-pdf.js';
import {supportTopic} from './support-assistant.js';
import {answerFor,basketTotal,lessons,roles,sectors,trainingPath,trainingSector} from './training-model.js';

const money=n=>n.toLocaleString('pt-PT')+' MT';
const date=value=>new Date(value).toLocaleDateString('pt-PT',{timeZone:'Africa/Maputo'});
const button=(action,label,style='')=>'<button type="button" class="'+style+'" data-tr="'+action+'">'+label+'</button>';
const meter=(n,total)=>'<progress aria-label="Progresso do treinamento" max="'+total+'" value="'+n+'"></progress>';
const row=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>';
const status=text=>'<p role="status" class="tr-status">'+esc(text)+'</p>';
const validLessons=(list,path)=>Array.isArray(list)&&list.length===new Set(list).size&&list.every(id=>path.includes(id));

// Reuse the support instructions so guidance follows changes to the live UI.
const guides={
 start:['Antes de começar, confirme o nome da empresa e a filial. Em «Suporte», consulte «Manuais e informações». Ao sair do posto, bloqueie o ecrã.'],
 sale:[supportTopic('vender').text,supportTopic('pagamentos').text],
 cash:['caixa','fechar','turno'].map(key=>supportTopic(key).text),
 products:[supportTopic('produto').text],
 credit:[supportTopic('credito').text],
 inventory:[supportTopic('inventario').text,supportTopic('transferir').text],
 fiscal:['Localize a venda e confira a referência. A factura identifica os artigos e os valores. O recibo confirma quanto foi pago. Para reduzir uma factura, identifique o documento de origem antes de preparar a nota de crédito.'],
 reports:['Em «Relatórios», confirme a filial e o período. Some as vendas por meio de pagamento. Para conferir o dinheiro em caixa, separe as carteiras móveis e identifique as despesas pagas em numerário.'],
 tables:[supportTopic('mesas').text],
 kitchen:[supportTopic('cozinha').text],
 lots:[supportTopic('inventario').text,'Confira a data de validade de cada lote. Pela regra FEFO, entre os lotes válidos e disponíveis, escolha primeiro o que expira mais cedo.']
};
function quickGuide(key){
 const tips=guides[key];
 return tips?'<details class="tr-guide"><summary>Como fazer no Pronto POS</summary>'+
  tips.map(tip=>'<p>'+esc(tip)+'</p>').join('')+'</details>':'';
}

export function validateTraining(data,role,sector,team=false){
 const path=trainingPath(role,sector);
 if(!path.length||data?.role!==role||data.sector!==sector||!validLessons(data.completed,path)||
    (data.name!=null&&typeof data.name!=='string')||
    (data.completed_at!=null&&(!Number.isFinite(Date.parse(data.completed_at))||data.completed.length!==path.length))||
    (team&&(role!=='owner'||!Array.isArray(data.team)||!data.team.every(person=>
      typeof person?.name==='string'&&Object.hasOwn(roles,person.role)&&validLessons(person.completed,trainingPath(person.role,sector)))))||
    (!team&&data.team!=null))throw Error('training_invalid_progress');
 return data;
}

export function certificatePDF(record,grant){
 const sector=trainingSector(grant.businessType);
 validateTraining(record,grant.role,sector);
 if(!record.completed_at)throw Error('training_incomplete');
 const modules=trainingPath(grant.role,sector);
 const name=record.name?.trim()||grant.student?.trim()||roles[grant.role];
 return textDocumentPDF({
  title:'Certificado de conclusão',subtitle:'Pronto POS  /  Formação prática  /  Ubuntu Service, Lda.',
  paragraphs:[
   'A Ubuntu Service, Lda. certifica que',
   {text:name,bold:true},
   'concluiu o percurso de treinamento do Pronto POS e a respectiva avaliação prática em ambiente de simulação.',
   {table:{columns:['Formação','Registo de conclusão'],rows:[
    ['Estabelecimento',grant.name],['Área',sectors[sector]],['Perfil',roles[grant.role]],
    ['Exercícios concluídos',String(modules.length)+' de '+modules.length],['Data de conclusão',date(record.completed_at)]
   ]}},
   {text:'Conteúdos concluídos',bold:true},
   modules.map(id=>lessons[id].title).join(' · ')+'.',
   'Este certificado comprova a conclusão dos exercícios de utilização do Pronto POS.'
  ]
 });
}

function teamPanel(people,sector){
 const rows=people.map(person=>{
  const path=trainingPath(person.role,sector);
  const count=person.completed.length;
  const next=path.find(id=>!person.completed.includes(id));
  return '<li><span><strong>'+esc(person.name)+'</strong><small>'+roles[person.role]+'</small></span>'+
   '<span>'+count+' de '+path.length+meter(count,path.length)+'</span><span>'+
   (next?'<small>Próximo exercício</small>'+esc(lessons[next].title):'Concluído')+'</span></li>';
 });
 return '<h3>Progresso da equipa</h3>'+(rows.length?'<ul class="tr-roster">'+rows.join('')+'</ul>':
  '<p>Ainda não há colaboradores activos. Adicione a equipa em Colaboradores para acompanhar o progresso.</p>');
}

function basketHTML(step,counts){
 return '<div class="tr-basket">'+step.items.map(([name,price],i)=>
  '<div class="tr-item"><span><strong>'+esc(name)+'</strong><small>'+money(price)+' / un.</small></span>'+
  '<div class="tr-counter"><button type="button" data-minus="'+i+'" aria-label="Retirar '+esc(name)+'" '+(!counts[i]?'disabled':'')+'>−</button>'+
  '<output aria-label="Quantidade de '+esc(name)+'">'+counts[i]+'</output>'+
  '<button type="button" data-plus="'+i+'" aria-label="Adicionar '+esc(name)+'">+</button></div>'+
  '<strong class="tr-line">'+money(price*counts[i])+'</strong></div>'
 ).join('')+'<div class="tr-total"><span>Total</span><strong aria-live="polite">'+money(basketTotal(step.items,counts))+'</strong></div></div>';
}

export function mountTraining(dialog,{grant,progress,current}){
 const guest=!grant;
 const role=grant?.role||'owner';
 let sector=trainingSector(grant?.businessType),path=trainingPath(role,sector);
 let record=null,team=null,id=null,stepIndex=0,answers=[],counts=[];
 const completed=new Set(),waiting=new Map();
 let busy=false,failed=false,screen='home',mistakes=0;
 const next=()=>path.find(key=>!completed.has(key));
 const locked=key=>key===path.at(-1)&&path.slice(0,-1).some(k=>!completed.has(k));
 const track=()=>'<span class="tr-label">'+esc(sectors[sector])+' · '+(guest?'Visita guiada':roles[role])+'</span>';
 const action=(key,text)=>button(key,text+icon('forward'),'tr-primary');
 const notify=text=>{
  const target=dialog.querySelector('.tr-feedback');
  if(target)target.textContent=text;
 };
 const paint=html=>{
  dialog.innerHTML='<header class="tr-head"><div>'+icon('training')+'<strong>Treinamento</strong>'+
   '<span>Simulação · Sem efeito na loja</span></div>'+button('exit','Sair'+icon('close'),'tr-exit')+'</header>'+
   '<main class="tr-body" tabindex="-1">'+html+'</main>';
  const main=dialog.querySelector('main');
  if(busy){
   main.setAttribute('aria-busy','true');
   for(const control of main.querySelectorAll('button'))control.disabled=true;
  }
  main.focus({preventScroll:true});
 };
 const syncMessage=()=>{
  if(guest)return '';
  if(busy)return status('A confirmar o progresso…');
  if(!failed)return '';
  return '<div class="tr-warning" role="alert">Não foi possível confirmar o progresso. '+
   (waiting.size?'Os resultados por guardar ficam aqui até sair.':'Pode praticar e voltar a tentar.')+
   button('retry','Tentar novamente')+'</div>';
 };
 const home=()=>{
  screen='home';
  const pending=next();
  const count=path.filter(key=>completed.has(key)).length;
  const options=Object.entries(sectors).map(([value,label])=>'<option value="'+value+'" '+(value===sector?'selected':'')+'>'+label+'</option>').join('');
  const intro=guest?'<label>Tipo de estabelecimento<select data-tr-sector>'+options+'</select></label>'+
   '<p>Pratique com dados fictícios. Entre na sua conta para guardar o progresso e obter o certificado.</p>':
   '<strong>'+esc(grant.name)+'</strong><p>'+roles[role]+' · '+sectors[sector]+'</p>';
  const completion=record?.completed_at?button('certificate',icon('quotation')+'Descarregar certificado','tr-primary'):
    guest&&!pending?status('Percurso concluído nesta visita.'):'';
  const aside='<aside><h2>O meu percurso</h2>'+intro+'<div class="tr-progress"><span>'+count+' de '+path.length+
    ' concluídos</span><strong>'+Math.floor(count/path.length*100)+'%</strong></div>'+meter(count,path.length)+
    (pending?action('next',count?'Continuar':'Começar'):completion)+syncMessage()+
    (grant?.role==='owner'?button('team',icon('team')+'Progresso da equipa','tr-team-link'):'')+
    '<div class="tr-feedback" role="alert"></div></aside>';
  const list=path.map(key=>{
   const lesson=lessons[key],done=completed.has(key),unavailable=locked(key);
   const state=unavailable?'Complete os exercícios anteriores':waiting.has(key)?'Por guardar':done?'Concluído · Repetir':key===pending&&count?'Continuar':'Iniciar';
   return '<li><button type="button" data-lesson="'+key+'" '+(unavailable?'disabled':'')+'>'+
    icon(lesson.icon)+'<span><strong>'+lesson.title+'</strong><small>'+lesson.summary+'</small></span>'+
    '<span class="tr-state '+(done?'tr-done':'')+'">'+state+'</span>'+(unavailable?'':icon('forward'))+'</button></li>';
  }).join('');
  paint('<div class="tr-layout">'+aside+'<section><h3>Exercícios práticos</h3><ol class="tr-list">'+list+'</ol></section></div>');
 };
 const showTeam=()=>{
  screen='team';
  paint('<div class="tr-room">'+button('home',icon('back')+'O meu percurso','tr-back')+
   '<h2>'+esc(grant.name)+'</h2>'+syncMessage()+(team?teamPanel(team,sector):'')+'</div>');
 };
 const showStep=()=>{
  screen='step';
  const lesson=lessons[id],step=lesson.steps[stepIndex];
  counts=step.items?.map(()=>0)||[];
  const rows=step.rows?.length?'<dl class="tr-summary">'+step.rows.map(([k,v])=>row(k,v)).join('')+'</dl>':'';
  const controls=step.kind==='choice'?'<div class="tr-options">'+step.options.map(([value,label])=>
    '<button type="button" data-answer="'+value+'">'+esc(label)+icon('forward')+'</button>').join('')+'</div>':
    '<form class="tr-input">'+(step.kind==='basket'?basketHTML(step,counts):
     '<label>'+esc(step.label)+'<span><input name="value" inputmode="decimal" autocomplete="off" required maxlength="10" aria-describedby="tr-error"><b>'+step.unit+'</b></span></label>')+
    '<button class="tr-primary" type="submit">'+(step.kind==='basket'?'Confirmar artigos':'Confirmar resposta')+icon('forward')+'</button></form>';
  paint('<div class="tr-room">'+button('home',icon('back')+'Exercícios','tr-back')+
   '<div class="tr-steps">'+track()+'<span>Passo '+(stepIndex+1)+' de '+lesson.steps.length+'</span></div>'+
   '<h2>'+lesson.title+'</h2><div class="tr-work">'+(stepIndex?status('Resposta correcta.'):'')+
   '<h3>'+esc(step.prompt)+'</h3>'+rows+controls+'<div class="tr-feedback" id="tr-error" role="alert"></div></div>'+
   quickGuide(id)+'<p class="tr-safe">Dados fictícios. Este exercício não regista operações nem emite documentos fiscais.</p></div>');
 };
 const begin=key=>{
  if(!path.includes(key)||locked(key)||busy)return;
  id=key;stepIndex=0;answers=[];mistakes=0;showStep();
 };
 const finish=()=>{
  screen='finish';
  const pending=next();
  paint('<div class="tr-room">'+track()+'<h2>'+lessons[id].title+'</h2><div class="tr-work">'+
   '<h3>'+(pending?'Exercício concluído':'Percurso concluído')+'</h3>'+
   '<p>'+answers.length+' passos correctos'+(mistakes?' · Respostas corrigidas até concluir.': ' · À primeira tentativa.')+'</p>'+
   (id==='sale'?'<dl class="tr-summary">'+row('Total da venda simulada','75 MT')+row('Recebido','100 MT')+row('Troco','25 MT')+'</dl>':'')+
   syncMessage()+(guest?'<p>O progresso desta visita termina ao sair da simulação.</p>':record?.completed_at?
   button('certificate',icon('quotation')+'Descarregar certificado','tr-primary'):(!waiting.size&&!busy?status('Progresso guardado.') :''))+
   (pending&&!busy?action('next','Continuar · '+lessons[pending].title):'')+
   '<div class="tr-feedback" role="alert"></div></div>'+button('home',icon('back')+'O meu percurso','tr-back')+'</div>');
 };
 // A lost reply can be retried safely. The server verifies each step and
 // records a single completion; unfinished attempts never leave this dialog.
 const sync=async(roster=false)=>{
  if(!progress||busy||!current())return;
  busy=true;failed=false;
  const redraw=()=>{if(screen==='team')showTeam();else if(screen==='finish')finish();else home();};
  redraw();
  try{
   const requests=roster?[{team:true}]:waiting.size?[...waiting].map(([lesson,answers])=>({lesson,answers})):[{}];
   for(const request of requests){
    const result=validateTraining(await progress(request),role,sector,roster);
    if(!current())return;
    if(request.lesson&&!result.completed.includes(request.lesson))throw Error('training_unsaved');
    for(const key of result.completed){completed.add(key);waiting.delete(key);}
    if(roster)team=result.team;
    const {team:unused,...own}=result;
    record=own;
   }
  }catch{failed=true;}
  finally{busy=false;if(current())redraw();}
 };
 const check=value=>{
  if(busy||screen!=='step')return;
  const step=lessons[id].steps[stepIndex],answer=answerFor(step,value);
  if(answer!==step.answer){
   mistakes++;
   const input=dialog.querySelector('input');
   if(input){input.setAttribute('aria-invalid','true');input.select();}
   notify(answer===null?'Indique um número inteiro positivo, por exemplo 25.':'Tente novamente. '+step.hint);
   return;
  }
  answers.push(answer);
  if(++stepIndex<lessons[id].steps.length){showStep();return;}
  completed.add(id);
  screen='finish';
  if(!guest&&!record?.completed.includes(id)){
   waiting.set(id,answers);void sync();
  }else finish();
 };
 dialog.addEventListener('change',event=>{
  if(!guest||!event.target.matches('[data-tr-sector]'))return;
  sector=trainingSector(event.target.value);path=trainingPath(role,sector);home();
 });
 dialog.addEventListener('submit',event=>{
  event.preventDefault();
  if(!current()||!event.target.matches('.tr-input'))return;
  check(counts.length?counts.join(','):event.target.elements.value.value);
 });
 dialog.addEventListener('click',event=>{
  const el=event.target.closest('button');
  if(!el||el.disabled||!current())return;
  const {tr,answer,lesson,plus,minus}=el.dataset;
  if(tr==='exit'){dialog.close();return;}
  if(busy)return;
  if(tr==='home')home();
  else if(tr==='next')begin(next());
  else if(tr==='retry')void sync(screen==='team');
  else if(tr==='team'&&grant?.role==='owner'){screen='team';team=null;void sync(true);}
  else if(tr==='certificate'&&record?.completed_at){
   try{downloadDocumentPDF(certificatePDF(record,grant),'Pronto-POS-Certificado.pdf');}
   catch{notify('Não foi possível gerar o certificado. Volte a tentar.');}
  }
  else if(lesson)begin(lesson);
  else if(answer!==undefined)check(answer);
  else if(plus!==undefined||minus!==undefined){
   const index=Number(plus??minus),items=lessons[id].steps[stepIndex].items;
   counts[index]=Math.min(99,Math.max(0,counts[index]+(plus!==undefined?1:-1)));
   const item=el.closest('.tr-item');
   item.querySelector('output').textContent=counts[index];
   item.querySelector('[data-minus]').disabled=!counts[index];
   item.querySelector('.tr-line').textContent=money(items[index][1]*counts[index]);
   dialog.querySelector('.tr-total strong').textContent=money(basketTotal(items,counts));
   notify('');
  }
 });
 if(guest)home();else void sync();
}
