import {esc} from './supabase-shop-core.js';
const money=cents=>(Number(cents||0)/100).toLocaleString('pt-MZ',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT';
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export function loyaltyFormData(form,action){
 const f=new FormData(form),get=k=>String(f.get(k)||'').trim();
 if(action==='reward_refresh')return {};
 if(['reward_approve','reward_reject','reward_fulfill'].includes(action)){
  if(!uuid.test(get('request_id')))throw Error('Actualize a lista de pedidos.');
  return {request_id:get('request_id')};
 }
 if(action==='campaign_create'){
  const kind=get('kind'),title=get('title'),rewardId=get('reward_id');
  const windowDays=Number(get('window_days')),inactive=Number(get('inactive_days')),visits=Number(get('min_visits'));
  if(!['winback','frequency','birthday'].includes(kind)||title.length<3||title.length>100||
   !uuid.test(rewardId)||!Number.isSafeInteger(windowDays)||windowDays<1||windowDays>365||
   (kind==='winback'&&(!Number.isSafeInteger(inactive)||inactive<1||inactive>365))||
   (kind==='frequency'&&(!Number.isSafeInteger(visits)||visits<2||visits>100)))
   throw Error('Informe um tipo, benefício não monetário e condições válidas.');
  return {kind,title,reward_id:rewardId,window_days:windowDays,
   ...(kind==='winback'?{inactive_days:inactive}:{}),
   ...(kind==='frequency'?{min_visits:visits}:{})};
 }
 if(action==='campaign_toggle'){
  if(!uuid.test(get('campaign_id')))throw Error('Actualize as campanhas antes de continuar.');
  return {campaign_id:get('campaign_id'),enabled:get('enabled')==='true'};
 }
 if(action==='configure')return {enabled:f.has('enabled')};
 if(action==='reward_financial_create'){
  const name=get('name'),description=get('description'),kind=get('kind'),points=Number(get('points_cost')),days=Number(get('valid_days'));
  const units=(value,max,allowZero=false)=>{
   if(!/^\d+(?:[.,]\d{1,2})?$/.test(value))throw Error('Informe um valor com até duas casas decimais.');
   const [whole,frac='']=value.replace(',','.').split('.');
   const n=Number(whole)*100+Number(frac.padEnd(2,'0'));
   if(!Number.isSafeInteger(n)||n<(allowZero?0:1)||n>max)throw Error('Valor fora do limite.');
   return n;
  };
  if(name.length<3||name.length>120||description.length>1000||!['fixed_discount','percent_discount','free_product'].includes(kind)||
    !Number.isSafeInteger(points)||points<1||points>1000000||!Number.isInteger(days)||days<1||days>365)
   throw Error('Informe nome, pontos e validade correctos.');
  const result={name,description,kind,points_cost:points,min_spend_cents:units(get('min_spend'),100000000,true),valid_days:days};
  if(kind==='fixed_discount')result.discount_cents=units(get('discount'),100000000);
  else if(kind==='percent_discount')result.discount_bps=units(get('discount'),10000);
  else {if(!uuid.test(get('product_id')))throw Error('Seleccione um produto desta filial.');result.product_id=get('product_id');}
  return result;
 }
 if(action==='reward_create'){
  const name=get('name'),description=get('description'),points=Number(get('points_cost'));
  if(name.length<3||name.length>120||description.length>1000||
   !Number.isSafeInteger(points)||points<1||points>1000000)
   throw Error('Informe nome, descrição e pontos válidos.');
  return {name,description,points_cost:points};
 }
 if(action==='reward_toggle'){
  if(!uuid.test(get('reward_id')))throw Error('Actualize o catálogo antes de continuar.');
  return {reward_id:get('reward_id'),enabled:get('enabled')==='true'};
 }
 if(action==='pause'){
  if(!uuid.test(get('rule_key'))||!Number.isInteger(Number(get('expected_version')))||Number(get('expected_version'))<1)
   throw Error('Actualize a regra antes de a suspender.');
  return {rule_key:get('rule_key'),expected_version:Number(get('expected_version'))};
 }
 if(action==='verify'){
  if(!uuid.test(get('session_id'))||!f.has('present'))throw Error('Seleccione uma sessão autorizada e confirme presencialmente a identidade.');
  return {session_id:get('session_id'),present:true};
 }
 if(action==='rule'){
  const kind=get('kind'),points=Number(get('points')),min=Number(get('min_spend')),
   visits=Number(get('visits_required')),window=Number(get('window_days')),priority=Number(get('priority'));
  if(!['visit','frequency','spend'].includes(kind)||!Number.isSafeInteger(points)||points<1||points>100000||
   !Number.isFinite(min)||min<0.01||min>1000000||Math.abs(Math.round(min*100)-min*100)>0.000001||
   !Number.isInteger(visits)||visits<1||visits>100||!Number.isInteger(window)||window<1||window>365||
   !Number.isInteger(priority)||priority<0||priority>1000||(kind==='visit'||kind==='spend')&&visits!==1||
   kind==='frequency'&&visits<2)throw Error('Verifique pontos, valor mínimo, número de visitas e validade.');
  return {kind,points,min_spend_cents:Math.round(min*100),visits_required:visits,window_days:window,priority};
 }
 throw Error('Operação inválida.');
}
export function renderRestaurantLoyaltyAdmin(snapshot,{role='owner',guestQueue=null}={}){
 if(!['owner','manager','cashier'].includes(role))return '';
 if(!snapshot)return '<section class="shop-box"><h3>Pronto Rewards</h3><p>Consulta de fidelização indisponível. A cobrança convencional continua disponível.</p></section>';
 const rules=Array.isArray(snapshot.rules)?snapshot.rules:[];
 const rewards=Array.isArray(snapshot.rewards)?snapshot.rewards:[];
 const campaigns=Array.isArray(snapshot.campaigns)?snapshot.campaigns:[];
 const pendingRewards=Array.isArray(snapshot.pendingRewards)?snapshot.pendingRewards:null;
 const awaitingDelivery=Array.isArray(snapshot.awaitingDelivery)?snapshot.awaitingDelivery:null;
 const sessions=(guestQueue?.sessions||[]).filter(s=>s.status==='authorized'&&uuid.test(s.id));
 const formStart=(action)=>'<form class="shop-form" data-shop-form="restaurant_loyalty" data-loyalty-action="'+action+'">';
 const points=Number.isSafeInteger(snapshot.points_issued)?snapshot.points_issued:0;
 const info='<p class="shop-help">Só contam visitas pagas com identidade validada presencialmente. O nome e o WhatsApp declarados no QR não são uma verificação. Uma mesa partilhada com vários clientes verificados não recebe pontos automaticamente.</p>';
 const ruleRows=rules.map(r=>'<tr><td>'+esc(r.kind==='frequency'?'Frequência':r.kind==='spend'?'Por consumo':'Por visita')+'</td><td>'+esc(r.kind==='spend'?'Por cada bloco completo de consumo':r.visits_required+' visita(s) em '+r.window_days+' dias')+'</td><td>'+esc(money(r.min_spend_cents))+'</td><td>'+esc(r.points)+'</td><td>v'+esc(r.version)+(r.enabled?' · Activa':' · Suspensa')+'</td><td>'+(['owner','manager'].includes(role)&&r.enabled?formStart('pause')+'<input type="hidden" name="rule_key" value="'+esc(r.rule_key)+'"><input type="hidden" name="expected_version" value="'+esc(r.version)+'"><button type="submit">Suspender</button></form>':'')+'</td></tr>').join('');
 const deliveryPanel=awaitingDelivery===null?'<p>Entrega dos benefícios ainda não consultada.</p>':
  awaitingDelivery.length===0?'<p>Sem benefícios por entregar.</p>':
  '<div class="restaurant-guest-queue">'+awaitingDelivery.map(r=>'<article class="restaurant-guest-session"><strong>'+esc(r.reward_name)+'</strong><p>Referência '+esc(r.session_reference)+' · '+esc(r.points_cost)+' pontos</p>'+
   formStart('reward_fulfill')+'<input type="hidden" name="request_id" value="'+esc(r.id)+'"><button type="submit">Confirmar benefício entregue</button></form></article>').join('')+'</div>';
 const requestPanel='<h4>Pedidos de recompensas</h4>'+formStart('reward_refresh')+'<button type="submit">Actualizar pedidos</button></form>'+
  (pendingRewards===null?'<p>Não foi possível consultar os pedidos. Actualize o painel.</p>':
   pendingRewards.length===0?'<p>Sem pedidos pendentes.</p>':
   '<div class="restaurant-guest-queue">'+pendingRewards.map(r=>'<article class="restaurant-guest-session"><strong>'+esc(r.reward_name)+'</strong><p>Referência '+esc(r.session_reference)+' · '+esc(r.points_cost)+' pontos</p>'+
    formStart('reward_approve')+'<input type="hidden" name="request_id" value="'+esc(r.id)+'"><button type="submit">Autorizar benefício</button></form>'+
    formStart('reward_reject')+'<input type="hidden" name="request_id" value="'+esc(r.id)+'"><button type="submit">Recusar pedido</button></form></article>').join('')+'</div>');
 const campaignKinds={winback:'Regresso após ausência',frequency:'Visitas frequentes',birthday:'Aniversário'};
 const campaignRows=campaigns.map(c=>'<tr><td>'+esc(c.title)+'</td><td>'+esc(campaignKinds[c.kind]||c.kind)+'</td>'+
  '<td>'+esc(c.reward_name)+'</td><td>'+esc(c.eligible_count)+' cliente(s)</td>'+
  '<td>'+esc(c.enabled?'Activa':'Desactivada')+'</td><td>'+
  (['owner','manager'].includes(role)?formStart('campaign_toggle')+
   '<input type="hidden" name="campaign_id" value="'+esc(c.id)+'">'+
   '<input type="hidden" name="enabled" value="'+(!c.enabled)+'">'+
   '<button type="submit">'+(c.enabled?'Desactivar':'Activar')+'</button></form>':'')+'</td></tr>').join('');
 const availableCampaignRewards=rewards.filter(r=>r.kind==='benefit'&&r.branch_id&&!campaigns.some(c=>c.reward_id===r.id));
 const campaignsPanel='<h4>Campanhas de fidelização personalizadas</h4>'+
  '<p class="shop-help">Campanhas não enviam SMS ou WhatsApp automaticamente. O cliente precisa de consentimento de marketing; aniversário exige consentimento separado. As ofertas só são resgatáveis por clientes elegíveis.</p>'+
  '<div style="overflow-x:auto"><table><thead><tr><th>Campanha</th><th>Tipo</th><th>Benefício</th><th>Elegíveis</th><th>Estado</th><th>Gestão</th></tr></thead><tbody>'+
  (campaignRows||'<tr><td colspan="6">Nenhuma campanha criada.</td></tr>')+'</tbody></table></div>'+
  (['owner','manager'].includes(role)?'<details><summary>Nova campanha (inactiva)</summary>'+formStart('campaign_create')+
   '<label>Nome<input name="title" minlength="3" maxlength="100" required></label>'+
   '<label>Tipo<select name="kind"><option value="winback">Regresso após ausência</option>'+
   '<option value="frequency">Visitas frequentes</option><option value="birthday">Aniversário</option></select></label>'+
   '<label>Benefício não monetário<select name="reward_id" required>'+
   availableCampaignRewards.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>').join('')+'</select></label>'+
   '<label>Dias sem visitar (regresso)<input type="number" name="inactive_days" min="1" max="365" value="30"></label>'+
   '<label>Número de visitas (frequência)<input type="number" name="min_visits" min="2" max="100" value="3"></label>'+
   '<label>Janela em dias<input type="number" name="window_days" min="1" max="365" value="30" required></label>'+
   '<button type="submit">Criar campanha desactivada</button></form></details>':'');
 const rewardRows=rewards.filter(r=>!r.kind||r.kind==='benefit').map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.points_cost)+' pontos</td><td>'+esc(r.enabled?'Disponível':'Inactivo')+'</td><td>'+(['owner','manager'].includes(role)?formStart('reward_toggle')+'<input type="hidden" name="reward_id" value="'+esc(r.id)+'"><input type="hidden" name="enabled" value="'+(!r.enabled)+'"><button type="submit">'+(r.enabled?'Desactivar':'Activar')+'</button></form>':'')+'</td></tr>').join('');
 const rewardsPanel='<h4>Benefícios não monetários</h4><div style="overflow-x:auto"><table><thead><tr><th>Benefício</th><th>Custo</th><th>Estado</th><th>Gestão</th></tr></thead><tbody>'+rewardRows+'</tbody></table></div>'+
  (['owner','manager'].includes(role)?'<details><summary>Criar benefício</summary>'+formStart('reward_create')+
   '<label>Nome<input name="name" maxlength="120" minlength="3" required></label>'+
   '<label>Descrição<input name="description" maxlength="1000"></label>'+
   '<label>Pontos necessários<input type="number" name="points_cost" min="1" max="1000000" required></label>'+
   '<button type="submit">Criar benefício (inactivo)</button></form></details>':'');
 const financialLabels={fixed_discount:'Desconto em meticais',percent_discount:'Desconto percentual',free_product:'Produto gratuito'};
 const products=Array.isArray(snapshot.financial_products)?snapshot.financial_products:[];
 const financialRows=rewards.filter(r=>Object.hasOwn(financialLabels,r.kind)).map(r=>{
  const value=r.kind==='fixed_discount'?money(r.discount_cents):r.kind==='percent_discount'?(Number(r.discount_bps)/100).toLocaleString('pt-MZ')+'%':(products.find(p=>p.id===r.product_id)?.name||r.product_id||'Produto');
  return '<tr><td>'+esc(r.name)+'</td><td>'+esc(financialLabels[r.kind])+'</td><td>'+esc(value)+'</td><td>'+esc(r.points_cost)+'</td><td>'+esc(money(r.min_spend_cents))+'</td><td>'+esc(r.ends_at?new Date(r.ends_at).toLocaleDateString('pt-MZ',{timeZone:'Africa/Maputo'}):'—')+'</td><td>Bloqueado para resgate</td></tr>';
 }).join('');
 const financialPanel=snapshot.financial_drafts_supported===true?'<h4>Recompensas financeiras · Configuração</h4><p class="shop-help">Rascunhos por filial. Não são resgatáveis, não alteram preços, stock, IVA ou pontos enquanto a integração fiscal estiver pendente. A validade começa no cadastro; até 500 produtos activos por filial são apresentados.</p>'+
 '<div style="overflow-x:auto"><table><thead><tr><th>Nome</th><th>Tipo</th><th>Valor</th><th>Pontos</th><th>Consumo mínimo</th><th>Validade</th><th>Estado</th></tr></thead><tbody>'+ (financialRows||'<tr><td colspan="7">Sem rascunhos.</td></tr>')+'</tbody></table></div>'+
 (['owner','manager'].includes(role)?Object.keys(financialLabels).map(kind=>'<details><summary>Criar rascunho: '+financialLabels[kind]+'</summary>'+formStart('reward_financial_create')+
 '<input type="hidden" name="kind" value="'+kind+'"><label>Nome<input name="name" maxlength="120" minlength="3" required></label>'+
 '<label>Descrição<input name="description" maxlength="1000"></label><label>Pontos<input name="points_cost" type="number" min="1" max="1000000" required></label>'+
 '<label>Consumo mínimo (MT)<input name="min_spend" type="number" min="0" max="1000000" step="0.01" value="0" required></label>'+
 '<label>Validade (dias)<input name="valid_days" type="number" min="1" max="365" value="30" required></label>'+
 (kind==='free_product'?'<label>Produto desta filial<select name="product_id" required><option value="">Seleccione</option>'+products.filter(p=>uuid.test(p.id)).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label>':
 '<label>'+financialLabels[kind]+'<input name="discount" type="number" min="0.01" max="'+(kind==='percent_discount'?'100':'1000000')+'" step="0.01" required></label>')+
 '<button type="submit">Guardar rascunho bloqueado</button></form></details>').join(''):''):'';
 const verify=!snapshot.enabled?'<p>Active primeiro o programa de fidelização para verificar clientes.</p>':sessions.length?formStart('verify')+'<h4>Validar cliente presencialmente</h4><label>Sessão autorizada<select name="session_id" required>'+sessions.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.table_name)+' · '+esc(s.reference)+'</option>').join('')+'</select></label><label><input type="checkbox" name="present" required> Comparei a referência no telemóvel e confirmei o contacto do cliente pessoalmente.</label><button type="submit">Confirmar identidade</button></form>':'<p>Sem sessões autorizadas nesta filial para verificação.</p>';
 const management=['owner','manager'].includes(role)?formStart('configure')+'<h4>Activação da fidelização</h4><label><input type="checkbox" name="enabled" '+(snapshot.enabled?'checked':'')+'> Programa de pontos activo nesta empresa</label><button type="submit">Guardar configuração</button></form>'+
  '<details><summary>Nova regra de fidelização</summary>'+formStart('rule')+
  '<label>Tipo<select name="kind"><option value="visit">Pontos por visita</option><option value="frequency">Desafio de frequência</option><option value="spend" selected>Pontos proporcionais por consumo</option></select></label>'+
  '<label>Consumo mínimo / valor de cada bloco (MT)<input name="min_spend" type="number" value="100" min="0.01" max="1000000" step="0.01" required></label>'+
  '<label>Visitas necessárias (1 para consumo proporcional)<input name="visits_required" type="number" value="1" min="1" max="100" required></label>'+
  '<label>Prazo em dias<input name="window_days" type="number" value="30" min="1" max="365" required></label>'+
  '<label>Pontos por visita ou por bloco completo<input name="points" type="number" value="1" min="1" max="100000" required></label>'+
  '<label>Prioridade<input name="priority" type="number" value="0" min="0" max="1000" required></label>'+
  '<button type="submit">Guardar nova regra</button></form></details>':'';
 return '<section class="shop-box" aria-labelledby="restaurant-loyalty-title"><h3 id="restaurant-loyalty-title">Pronto Rewards · Fidelização</h3>'+
 '<p><strong>'+esc(snapshot.enabled?'Programa activo':'Programa desactivado')+'</strong> · '+esc(snapshot.total_members)+' clientes verificados · '+esc(snapshot.total_visits)+' visitas associadas · '+esc(points)+' pontos líquidos</p>'+
 info+management+verify+requestPanel+deliveryPanel+rewardsPanel+financialPanel+campaignsPanel+
 '<h4>Regras em vigor ou cadastradas</h4><div style="overflow-x:auto"><table><thead><tr><th>Tipo</th><th>Condição</th><th>Consumo</th><th>Pontos</th><th>Versão</th><th>Gestão</th></tr></thead><tbody>'+ruleRows+'</tbody></table></div>'+
 '<p class="shop-help">Os benefícios monetários e produtos gratuitos continuam desactivados até à validação fiscal. A reserva de benefícios não monetários exige a confirmação do balcão.</p></section>';
}
