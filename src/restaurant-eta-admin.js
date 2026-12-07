import {esc} from './supabase-shop-core.js';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const number=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const sector=value=>['kitchen','bar'].includes(value);
const source=value=>value===null||['base','history','fallback','mixed'].includes(value);
const nullable=(value,valid)=>value===null||valid(value);
const time=value=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const reason=value=>value===null||typeof value==='string'&&value.length<=180;
const sectorNames={kitchen:'Cozinha',bar:'Bar'};
const sourceNames={base:'Tempo base do produto',history:'Mediana do histórico',fallback:'Tempo de referência do sector',mixed:'Tempos combinados'};
const clock=new Intl.DateTimeFormat('pt-MZ',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Maputo'});
const dayNames=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
const invalid=()=>{throw Error('restaurant_eta_response');};

export function normalizeEtaConfig(value){
 if(!value||!integer(value.capacity,0,32)||typeof value.enabled!=='boolean'||!Array.isArray(value.open_days)||
  !value.open_days.length||value.open_days.length>7||new Set(value.open_days).size!==value.open_days.length||
  !value.open_days.every(day=>integer(day,0,6))||!time(value.opens_at)||!time(value.closes_at)||
  !number(value.batch_units,0.001,1000)||!integer(value.extra_batch_percent,0,300)||
  !integer(value.history_min_samples,3,100)||!integer(value.history_days,1,90)||
  !integer(value.min_minutes,1,360)||!integer(value.max_minutes,value.min_minutes,720)||
  !integer(value.fallback_minutes,value.min_minutes,value.max_minutes)||!integer(value.overdue_minutes,1,60))invalid();
 return {capacity:value.capacity,enabled:value.enabled,open_days:[...value.open_days].sort((a,b)=>a-b),opens_at:value.opens_at,closes_at:value.closes_at,
  batch_units:value.batch_units,extra_batch_percent:value.extra_batch_percent,history_min_samples:value.history_min_samples,
  history_days:value.history_days,min_minutes:value.min_minutes,max_minutes:value.max_minutes,fallback_minutes:value.fallback_minutes,overdue_minutes:value.overdue_minutes};
}

// Deliberate allow-list: staff ETA is operational data, never an alternative
// channel for customer identities, prices, session credentials or queue details.
export function normalizeStaffEta(raw){
 if(!raw||raw.version!==1||!date(raw.generated_at)||!Array.isArray(raw.sectors)||raw.sectors.length>2||
  !Array.isArray(raw.items)||raw.items.length>10000||!Array.isArray(raw.products)||raw.products.length>2000)invalid();
 const seenSectors=new Set(),seenItems=new Set(),seenProducts=new Set();
 const sectors=raw.sectors.map(value=>{
  if(!sector(value.sector)||seenSectors.has(value.sector)||!integer(value.revision,0,Number.MAX_SAFE_INTEGER)||
   typeof value.configured!=='boolean'||typeof value.available!=='boolean'||!reason(value.reason))invalid();
  seenSectors.add(value.sector);
  return {sector:value.sector,revision:value.revision,configured:value.configured,...normalizeEtaConfig(value),available:value.available,reason:value.reason};
 });
 const items=raw.items.map(value=>{
  if(!uuid(value.item_id)||seenItems.has(value.item_id)||!uuid(value.tab_id)||!nullable(value.order_id,uuid)||
   !nullable(value.line_index,index=>integer(index,0,999))||!sector(value.sector)||!integer(value.priority,-10,10)||
   !integer(value.priority_revision,1,Number.MAX_SAFE_INTEGER)||typeof value.available!=='boolean'||!reason(value.reason)||
   !nullable(value.lower_minutes,v=>number(v,0,1e9))||!nullable(value.upper_minutes,v=>number(v,0,1e9))||
   !nullable(value.ready_at,date)||!date(value.updated_at)||!source(value.source)||
   !integer(value.sample_count,0,1e9)||!nullable(value.duration_minutes,v=>number(v,0,10080)))invalid();
  if(value.available&&(value.lower_minutes===null||value.upper_minutes===null||value.upper_minutes<value.lower_minutes||!value.ready_at))invalid();
  seenItems.add(value.item_id);
  return {item_id:value.item_id,tab_id:value.tab_id,order_id:value.order_id,line_index:value.line_index,sector:value.sector,
   priority:value.priority,priority_revision:value.priority_revision,available:value.available,reason:value.reason,
   lower_minutes:value.lower_minutes,upper_minutes:value.upper_minutes,ready_at:value.ready_at,updated_at:value.updated_at,
   source:value.source,sample_count:value.sample_count,duration_minutes:value.duration_minutes};
 });
 const products=raw.products.map(value=>{
  const key=value.product_id+':'+value.sector;
  if(!uuid(value.product_id)||!sector(value.sector)||seenProducts.has(key)||!source(value.source)||
   !integer(value.sample_count,0,1e9)||!nullable(value.base_minutes,v=>number(v,0,10080))||
   !nullable(value.estimated_minutes,v=>number(v,0,10080)))invalid();
  seenProducts.add(key);
  return {product_id:value.product_id,sector:value.sector,source:value.source,sample_count:value.sample_count,base_minutes:value.base_minutes,estimated_minutes:value.estimated_minutes};
 });
 return {version:1,generated_at:raw.generated_at,sectors,items,products};
}

export function mergeRestaurantEtaSnapshot(snapshot,eta){
 if(!snapshot)return snapshot;
 const byItem=new Map((eta?.items||[]).map(item=>[item.item_id,item]));
 const attach=(item,tabId)=>({...item,eta:byItem.get(item.id)?.tab_id===(tabId||item.tab_id)?{...byItem.get(item.id),checked_at:eta.generated_at}:null});
 return {...snapshot,eta_generated_at:eta?.generated_at||null,
  ...(Array.isArray(snapshot.tabs)?{tabs:snapshot.tabs.map(tab=>({...tab,items:tab.items.map(item=>attach(item,tab.id))}))}:{}),
  ...(Array.isArray(snapshot.orders)?{orders:snapshot.orders.map(item=>attach(item))}:{})};
}

export function etaUnavailableLabel(value){
 const labels={not_configured:'O responsável ainda não configurou a capacidade.',unconfigured:'O responsável ainda não configurou a capacidade.',
  disabled:'Sector temporariamente indisponível.',unavailable:'Sector temporariamente indisponível.',closed:'Sector fora do horário.',
  capacity_zero:'Sector sem postos disponíveis.',zero_capacity:'Sector sem postos disponíveis.',no_capacity:'Sector sem postos disponíveis.',
  no_base_time:'Sem tempo de referência disponível.',queue_limit:'Fila sem previsão disponível neste momento.'};
 return labels[value]||'Sem previsão de preparação disponível neste momento.';
}

export function renderRestaurantItemEta(item,{now=Date.now(),showSource=false}={}){
 const eta=item?.eta;
 let body='';
 if(eta&&['queued','preparing'].includes(item.kitchen_status)&&item.counter_status!=='cancelled'){
  const stamp=Date.parse(eta.updated_at),checked=Date.parse(eta.checked_at||eta.updated_at),stale=!Number.isFinite(checked)||now-checked>120000;
  if(stale)body='<strong data-eta-summary>Previsão sem actualização recente</strong><span data-eta-detail>Actualize a fila para consultar a estimativa.</span>';
  else if(eta.available&&number(eta.lower_minutes,0,1e9)&&number(eta.upper_minutes,eta.lower_minutes,1e9))
   body='<strong data-eta-summary>Preparação estimada: '+esc(Math.floor(eta.lower_minutes))+'–'+esc(Math.ceil(eta.upper_minutes))+' min</strong>'+
    '<span data-eta-detail>Intervalo na última actualização; sujeito ao andamento da fila.</span>';
  else body='<strong data-eta-summary>Sem previsão</strong><span data-eta-detail>'+esc(etaUnavailableLabel(eta.reason))+'</span>';
  if(Number.isFinite(checked))body+='<span>Actualizada às '+esc(clock.format(new Date(checked)))+' · Maputo</span>';
  if(showSource&&sourceNames[eta.source])body+='<span>'+esc(sourceNames[eta.source])+(eta.source==='history'?' · '+esc(eta.sample_count)+' preparações':'')+'</span>';
  if(eta.priority!==0)body+='<span>Prioridade '+esc(eta.priority)+(eta.priority>0?' · Antecipada':' · Adiada')+'</span>';
 }
 const checked=Date.parse(eta?.checked_at||eta?.updated_at);
 return '<div class="restaurant-item-eta" data-restaurant-item-eta="'+esc(item?.id)+'"'+(Number.isFinite(checked)?' data-eta-checked-at="'+checked+'"':'')+(showSource?' data-eta-source="true"':'')+(body?'':' hidden')+'>'+body+'</div>';
}

export function refreshRestaurantEtaAge(root,now=Date.now()){
 for(const node of root.querySelectorAll('[data-eta-checked-at]')){
  if(now-Number(node.dataset.etaCheckedAt)<=120000||node.hidden)continue;
  const summary=node.querySelector('[data-eta-summary]'),detail=node.querySelector('[data-eta-detail]');
  if(summary)summary.textContent='Previsão sem actualização recente';
  if(detail)detail.textContent='Actualize a fila para consultar a estimativa.';
 }
}

export function renderRestaurantEtaPriority(item,{role}={}){
 if(!['owner','manager'].includes(role))return '';
 const eta=item?.eta,allowed=item?.kitchen_status==='queued'&&item.counter_status!=='cancelled'&&eta&&integer(eta.priority_revision,1,Number.MAX_SAFE_INTEGER);
 const body=allowed?'<details><summary>Alterar prioridade da fila</summary><form class="shop-form" data-shop-form="restaurant_eta_priority">'+
  '<input type="hidden" name="item_id" value="'+esc(item.id)+'"><input type="hidden" name="revision" value="'+esc(eta.priority_revision)+'">'+
  '<label>Prioridade (maior número primeiro)<input name="priority" type="number" min="-10" max="10" step="1" value="'+esc(eta.priority)+'" required></label>'+
  '<label>Motivo da alteração<textarea name="reason" minlength="3" maxlength="180" required></textarea></label>'+
  '<button type="submit">Guardar prioridade</button></form></details>':'';
 return '<div data-restaurant-eta-priority="'+esc(item?.id)+'" data-eta-role="'+esc(role)+'" data-eta-revision="'+esc(allowed?eta.priority_revision:'')+'">'+body+'</div>';
}

export function restaurantPreparationOrder(a,b){
 const rank={queued:0,preparing:1,ready:2,cancelled:3};
 return (rank[a.kitchen_status]??4)-(rank[b.kitchen_status]??4)||
  (a.kitchen_status==='queued'?(b.eta?.priority??b.eta_priority??0)-(a.eta?.priority??a.eta_priority??0):0)||
  Date.parse(a.added_at)-Date.parse(b.added_at)||String(a.id).localeCompare(String(b.id));
}

const field=(label,name,value,attrs='')=>'<label>'+esc(label)+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+' required></label>';
const numeric=(label,name,value,min,max,step=1)=>field(label,name,value,'type="number" min="'+min+'" max="'+max+'" step="'+step+'"');

export function renderRestaurantEtaAdmin(eta,{role,busy=false,products=[]}={}){
 if(!['owner','manager'].includes(role))return '';
 const header='<section class="shop-box restaurant-eta-admin"><h3>Sectores e tempos de preparação</h3>';
 if(!eta)return header+'<p>Não foi possível consultar a capacidade. Actualize os dados para tentar novamente.</p></section>';
 const cards=eta.sectors.map(config=>{
  const disabled=busy?' disabled':'',title=sectorNames[config.sector];
  return '<details class="restaurant-eta-sector"><summary>'+title+' · '+(config.available?'Disponível':config.configured?'Sem previsão':'Por configurar')+'</summary>'+
   '<p>'+(!config.configured?'Confirme os valores propostos para activar a previsão deste sector.':config.available?esc(config.capacity)+' postos disponíveis.':esc(etaUnavailableLabel(config.reason)))+'</p>'+
   '<form class="shop-form" data-shop-form="restaurant_eta_configure"><fieldset'+disabled+'><legend>Capacidade e funcionamento de '+title.toLocaleLowerCase('pt')+'</legend>'+
   '<input type="hidden" name="sector" value="'+config.sector+'"><input type="hidden" name="revision" value="'+config.revision+'">'+
   numeric('Postos simultâneos','capacity',config.configured?config.capacity:config.sector==='kitchen'?2:1,0,32)+
   '<label class="restaurant-eta-check"><input type="checkbox" name="enabled"'+(config.enabled?' checked':'')+'> Sector disponível para previsão</label>'+
   '<p class="shop-help">Zero postos ou sector indisponível suspendem a previsão. Os artigos mantêm o estado indicado pela equipa.</p>'+
   '<fieldset class="restaurant-eta-days"><legend>Dias de funcionamento · Africa/Maputo</legend>'+dayNames.map((day,index)=>'<label><input type="checkbox" name="open_day" value="'+index+'"'+(config.open_days.includes(index)?' checked':'')+'> '+day+'</label>').join('')+'</fieldset>'+
   '<div class="shop-two">'+field('Abertura','opens_at',config.opens_at,'type="time"')+field('Fecho','closes_at',config.closes_at,'type="time"')+'</div>'+
   '<p class="shop-help">Horas iguais indicam funcionamento durante 24 horas nos dias seleccionados. Um fecho anterior à abertura termina no dia seguinte.</p>'+
   '<details><summary>Quantidade e ajuste pelos tempos reais</summary><div class="shop-form">'+
   numeric('Unidades preparadas por lote','batch_units',config.batch_units,0.001,1000,0.001)+
   numeric('Acréscimo de duração por lote adicional (%)','extra_batch_percent',config.extra_batch_percent,0,300)+
   '<p class="shop-help">Os tempos base dos produtos são definidos na ementa. O tamanho do lote usa a unidade de quantidade do artigo.</p>'+
   numeric('Preparações concluídas para usar o histórico','history_min_samples',config.history_min_samples,3,100)+
   numeric('Histórico recente (dias)','history_days',config.history_days,1,90)+
   numeric('Duração mínima (minutos)','min_minutes',config.min_minutes,1,360)+
   numeric('Duração máxima (minutos)','max_minutes',config.max_minutes,config.min_minutes,720)+
   numeric('Tempo de referência sem cadastro (minutos)','fallback_minutes',config.fallback_minutes,config.min_minutes,config.max_minutes)+
   numeric('Margem quando a preparação excede a previsão (minutos)','overdue_minutes',config.overdue_minutes,1,60)+
   '</div></details><label>Motivo da alteração<textarea name="reason" minlength="3" maxlength="180" required></textarea></label>'+
   '<button type="submit">Guardar configuração de '+title.toLocaleLowerCase('pt')+'</button></fieldset></form></details>';
 }).join('');
 const names=new Map(products.map(product=>[product.id,product.name]));
 const history=eta.products.length?'<details class="restaurant-eta-origins"><summary>Origem dos tempos por produto</summary><p class="shop-help">A mediana considera preparações válidas e concluídas. Cancelamentos não entram na amostra.</p><ul>'+eta.products.map(product=>'<li><strong>'+esc(names.get(product.product_id)||'Produto '+product.product_id.slice(0,8))+'</strong> · '+sectorNames[product.sector]+
  '<span>'+esc(sourceNames[product.source]||'Sem previsão')+' · '+esc(product.estimated_minutes??'—')+' min · '+esc(product.sample_count)+' preparações válidas</span>'+
  '<span>Tempo base: '+esc(product.base_minutes??'—')+' min</span></li>').join('')+'</ul></details>':'';
 return header+'<p>A previsão considera a fila confirmada, os postos simultâneos e os tempos reais disponíveis. A preparação e a entrega continuam a ser confirmadas pela equipa.</p>'+cards+history+'</section>';
}

const values=form=>{const data=new FormData(form);return {data,get:name=>String(data.get(name)??'').trim()};};
export function etaSettingsInput(form,eta){
 const {data,get}=values(form),current=eta?.sectors.find(config=>config.sector===get('sector'));
 if(!current||get('revision')!==String(current.revision))throw Error('A configuração mudou. Actualize os dados antes de guardar.');
 const why=get('reason');if(why.length<3||why.length>180)throw Error('Indique um motivo entre 3 e 180 caracteres.');
 const config={enabled:data.has('enabled'),open_days:data.getAll('open_day').map(Number),opens_at:get('opens_at'),closes_at:get('closes_at')};
 for(const key of ['capacity','batch_units','extra_batch_percent','history_min_samples','history_days','min_minutes','max_minutes','fallback_minutes','overdue_minutes']){
  const value=get(key).replace(',','.');if(!/^\d+(?:\.\d{1,3})?$/.test(value))throw Error('Verifique os valores de capacidade e duração.');config[key]=Number(value);
 }
 try{return {sector:current.sector,revision:current.revision,config:normalizeEtaConfig(config),reason:why};}
 catch{throw Error('Verifique os postos, dias, horários e limites de preparação.');}
}

export function etaPriorityInput(form,eta){
 const {get}=values(form),item=eta?.items.find(item=>item.item_id===get('item_id'));
 if(!item||get('revision')!==String(item.priority_revision))throw Error('A fila mudou. Actualize os dados antes de alterar a prioridade.');
 const value=get('priority'),why=get('reason');
 if(!/^-?\d{1,2}$/.test(value)||!integer(Number(value),-10,10))throw Error('Indique uma prioridade entre -10 e 10.');
 if(why.length<3||why.length>180)throw Error('Indique um motivo entre 3 e 180 caracteres.');
 return {itemId:item.item_id,revision:item.priority_revision,priority:Number(value),reason:why};
}
