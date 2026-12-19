import {businessPreset,presetCategories} from './business-presets.js';
import {cashDialog,saleMoney,saleHeader,saleProfileTools,saleCatalog,saleProduct,saleLine,salePanel} from './sale-workspace.js';
import {renderTaxAuthority} from './tax-authority.js';
import {renderRestaurantReportSlot} from './restaurant-reports-ui.js';
import {renderRestaurantEtaAdmin} from './restaurant-eta-admin.js';
import {renderRestaurantLoyaltyAdmin} from './restaurant-loyalty-admin.js';
import {renderMenuEditor} from './restaurant-menu.js';
import {prontoCard} from './ui/pronto-components.js';
import {renderHeaderAnnouncements} from './header-announcements.js';
import {profileAvatar,familyContactsComplete} from './personal-profile.js';
import {shopClockMarkup} from './ui/pronto-screen-view.js';
import {renderCustomerDisplaySettings} from './ui/pronto-customer-display.js';
import {saleReference} from './sale-reference.js';
import {cashNoticeLabels,cashNoticeText,canReceiveCashNotice,renderCashNoticeQueue} from './cash-notices-ui.js';
import {renderOperationsDashboard} from './operations-dashboard.js';
import {renderSaleReceiptSettings} from './sale-receipt-settings-ui.js';
import {renderShopBrand,shopAppearanceStyle} from './shop-appearance.js';
import {EMPTY_SALE_CATALOG,saleCatalogProducts} from './sale-catalog-preferences.js';
import {renderSaleCatalogFilters,renderSaleCatalogSettings} from './sale-catalog-ui.js';
import {canOpenShopView,defaultShopView,SHOP_NAVIGATION_ROLES,shopNavigation,shopNavigationChoices,groupShopNavigation} from './shop-navigation.js';
import {BUSINESS_MODULES,BUSINESS_MODULE_PRESETS,showBusinessMenuItem} from './business-modules.js';
import {renderRestaurantTabs,renderCounterQueue} from './restaurant-tabs-ui.js';
import {restaurantReadyOrders,restaurantOrderNoticeCount,restaurantServiceNoticeCount,restaurantServiceActiveRequests,restaurantServiceKindLabels} from './restaurant-service-notices.js';
import {renderStockUsage} from './stock-usage-ui.js';
import {renderRestockRequests,restockNoticeText} from './restock-requests-ui.js';
import {renderCounterShiftSummary} from './counter-shift-summary-ui.js';
import {renderShiftHandover} from './shift-handover-ui.js';
import {renderCashManagement,ownOpenSession} from './supabase-cash-ui.js';
import {esc,MONEY,UNIT_OPTIONS,PAYMENT_METHODS,cartTotal,toCents,allowsFractionalSale,saleQuantityLabel} from './supabase-shop-core.js';
import {renderCreditView,creditCheckoutFields} from './supabase-credit-ui.js';
import {renderFinanceView} from './supabase-finance-ui.js';
import {renderReturnView} from './supabase-returns-ui.js';
import {renderInventoryView,inventoryNotificationSummary,stockSummary} from './supabase-inventory-ui.js';
import {icon} from './icons.js';
import {renderFiscalSettings} from './supabase-fiscal-ui.js';
import {calculateFiscalSale} from './fiscal.js';
import {renderReportsView} from './supabase-reports-ui.js';
import {renderDocumentBrandingSettings} from './supabase-document-branding.js';
import {renderTransfersView,canReceiveTransfer,transferNoticeText} from './supabase-transfers-ui.js';
import {renderStaffManagement,renderStaffBranchChoices} from './supabase-team-management-ui.js';
import {renderSuspendedCash} from './supabase-staff-cash-ui.js';
import {renderAuditView} from './supabase-audit-ui.js';
import {renderMedicineFields,renderPharmacyCategory,businessTypeLabel} from './pharmacy.js';
import {maputoToday} from './pharmacy-batches.js';
import {renderPharmacyReviews} from './pharmacy-review-ui.js';
import {renderPharmacyTrace} from './pharmacy-trace-ui.js';
import {renderStockConferenceView} from './stock-conference-ui.js';
import {renderProntoAI} from './pronto-ai-ui.js';

const methodLabels={cash:'Dinheiro',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência',bank:'Banco',mixed:'Repartido'};
const paymentMethodButtons=(method,extraClass='',label='Forma de pagamento')=>
 '<div class="shop-methods'+(extraClass?' '+extraClass:'')+'" role="group" aria-label="'+esc(label)+'">'+
 [...PAYMENT_METHODS,'mixed'].map(m=>'<button type="button" data-shop-method="'+m+'" aria-pressed="'+(method===m)+'" class="'+(method===m?'selected':'')+'">'+methodLabels[m]+'</button>').join('')+'</div>';
const safeDate=value=>{
 const d=new Date(value);
 return Number.isFinite(d.getTime())?d.toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Africa/Maputo'}):'—';
};
const options=items=>items.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
const field=(name,label,value='',extra='')=>'<label>'+esc(label)+'<input name="'+esc(name)+'" value="'+esc(value)+'" '+extra+'></label>';
const section=(title,content,sub='')=>prontoCard({title,description:sub,bodyHTML:content,className:'shop-box'});
const cartRow=(item,products,valueModeProducts,compact)=>{
 const p=products.find(x=>x.id===item.productId);
 if(!p)return '<p class="shop-error">Produto indisponível. <button type="button" data-remove="'+esc(item.productId)+'">Remover</button></p>';
 const byValue=valueModeProducts.includes(p.id),amount=Math.round(p.priceCents*item.quantity);
 const controls=(byValue?'<label class="sale-value-label">Valor (MT)<input type="number" data-shop-cart-value="'+esc(p.id)+'" value="'+(amount/100).toFixed(2)+'" min="0.01" step="0.01" inputmode="decimal" aria-label="Valor para '+esc(p.name)+'"></label>':
  '<button type="button" data-qty="-1" data-id="'+esc(p.id)+'" aria-label="Reduzir quantidade">−</button>'+
  '<input type="number" data-cart-qty="'+esc(p.id)+'" value="'+esc(item.quantity)+'" min="'+(allowsFractionalSale(p)?'0.001':'1')+'" step="'+(allowsFractionalSale(p)?'0.001':'1')+'" aria-label="Quantidade de '+esc(p.name)+'"><button type="button" data-qty="1" data-id="'+esc(p.id)+'" aria-label="Aumentar quantidade">+</button>');
 if(!compact)return saleLine({product:p,amount,controls,byValue,quantityLabel:saleQuantityLabel(item.quantity,p.unit)});
 return '<div class="shop-cart-row"><div><strong>'+esc(p.name)+'</strong><small>'+esc(p.code)+' · '+MONEY(p.priceCents)+' / '+esc(p.unit)+'</small>'+
  '<button type="button" class="sale-value-toggle" data-shop-value-toggle="'+esc(p.id)+'" aria-pressed="'+byValue+'">'+(byValue?'⇄ Por quantidade':'⇄ Por valor (MT)')+'</button>'+
  (byValue?'<small class="sale-value-equivalent">'+esc(saleQuantityLabel(item.quantity,p.unit))+' · '+MONEY(amount)+'</small>':'<small class="shop-cart-line-total">Total do artigo: <strong>'+MONEY(amount)+'</strong></small>')+'</div>'+
  '<div class="shop-cart-qty">'+controls+
  '<button type="button" class="shop-clear-row" data-remove="'+esc(p.id)+'" aria-label="Remover produto">×</button></div></div>';
};
export function shopPaymentPanel({method,cart,products,discount='0',session,role='owner',credit=null,selectedCustomerId='',creditDue='',allowNoSession=false,valueModeProducts=[],pending=null,businessType,fiscal=null,compact=false,rxRequested=false,creditEnabled=true}){
 const needsRx=businessType==='pharmacy'&&cart.some(i=>products.some(p=>p.id===i.productId&&p.requiresPrescription));
 const rxLabel=needsRx?(rxRequested?'Verificar validação':'Pedir validação'):'';
 let subtotal=0,total=0,err='';
 try{({subtotal,total}=cartTotal(cart,products,toCents(discount)))}catch(e){err=e.message;}
 const fiscalTotals=(()=>{try{if(!fiscal?.settings)return null;const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());if(fiscal.settings.effectiveFrom&&today<fiscal.settings.effectiveFrom)return null;return calculateFiscalSale({settings:fiscal.settings,categoryRules:fiscal.rules||[],discountCents:toCents(discount),lines:cart.map(row=>({product:products.find(p=>p.id===row.productId),grossCents:Math.round(products.find(p=>p.id===row.productId).priceCents*row.quantity)}))});}catch{return null;}})();
 const creditCustomer=credit?.customers.find(c=>c.id===selectedCustomerId&&c.active);
 const outstanding=creditCustomer?credit.debts.filter(d=>d.customerId===creditCustomer.id&&d.balance>0)
  .reduce((sum,d)=>sum+d.balance,0):0;
 const available=creditCustomer?Math.max(0,creditCustomer.creditLimit-outstanding):0;
 const creditWarning=method==='credit'&&creditCustomer&&total>available?
  '<p class="shop-error" role="alert" data-credit-limit-warning>Não é possível registar esta dívida: crédito disponível de '+MONEY(available)+
  ' para uma venda de '+MONEY(total)+'. Peça ao proprietário ou gerente para actualizar o limite na opção Clientes.</p>':'';
 if(!err&&cart.some(row=>products.some(p=>p.id===row.productId&&p.availableStock<row.quantity)))err='stock_unavailable';
 const buttons=paymentMethodButtons(method);
 const amounts=method==='credit'?'<p class="shop-help">Venda a crédito: não recebe dinheiro neste momento; cria uma dívida e baixa o stock após confirmação.</p>':method==='mixed'?'<div class="shop-payment-grid">'+PAYMENT_METHODS.map(m=>
  field('pay_'+m,methodLabels[m]+' (MT)','0.00','type="number" min="0" step="0.01" inputmode="decimal"')).join('')+'</div>':
  '<p class="shop-help">Pagamento único: '+esc(methodLabels[method])+' · '+MONEY(total)+'.</p>';
 const pendingControls=pending?'<section class="shop-pending" aria-label="Venda por confirmar"><strong>Verificar estado da venda</strong>'+
   (businessType==='pharmacy'?'<p>Referência da venda: <strong>'+esc(pending.idempotency_key||'')+'</strong>. Caso tenha medicamentos sujeitos a receita, abra Receitas médicas numa conta de profissional habilitado para autorizar a dispensação. Depois utilize «Repetir o mesmo pedido».</p>':'')+
   '<p>Consulte o estado no sistema antes de cobrar novamente. Reenviar usa a mesma referência do pedido.</p>'+
   '<button type="button" data-shop-check-sale>Verificar estado</button><button type="button" data-shop-retry>Repetir o mesmo pedido</button>'+
   '<button type="button" data-shop-discard>Descartar pedido pendente</button></section>':'';
 const cash=method==='cash'||method==='mixed'?
  field('cash_received','Dinheiro recebido (MT)','','type="number" min="0" step="0.01" inputmode="decimal" placeholder="Introduza o valor entregue" autocomplete="off"'+(method==='cash'?' required':'')):'';
 const customerFields=creditCheckoutFields({credit,selected:selectedCustomerId,method,focused:!compact});
 const customerBlock=compact&&method!=='credit'?'<details class="shop-compact-customer"'+(selectedCustomerId?' open':'')+'><summary>Cliente'+(selectedCustomerId?' · '+esc(creditCustomer?.name||'Seleccionado'):' (opcional)')+'</summary>'+customerFields+'</details>':customerFields;
 const lines=cart.map(x=>cartRow(x,products,valueModeProducts,compact)).join('');
 const taxesHTML=(fiscalTotals&&fiscal?.settings?.taxRegime==='vat_registered'?'<div class="shop-totals"><span>Valor sem IVA</span><strong>'+MONEY(fiscalTotals.netCents)+'</strong></div><div class="shop-totals"><span>IVA</span><strong>'+MONEY(fiscalTotals.vatCents)+'</strong></div>':'');
 const paymentHTML='<h4>Forma de pagamento</h4>'+buttons+
  '<form id="shop-sale-form" data-shop-total-cents="'+total+'">'+(compact?'<div class="shop-compact-payment-fields">':'')+(compact?customerBlock:method==='credit'?customerFields.replace('id="shop-sale-customer"','id="shop-credit-customer"'):'')+amounts+cash+
  ((method==='cash'||method==='mixed')?'<div class="shop-change-preview" data-shop-change-preview data-state="waiting" role="status" aria-live="polite" aria-atomic="true">'+
   '<span class="shop-change-caption">Troco a entregar</span>'+
   '<strong data-shop-change-amount>—</strong>'+
   '<small data-shop-change-note>Introduza o valor recebido para calcular o troco.</small></div>':'')+
  (method==='credit'?'<label>Prazo de pagamento<input type="date" id="shop-credit-due" name="credit_due" min="'+esc(credit?.today||'')+'" value="'+esc(creditDue)+'" required></label>':'')+
  (method!=='credit'?'<label class="shop-confirm"><input type="checkbox" name="confirmed" value="yes"> Confirmei os pagamentos digitais na conta da loja, quando aplicável</label>':'')+
  (method==='credit'?'':'<p class="shop-help">Os pagamentos M-Pesa, e-Mola, transferência e Banco devem ser confirmados manualmente.</p>')+
  (creditEnabled&&!needsRx&&['owner','manager','cashier'].includes(role)?'<button type="button" class="shop-credit-toggle" data-shop-credit aria-pressed="'+(method==='credit')+'">'+(method==='credit'?'Voltar a pagamento imediato':'Vender a crédito')+'</button>':'')+
  (needsRx?'<p class="shop-help">Receita médica obrigatória. Confirme a validação profissional antes de receber o pagamento.</p>':'')+
  creditWarning+'<p id="shop-checkout-feedback" class="shop-error" role="alert" hidden></p>'+(compact?'</div>':'')+
  (compact?'':'<div class="sale-dialog-actions"><button type="button" data-sale-cancel>Voltar</button>')+
  '<button class="shop-submit" type="submit" '+(pending||(!session&&!allowNoSession)||!cart.length||err||(method==='credit'&&!credit)?'disabled':'')+'>'+(method==='credit'?'Registar dívida':'Concluir venda')+' · '+(compact?MONEY(total):saleMoney(total))+'</button>'+(compact?'':'</div>')+'</form>';
 const cashier=role==='cashier';
 if(!compact){
  const discountHTML='<label class="sale-discount"><span>Desconto</span><span><input type="number" name="discount" min="0" step="0.01" inputmode="decimal" aria-label="Desconto em meticais" value="'+esc(discount)+'"'+
   (cashier||pending||!cart.length?' disabled':'')+(cashier?' title="Desconto (requer gerente)"':'')+'> MT</span></label>';
  return salePanel({cart,cartHTML:lines,customerHTML:customerFields,discountHTML,taxesHTML,subtotal,total,
   blocked:!session&&!allowNoSession,hasError:!!err,pendingHTML:pendingControls,paymentHTML,rxLabel});
 }
 return '<div id="shop-checkout-panel" class="shop-checkout-compact">'+
  section('A sua venda · '+cart.length+' artigo(s)','<div class="shop-cart-list">'+(lines||'<p class="shop-help shop-cart-empty">Pesquise ou leia o código de um produto para iniciar a venda.</p>')+'</div>'+
  '<div class="shop-compact-subtotal"><div class="shop-totals"><span>Subtotal</span><strong>'+MONEY(subtotal)+'</strong></div>'+taxesHTML+
  field('discount',cashier?'Desconto (requer gerente)':'Desconto (MT)',discount,'type="number" min="0" step="0.01" inputmode="decimal"'+(cashier?' disabled':''))+'</div>'+
  '<div class="shop-totals shop-total"><span>Total</span><strong>'+MONEY(total)+'</strong></div>'+
  (err?'<p class="shop-error">Confira os artigos, as quantidades e o desconto no carrinho.</p>':'')+
  paymentHTML+pendingControls)+'</div>';
}

// Centralised, owner-only settings. Actions reuse the existing audited forms and routes.
export const OWNER_SETTINGS_TABS=Object.freeze([
 ['personalizacao','Personalização','Identidade e marca'],
 ['documentos','Documentos','PDF e Excel'],
 ['taloes','Talões e impressão','Papel, logótipo e rodapé'],
 ['ecra-cliente','Ecrã do cliente','Segundo monitor do caixa'],
 ['modulos','Módulos do negócio','Menu da equipa'],
 ['navegacao','Ecrã inicial e atalhos','Preferências por perfil'],
 ['catalogo','Catálogo de venda','Favoritos e categorias'],
 ['caixa','Caixa e pagamentos','Regras da filial'],
 ['fiscal','Fiscal e IVA','Enquadramento e taxas'],
 ['equipa','Equipa e acessos','Utilizadores'],
 ['filiais','Filiais','Estabelecimentos'],
 ['stock','Stock e alertas','Monitorização'],
 ['seguranca','Segurança e conta','PIN e sessões'],
 ['dados','Dados e backup','Histórico e exportações']
]);
function renderShopNavigationSettings({businessType,enabledModules,navigationPreferences,navigationRole}){
 const heading='<section class="shop-box"><h3>Ecrã inicial e atalhos por perfil</h3>'+
  '<p class="shop-help">Escolha a página que abre quando o colaborador entra no negócio e até três atalhos para o seu perfil. As escolhas aplicam-se a todas as filiais.</p>';
 if(!navigationPreferences){
  return heading+'<p role="status">Não foi possível carregar as preferências. Sincronize os dados e tente novamente.</p></section>';
 }
 const current=navigationPreferences.find(row=>row.role===navigationRole);
 const options=(choices,selected,placeholder)=>'<option value="">'+placeholder+'</option>'+
  choices.map(([view,label])=>'<option value="'+view+'"'+(view===selected?' selected':'')+'>'+
   esc(label+(showBusinessMenuItem(view,enabledModules)?'':' (oculto no menu)'))+'</option>').join('');
 const startChoices=shopNavigationChoices(navigationRole,businessType);
 const shortcutChoices=shopNavigationChoices(navigationRole,businessType,{shortcuts:true});
 return heading+'<form id="shop-navigation-form" class="shop-form">'+
  '<label>Perfil<select id="shop-navigation-role">'+SHOP_NAVIGATION_ROLES.map(([role,label])=>
   '<option value="'+role+'"'+(role===navigationRole?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+
  '<label>Ecrã inicial<select name="start_view">'+options(startChoices,current?.startView,'Ecrã padrão do perfil')+'</select></label>'+
  '<fieldset class="shop-shortcut-fields"><legend>Atalhos</legend>'+
  [0,1,2].map(index=>'<label>Atalho '+(index+1)+'<select name="shortcut_view">'+
   options(shortcutChoices,current?.shortcutViews[index],'Escolher um atalho')+'</select></label>').join('')+
  '</fieldset><p class="shop-help">Deixe os três atalhos vazios para usar os atalhos padrão. As opções ocultas em Módulos do negócio voltam a aparecer quando o módulo é mostrado.</p>'+
  '<button type="submit" class="shop-submit">Guardar preferências</button></form></section>';
}
export function renderOwnerSettings({selected='personalizacao',branding=null,logoUrl='',businessName='',businessType='general',email='',branchName='',cashState=null,staffManagement=null,branches=[],alertDays=30,pendingOffline=0,enabledModules,navigationPreferences,navigationRole='cashier',catalogSettings,receiptPreferences,fiscal=null}={}){
 const active=OWNER_SETTINGS_TABS.some(([key])=>key===selected)?selected:'personalizacao';
 const activeTab=OWNER_SETTINGS_TABS.find(([key])=>key===active);
 const choose=(key,label)=>'<button type="button" data-shop-settings-section="'+key+'">'+esc(label)+' →</button>';
 const linked=(title,description,target,label)=>showBusinessMenuItem(target,enabledModules)?'<div class="owner-settings-link"><div><strong>'+esc(title)+'</strong><p>'+esc(description)+'</p></div>'+
  '<button type="button" data-shop-view="'+target+'">'+esc(label)+' →</button></div>':'';
 const textLine=(label,value)=>'<div class="owner-settings-fact"><span>'+esc(label)+'</span><strong>'+esc(value||'—')+'</strong></div>';
 const tabButtons=OWNER_SETTINGS_TABS.map(([key,label,description])=>
  '<button type="button" role="tab" id="owner-settings-tab-'+key+'" aria-controls="owner-settings-panel" aria-selected="'+(active===key)+'" data-shop-settings-section="'+key+'" class="'+(active===key?'selected':'')+'">'+
  '<strong>'+esc(label)+'</strong><small>'+esc(description)+'</small></button>').join('');
 let body='';
 if(active==='personalizacao'){
  body='<div class="owner-settings-intro"><h3>Identidade do seu negócio</h3><p>Defina uma vez o nome, endereço, contacto, e-mail, logótipo e cores. A mesma identidade pode ser usada nos documentos e no ecrã da loja.</p></div>'+
   '<p class="shop-help">Actividade registada: <strong>'+esc(businessTypeLabel(businessType))+'</strong></p>'+
   renderDocumentBrandingSettings({branding,logoUrl,businessName})+
   '<div class="owner-settings-next">'+choose('documentos','Configuração dos documentos')+'</div>';
 }else if(active==='ecra-cliente'){
  body=renderCustomerDisplaySettings({businessName,logoUrl});
 }else if(active==='modulos'){
  const modules=BUSINESS_MODULES.filter(module=>businessType==='restaurant'||module.id!=='restaurant');
  const presets=BUSINESS_MODULE_PRESETS.filter(preset=>businessType==='restaurant'||preset.id!=='restaurant');
  body='<section class="shop-box"><h3>Personalizar o menu da equipa</h3>'+
   '<p class="shop-help">Estas opções aplicam-se a todas as filiais deste negócio. Cada colaborador vê as opções que o seu perfil permite. Os módulos disponíveis dependem da actividade registada.</p>'+
   (enabledModules===undefined?'<p role="status">Não foi possível carregar a configuração. Volte a abrir as definições quando tiver ligação.</p>':
    '<form id="shop-business-modules-form" class="shop-form">'+
    '<label class="owner-settings-days">Configuração inicial<select id="shop-business-module-preset">'+
    '<option value="">Escolher uma configuração inicial</option>'+presets.map(preset=>'<option value="'+preset.id+'">'+esc(preset.label)+'</option>').join('')+
    '</select></label><fieldset><legend>Módulos no menu</legend>'+
    modules.map(module=>'<label class="owner-module-option"><input type="checkbox" name="enabled_module" value="'+module.id+'"'+
     (enabledModules===null||enabledModules.includes(module.id)?' checked':'')+'><span><strong>'+esc(module.label)+
     '</strong><small>'+esc(module.description)+'</small></span></label>').join('')+
    '</fieldset><button type="submit" class="shop-submit">Guardar módulos</button></form>')+'</section>';
 }else if(active==='catalogo'){
  body=renderSaleCatalogSettings({...catalogSettings,branchName});
 }else if(active==='navegacao'){
  body=renderShopNavigationSettings({businessType,enabledModules,navigationPreferences,navigationRole});
 }else if(active==='taloes'){
  body=renderSaleReceiptSettings({receiptPreferences,branding,logoUrl,businessName,branchName});
 }else if(active==='documentos'){
  body='<section class="shop-box"><h3>Modelos, cabeçalhos e rodapés</h3>'+
   '<p class="shop-help">Os documentos usam a identidade guardada em Personalização. Os modelos disponíveis são Moderno, Clássico e Compacto, com logótipo, endereço, contactos, cores e mensagem de rodapé.</p>'+
   textLine('Modelo escolhido',({modern:'Moderno',classic:'Clássico',compact:'Compacto'})[branding?.template]||'Moderno')+
   textLine('Nome usado nos documentos',branding?.displayName||businessName)+
   '<div class="owner-settings-actions">'+choose('personalizacao','Alterar modelo e pré-visualizar')+'</div></section>'+
   '<section class="shop-box"><h3>Exportações</h3><p class="shop-help">Relatórios PDF (através de Imprimir/Guardar como PDF) e Excel aplicam os dados visuais do negócio. CSV é um formato simples de dados e não contém formatação nem logótipo.</p>'+
   linked('Relatórios e históricos','Escolha o mês, ano ou intervalo pretendido. Os registos existentes não são substituídos ao mudar de período.','reports','Abrir relatórios')+'</section>';
 }else if(active==='fiscal'){
  body=renderFiscalSettings({fiscal,role:'owner'});
 }else if(active==='caixa'){
  body='<section class="shop-box"><h3>Configuração do caixa</h3><p class="shop-help">Estas regras aplicam-se à filial '+esc(branchName||'seleccionada')+'. Outros operadores só podem gerir as sessões permitidas pelo seu perfil.</p>'+
   (cashState?.policy?'<form data-shop-form="cash_configure" class="shop-form">'+
    '<label><input type="checkbox" name="opening_required"'+(cashState.policy.openingRequired?' checked':'')+'> Exigir abertura de caixa antes das vendas</label>'+
    '<label><input type="checkbox" name="blind_close"'+(cashState.policy.blindClose?' checked':'')+'> Fecho cego: ocultar valor esperado antes da contagem</label>'+
    '<p class="shop-help">As vendas sem sessão, quando autorizadas, continuam no histórico; não são atribuídas a uma gaveta. Alterações ficam sujeitas às permissões de proprietário.</p>'+
    '<button type="submit" class="shop-submit">Guardar regras do caixa</button></form>':
    '<p class="shop-help">Não foi possível carregar as regras do caixa. Actualize os dados quando tiver ligação.</p>')+
   linked('Sessões e movimentos','Abertura, fecho, reforços, retiradas e supervisão de vendedores.','cash','Gerir caixa')+'</section>'+
   '<section class="shop-box"><h3>Meios de pagamento</h3><p class="shop-help">Dinheiro, M-Pesa, e-Mola, transferência e Banco são meios registados no POS. A confirmação dos pagamentos digitais e bancários é manual.</p></section>';
 }else if(active==='equipa'){
  const staff=staffManagement?.staff||[];
  body='<section class="shop-box"><h3>Colaboradores e permissões</h3>'+
   '<p class="shop-help">Apenas o proprietário pode criar, suspender ou configurar colaboradores e respectivos horários. O acesso é limitado às funções autorizadas para este negócio.</p>'+
   textLine('Colaboradores registados',String(staff.length))+
   textLine('Colaboradores activos',String(staff.filter(p=>p.active).length))+
   linked('Gestão da equipa','Criar acessos, definir funções, activar ou suspender contas, e programar horários.','team','Gerir colaboradores')+
   linked('Histórico de alterações','Consultar quem realizou as operações registadas no sistema.','audit','Ver auditoria')+'</section>';
 }else if(active==='filiais'){
  body='<section class="shop-box"><h3>Filiais e estabelecimentos</h3><p class="shop-help">Os produtos, caixas e registos respeitam a filial e as permissões do negócio. Escolha a filial na barra superior antes de alterar regras específicas do caixa.</p>'+
   textLine('Filiais disponíveis',String(branches.length))+
   linked('Gestão de filiais','Criar, renomear, activar ou desactivar uma filial sujeita às verificações do sistema.','branches','Gerir filiais')+
   linked('Transferências de stock','Movimentar produtos entre filiais com o procedimento de aceite.','transfers','Abrir transferências')+'</section>';
 }else if(active==='stock'){
  body='<section class="shop-box"><h3>Stock, validade e alertas</h3>'+
   '<p class="shop-help">Acompanhe stocks mínimos, artigos perto da validade e sugestões de reposição. O número de dias abaixo é um filtro deste navegador; não altera os lotes nem as regras de acesso.</p>'+
   '<label class="owner-settings-days">Avisar sobre validade nos próximos dias<select id="shop-alert-days">'+
   [7,15,30,60,90,180,365].map(days=>'<option value="'+days+'"'+(alertDays===days?' selected':'')+'>'+days+' dias</option>').join('')+
   '</select></label><p class="shop-help">A escolha é guardada neste dispositivo para este negócio.</p>'+
   linked('Alertas de inventário','Ver avisos e produtos que precisam de atenção.','alerts','Consultar alertas')+
   linked('Inventário','Contar, corrigir e acompanhar o stock e os lotes autorizados.','inventory','Gerir inventário')+
   linked('Lista de compras','Gerar sugestões e exportar para Excel.','shopping_list','Abrir lista de compras')+'</section>';
 }else if(active==='seguranca'){
  body='<section class="shop-box"><h3>Segurança da conta</h3>'+
   textLine('Conta de acesso',email)+textLine('Perfil','Proprietário')+
   '<p class="shop-help">O PIN de cinco dígitos protege a sessão neste dispositivo; não substitui a autenticação da conta. Nunca partilhe o seu PIN com colaboradores.</p>'+
   '<div class="owner-settings-actions"><button type="button" data-shop-pin-change>Alterar o meu PIN</button>'+
   '<button type="button" data-shop-pin-lock>Bloquear agora</button></div>'+
   linked('Auditoria e controlo','Ver operações, autorizações e alterações efectuadas no negócio.','audit','Abrir auditoria')+
   '<div class="owner-settings-actions"><button type="button" data-shop-logout class="owner-settings-danger">Terminar sessão</button></div></section>';
 }else if(active==='dados'){
  body='<section class="shop-box"><h3>Dados na nuvem e cópias de segurança</h3>'+
   '<p class="shop-help">As vendas confirmadas são registadas na base de dados do negócio, não apenas no telemóvel. A consulta do mês passado, do ano ou de outro período é feita pelos relatórios com filtros de datas.</p>'+
   linked('Histórico e exportação','Consultar períodos e exportar resumos para CSV, Excel ou PDF.','reports','Consultar relatórios')+
   linked('Rastreabilidade','Conferir operações e responsáveis através dos registos disponíveis.','audit','Ver auditoria')+
   '<div class="owner-settings-caution"><strong>Sobre o backup</strong><p>As cópias de segurança da infraestrutura são administradas pela equipa técnica. O proprietário não pode restaurar a base completa a partir desta página. A cópia externa independente e um ensaio de restauração ainda requerem validação; uma exportação Excel/CSV não é um backup integral.</p></div>'+
   (pendingOffline?'<p class="owner-settings-caution">Existem '+esc(String(pendingOffline))+' movimentos de caixa offline por sincronizar. Verifique-os antes de fechar o caixa.</p>':'')+'</section>';
 }
 return '<div class="owner-settings"><div class="owner-settings-heading"><span class="owner-settings-eyebrow">ADMINISTRAÇÃO DO NEGÓCIO</span><h2>Definições</h2>'+
  '<p>Um único lugar para configurar e controlar o seu estabelecimento.</p>'+
  '<dl class="pronto-settings-context"><div><dt>Negócio</dt><dd>'+esc(businessName||'Não indicado')+'</dd></div>'+
  '<div><dt>Filial actual</dt><dd>'+esc(branchName||'Não indicada')+'</dd></div>'+
  '<div><dt>Perfil de gestão</dt><dd>Proprietário</dd></div></dl></div>'+
  '<div class="owner-settings-layout"><nav class="owner-settings-tabs" role="tablist" aria-label="Secções das definições">'+tabButtons+'</nav>'+
  '<div class="owner-settings-body" id="owner-settings-panel" role="tabpanel" aria-labelledby="owner-settings-tab-'+active+'"><header class="pronto-settings-section-heading"><h3>'+esc(activeTab[1])+'</h3><p>'+esc(activeTab[2])+'</p></header>'+body+'</div></div></div>';
}

// Render only a small window of the matching catalog, not thousands of image
// elements and buttons. Search still considers the complete product collection.
export function renderShopProductResults(products=[],query='',{fast=false,cart=[],saleFilter='',catalogPreferences=EMPTY_SALE_CATALOG}={}){
 const matching=saleCatalogProducts(products,query,saleFilter,catalogPreferences);
 const favorites=new Set(catalogPreferences.favoriteProductIds);
 const visible=matching.slice(0,80);
 const cards=visible.map(p=>{
  const qty=cart.find(row=>row.productId===p.id)?.quantity||0;
  if(!fast)return saleProduct(p,qty,favorites.has(p.id));
  return '<article class="shop-product shop-product-fast">'+
   (p.photoPath?'<img class="shop-product-photo" data-shop-product-photo="'+esc(p.photoPath)+'" alt="Fotografia de '+esc(p.name)+'" loading="lazy">':
    '<span class="shop-cashier-product-placeholder" aria-hidden="true">▦</span>')+
   '<div class="shop-product-details"><small>'+esc(p.code)+' · '+esc(p.category)+'</small><strong>'+esc(p.name)+(favorites.has(p.id)?' <span class="shop-product-favorite" aria-label="Favorito">★</span>':'')+'</strong>'+
   '<span>'+MONEY(p.priceCents)+' / '+esc(p.unit)+'</span><small class="'+(p.stock<=p.minStock?'shop-low':'')+'">Disponível: '+esc(p.stock)+'</small></div>'+
   '<div class="shop-fast-product-actions">'+
    (qty>0?'<button type="button" data-shop-fast-minus="'+esc(p.id)+'" aria-label="Retirar uma unidade de '+esc(p.name)+'">−</button>'+
     '<span class="shop-fast-product-qty" aria-label="'+esc(qty)+' no carrinho">'+esc(qty)+'</span>':'')+
    '<button type="button" data-shop-add="'+esc(p.id)+'"'+(p.stock<=qty?' disabled':'')+' aria-label="Adicionar '+esc(p.name)+'">+</button></div></article>';
 }).join('');
 if(!products.length&&!fast)return '<div class="sale-empty" role="status">'+icon('products')+'<strong>O catálogo está vazio</strong><span>Os produtos desta filial vão aparecer aqui.</span></div>';
 if(!matching.length)return '<p class="shop-help" role="status">Não há produtos encontrados.</p>';
 return cards+(matching.length>80?'<p class="shop-help" role="status">A mostrar 80 de '+matching.length+' produtos. Pesquise pelo nome ou código para encontrar os restantes.</p>':'');
}

export function renderShopNotificationPanel({stock,transfers,restock,cash,shift,guests,orders,services,canViewAlerts}){
 const serviceItems=restaurantServiceActiveRequests(services).slice(0,3).map(item=>
  '<li class="shop-notification-item shop-notification-guest"><button type="button" data-service-notice="'+esc(item.id)+'">'+
  '<strong>'+esc(restaurantServiceKindLabels[item.kind]||'Solicitação de atendimento')+'</strong><span>'+esc(item.table_name)+' · '+
  (item.status==='acknowledged'?'Em atendimento':'A aguardar atendimento')+'</span></button></li>').join('');
 const guestItems=(guests?.sessions||[]).filter(item=>item.status==='pending').slice(0,3).map(item=>
  '<li class="shop-notification-item shop-notification-guest"><button type="button" data-guest-notice="'+esc(item.id)+'">'+
  '<strong>Cliente a aguardar autorização</strong><span>'+esc(item.table_name)+' · '+esc(item.reference)+'</span></button></li>').join('');
 const orderItems=(orders?.orders||[]).filter(item=>item.status==='pending').slice(0,3).map(item=>
  '<li class="shop-notification-item shop-notification-guest"><button type="button" data-order-notice="'+esc(item.id)+'">'+
  '<strong>Pedido digital recebido</strong><span>'+esc(item.table_name)+' · '+esc(item.reference)+'</span></button></li>').join('');
 const readyOrders=restaurantReadyOrders(orders);
 const readyItems=readyOrders.slice(0,3).map(item=>
  '<li class="shop-notification-item shop-notification-guest"><button type="button" data-order-notice="'+esc(item.id)+'">'+
  '<strong>Pedido pronto para entrega</strong><span>'+esc(item.table_name)+' · '+esc(item.reference)+'</span></button></li>').join('');
 const transferItems=(transfers?.items||[]).slice(0,3).map(item=>
  '<li class="shop-notification-item shop-notification-transfer">'+
  '<button type="button" data-incoming-transfer="'+esc(item.id)+'"><strong>Transferência à espera de recepção</strong>'+
  '<span>'+esc(transferNoticeText(item))+'</span></button></li>').join('');
 const restockItems=(restock?.items||[]).slice(0,3).map(item=>
  '<li class="shop-notification-item shop-notification-restock">'+
  '<button type="button" data-restock-notice="'+esc(item.id)+'"><strong>Pedido de reposição por decidir</strong>'+
  '<span>'+esc(restockNoticeText(item))+'</span></button></li>').join('');
 const cashQueues=[['cash',cash],['shift_handover',shift]];
 const cashItems=cashQueues.flatMap(([target,notices])=>{
  const labels=cashNoticeLabels[target];
  return (notices?.items||[]).slice(0,3).map(item=>
   '<li class="shop-notification-item shop-notification-cash">'+
   '<button type="button" '+labels.item+'="'+esc(item.id)+'"><strong>'+labels.notice+'</strong>'+
   '<span>'+esc(cashNoticeText(item))+'</span></button></li>');
 }).join('');
 const cashLinks=cashQueues.filter(([,notices])=>notices?.total>3).map(([target,notices])=>
  '<button type="button" '+cashNoticeLabels[target].all+' class="shop-notification-all">Ver '+
  cashNoticeLabels[target].list.toLowerCase()+' ('+notices.total+')</button>').join('');
 const stockItems=stock.items.slice(0,5).map(item=>
  '<li class="shop-notification-item shop-notification-'+item.kind+'"><strong>'+esc(item.title)+'</strong><span>'+esc(item.detail)+'</span></li>').join('');
 const total=stock.total+(transfers?.total||0)+(restock?.total||0)+(cash?.total||0)+(shift?.total||0)+(guests?.pending_count||0)+restaurantOrderNoticeCount(orders)+restaurantServiceNoticeCount(services);
 return '<div class="shop-notification-popover" id="shop-notification-panel" role="region" aria-label="Alertas da loja">'+
  '<div class="shop-notification-heading"><strong>Notificações</strong><small>'+total+' alerta(s)</small></div>'+
  (total?'<ul class="shop-notification-list">'+serviceItems+guestItems+orderItems+readyItems+cashItems+transferItems+restockItems+stockItems+'</ul>':
   '<p class="shop-notification-empty">Não existem alertas para esta filial neste momento.</p>')+
  (transfers?.total>3?'<button type="button" data-incoming-all class="shop-notification-all">Ver transferências a receber ('+
   transfers.total+')</button>':'')+
  (restock?.total>3?'<button type="button" data-restock-notice-all class="shop-notification-all">Ver reposições por decidir ('+
   restock.total+')</button>':'')+
  (guests?.pending_count>3?'<button type="button" data-guest-notice class="shop-notification-all">Ver autorizações de clientes ('+guests.pending_count+')</button>':'')+
  (orders?.pending_count>3?'<button type="button" data-order-notice class="shop-notification-all">Ver pedidos digitais ('+orders.pending_count+')</button>':'')+
  (readyOrders.length>3?'<button type="button" data-order-notice class="shop-notification-all">Ver pedidos prontos ('+readyOrders.length+')</button>':'')+
  (restaurantServiceNoticeCount(services)>3?'<button type="button" data-service-notice class="shop-notification-all">Ver chamadas e pedidos de conta ('+restaurantServiceNoticeCount(services)+')</button>':'')+
  cashLinks+(canViewAlerts?'<button type="button" data-shop-notifications-all class="shop-notification-all">Ver todos os alertas de stock'+
   (stock.total>5?' ('+stock.total+')':'')+'</button>':'')+'</div>';
}

export function renderRestaurantPremiumStatus(value){
 const labels={active:'Activo — ementa, QR e autorizações disponíveis',demo:'Demonstração — sem pedidos reais',inactive:'Não activo — contacte a Ubuntu Service para contratação',suspended:'Suspenso — contacte a Ubuntu Service',expired:'Expirado — contacte a Ubuntu Service para renovação'};
 const label=value?.eligible===true?labels[value.status]:'Consulta indisponível ou filial não elegível';
 return '<section class="shop-box"><h3>Restaurante Premium</h3><p class="shop-help">'+esc(label||'Estado indisponível')+'</p><p>O atendimento convencional continua disponível.</p></section>';
}
export function renderShopScreen({restaurantEta=null,serviceNotices=null,orderNotices=null,guestNotices=null,menuSnapshot=null,menuPhotos={},premiumStatus=null,loyaltySnapshot=null,hrEnabled=false,announcements=[],trialStatus=null,account,grants,grant,branches,branchId,data,cart,valueModeProducts=[],view,method,discount,query,feedback,pending,draftAvailable=false,credit=null,customerQuery='',debtFilter='open',selectedCustomerId='',creditDue='',finance=null,supplierId='',purchaseLines=1,pendingFinance=null,heldSales=[],returns=null,selectedReturnSaleId='',inventory=null,selectedProductId='',alertDays=30,inventoryQuery='',report=null,reportFrom='',reportTo='',reportScope='branch',branchManagement=null,transfers=null,transferNotices=null,transferNoticePage=null,selectedTransfer=null,restock=null,restockNotices=null,restockNoticePage=null,selectedRestock=null,stockUsage=null,stockUsageShift='',restaurant=null,restaurantSelection='',serviceMode='tables',rxRequested=false,transferLineCount=1,pendingTransfer=null,staffManagement=null,audit=null,auditSearch='',staffCash=null,pharmacy=null,pharmacyTrace=null,traceFrom='',traceTo='',stockConference=null,stockConferencePeriod='1',stockConferenceFrom='',stockConferenceTo='',counterSummary=null,counterSummaryFilters=null,operations=null,today='',cashState=null,shiftHandover=null,cashNoticeState=null,shiftNoticeState=null,pendingOffline=0,menuOpen=false,sidebarCollapsed=false,notificationsOpen=false,cashierMode=false,branding=null,logoUrl='',settingsSection='personalizacao',enabledModules,navigationPreferences,navigationRole,catalogPreferences,catalogDraft,favoriteSearch='',saleFilter='',receiptPreferences,fiscal=null,canGoBack=false,canGoForward=false,aiHistory=[],aiBusy=false,aiError=''}){
 const restaurantEnabled=grant.businessType==='restaurant'&&showBusinessMenuItem('restaurant',enabledModules);
 if(['restaurant','kitchen','counter','pharmacy','trace'].includes(view)&&
  (!canOpenShopView(view,grant.role,grant.businessType)||!showBusinessMenuItem(view,enabledModules)))view=grant.role==='stock'?defaultShopView(grant.role):'history';
 const products=data?.products||[];
 const session=cashState?ownOpenSession(cashState,account.userId):data?.sessions.find(s=>s.operatorId===account.userId)||null;
 const branch=branches.find(b=>b.id===branchId);
 const nav=shopNavigation(grant.role,grant.businessType,enabledModules);
 const canViewAlerts=nav.some(([key])=>key==='alerts');
 const stockNotifications=canViewAlerts?inventoryNotificationSummary(inventory,grant.businessType==='pharmacy'?90:alertDays,grant.businessType):{total:0,items:[]};
 const incomingNotices=canReceiveTransfer(grant.role)&&nav.some(([key])=>key==='transfers')?transferNotices:null;
 const canDecideRestock=canReceiveTransfer(grant.role)&&nav.some(([key])=>key==='restock');
 const pendingRestockNotices=canDecideRestock?restockNotices:null;
 const cashNotices=canReceiveCashNotice(grant.role)?cashNoticeState:null;
 const shiftNotices=canReceiveCashNotice(grant.role)?shiftNoticeState:null;
 const guestQueue=grant.businessType==='restaurant'&&['owner','manager','cashier'].includes(grant.role)&&nav.some(([key])=>['restaurant','counter'].includes(key))?guestNotices:null;
 const orderQueue=grant.businessType==='restaurant'&&['owner','manager','cashier'].includes(grant.role)&&nav.some(([key])=>['restaurant','counter'].includes(key))?orderNotices:null;
 const serviceQueue=grant.businessType==='restaurant'&&['owner','manager','cashier'].includes(grant.role)&&nav.some(([key])=>['restaurant','counter'].includes(key))?serviceNotices:null;
 const notificationCount=stockNotifications.total+(guestQueue?.pending_count||0)+restaurantOrderNoticeCount(orderQueue)+restaurantServiceNoticeCount(serviceQueue)+(incomingNotices?.total||0)+(pendingRestockNotices?.total||0)+
  (cashNotices?.head?.total||0)+(shiftNotices?.head?.total||0);
 const cashQueue=(target,state)=>state?'<div id="shop-'+target+'-notices">'+renderCashNoticeQueue({
  target,incoming:state.page||state.head,selected:state.selected,role:grant.role,userId:account.userId})+'</div>':'';
 const badgeText=count=>count>99?'99+':String(count);
 const alertLabel='Alertas'+(stockNotifications.total?' ('+stockNotifications.total+')':'');
 const badge=(count,attribute)=>'<span class="shop-alert-count" '+attribute+' aria-label="'+count+
  ' alerta(s)"'+(count?'':' hidden')+'>'+badgeText(count)+'</span>';
 const menuButton=([key,name])=>'<button type="button" data-shop-view="'+key+'" aria-label="'+esc(key==='alerts'?alertLabel:name)+'" title="'+esc(name)+'" '+(view===key?'aria-current="page"':'')+'><span class="shop-nav-icon" aria-hidden="true">'+icon(key)+'</span><span class="shop-nav-label">'+esc(name)+'</span>'+(key==='alerts'?badge(stockNotifications.total,'data-shop-alert-count'):key==='held'&&heldSales.length?'<span class="shop-held-menu-count">'+heldSales.length+'</span>':'')+'</button>';
 const menu=groupShopNavigation(nav).map(([label,items])=>'<div class="shop-nav-group" role="group" aria-label="'+esc(label)+'"><div class="shop-nav-group-title" aria-hidden="true">'+esc(label)+'</div>'+items.map(menuButton).join('')+'</div>').join('');
 const quickKeys=['sell','products','cash','reports','inventory','history','alerts','customers','team','purchases'];
 // Five mobile slots: two secondary actions, central primary sale, one secondary action, More.
 // Roles without sale permission keep four authorised shortcuts; no forbidden action is introduced.
 const allowedQuick=quickKeys.filter(key=>nav.some(item=>item[0]===key));
 const leading=['products','cash','history','inventory','alerts','customers','reports'].filter(key=>allowedQuick.includes(key)).slice(0,2);
 const trailing=['reports','history','inventory','alerts','customers','products','cash'].filter(key=>allowedQuick.includes(key)&&!leading.includes(key)).slice(0,1);
 const customKeys=(navigationPreferences?.find(row=>row.role===grant.role)?.shortcutViews||[])
  .filter(key=>key!=='sell'&&nav.some(([view])=>view===key));
 const canSell=allowedQuick.includes('sell');
 const mobileKeys=customKeys.length
  ?(canSell?[...customKeys.slice(0,2),'sell',...customKeys.slice(2)]:customKeys)
  :(canSell?[...leading,'sell',...trailing]:allowedQuick.slice(0,4));
 const mobileName=key=>({products:'Produtos',history:'Vendas',team:'Equipa',restaurant:'Mesas',
  counter:'Pedidos',stock_check:'Conferência',shopping_list:'Lista',restock:'Reposição',stock_usage:'Perdas',
  held:'Em espera',pharmacy:'Receitas',trace:'Rastreio',debts:'Dívidas'})[key]||nav.find(([view])=>view===key)?.[1];
 const shortcutIcon=key=>icon(['stock_check','restock','stock_usage','trace'].includes(key)?'inventory':key);
 const desktopShortcuts=customKeys.length?'<nav class="shop-desktop-shortcuts" aria-label="Atalhos do perfil">'+
  customKeys.map(key=>'<button type="button" data-shop-view="'+key+'"'+(view===key?' aria-current="page"':'')+'>'+
   shortcutIcon(key)+esc(nav.find(([id])=>id===key)[1])+'</button>').join('')+'</nav>':'';
 const bottomNav=mobileKeys.map(key=>{
  const name=esc(mobileName(key));
  return '<button type="button" data-shop-view="'+key+'"'+(key==='sell'?' class="shop-bottom-sell"':'')+
   (view===key?' aria-current="page"':'')+' aria-label="'+name+'"><span class="shop-bottom-icon" aria-hidden="true">'+
   shortcutIcon(key)+'</span><small>'+name+'</small></button>';
 }).join('');
 const notificationPopover=notificationsOpen?renderShopNotificationPanel({
  stock:stockNotifications,guests:guestQueue,orders:orderQueue,services:serviceQueue,transfers:incomingNotices,restock:pendingRestockNotices,cash:cashNotices?.head,shift:shiftNotices?.head,canViewAlerts}):'';
 const prodCards=view==='sell'?renderShopProductResults(products,query,{fast:cashierMode,cart,saleFilter,catalogPreferences}):'';
 const holdLabel=cart.length+' artigo'+(cart.length===1?'':'s');
 const holdEnabled=cart.length>0&&!pending;
 const selling=view==='sell';
 let body='',saleExtras='';
 if(view==='sell'){
  let shortcuts='';
  if(cashierMode){
   const cashierQty=cart.reduce((n,row)=>n+Number(row.quantity||0),0);
   let cashierTotal=null;
   try{cashierTotal=cartTotal(cart,products,toCents(discount)).total;}catch{/* Checkout retains its validation and error message. */}
   const cashierTotalLabel=cashierTotal===null?'—':MONEY(cashierTotal);
   shortcuts='<div class="shop-cashier-workspace">'+
   '<header class="shop-cashier-intro"><div><span>PRONTO POS · VENDA RÁPIDA</span><h2>Nova venda</h2>'+
   '<p>Leia o código ou toque num produto para adicionar.</p></div>'+
   '<div class="shop-cashier-cart-pill"><span>'+esc(cashierQty)+' artigo(s) · Total</span><strong>'+esc(cashierTotalLabel)+'</strong></div></header>'+
   '<div class="shop-cashier-quick-actions" role="group" aria-label="Acções rápidas do modo caixa">'+
    '<button type="button" class="shop-cashier-scan-primary" data-shop-scan aria-label="Abrir a câmara para ler códigos de barras e QR code">▣ Ler código</button>'+
    '<button type="button" data-shop-hold'+(holdEnabled?'':' disabled')+'>⏸ Em espera</button>'+
    '<button type="button" data-shop-held-tab>↩ Retomar ('+heldSales.length+')</button>'+
    '<button type="button" data-shop-go-checkout class="shop-cashier-charge"'+(cart.length?'':' disabled')+'>Cobrar · '+(cashierTotal===null?'Rever carrinho':esc(cashierTotalLabel))+'</button>'+
    '</div></div>';
  }
  // No duplicated checkout, held-cart or payment controls above the catalog.
  const lowStockNotice=products.some(p=>p.minStock>0&&p.stock<p.minStock)?
   '<section class="shop-box"><button type="button" data-shop-view="restock">Ver produtos abaixo do mínimo</button></section>':'';
  saleExtras=lowStockNotice+(cashierMode?'':'<section class="shop-box shop-held-in-sales"><div class="shop-held-heading"><h3>Vendas em espera <span>'+heldSales.length+'</span></h3>'+
   '<button type="button" data-shop-held-tab>Ver todas</button></div>'+
   (heldSales.length?heldSales.slice(0,3).map(h=>'<div class="shop-held-mini-item"><div><strong>'+
     esc(h.cart.map(i=>products.find(p=>p.id===i.productId)?.name||'Artigo').join(', '))+
     '</strong><small>'+esc(h.cart.length)+' artigo(s) · '+esc(safeDate(h.createdAt))+'</small></div>'+
     '<button type="button" data-shop-hold-resume="'+esc(h.id)+'">Retomar</button></div>').join(''):
     '<p class="shop-help">Ainda não há vendas suspensas. Pode guardar o carrinho para atender outro cliente.</p>')+
   '</section>');
  const catalog=cashierMode?
   '<section class="shop-box"><h3>Produtos</h3><div class="shop-search"><label for="shop-search">Pesquisar por nome ou código</label>'+
   '<div class="shop-search-control"><input id="shop-search" type="search" value="'+esc(query)+'" autocomplete="off" placeholder="Nome, código ou referência"></div></div>'+
   renderSaleCatalogFilters(products,catalogPreferences,saleFilter)+'<div id="shop-product-results" class="shop-products">'+prodCards+'</div></section>':
   saleCatalog({products,query,pharmacy:grant.businessType==='pharmacy',filter:saleFilter,preferences:catalogPreferences,cards:prodCards,canCreate:nav.some(([key])=>key==='products')});
  body=shortcuts+'<div class="shop-sales-grid">'+catalog+
   shopPaymentPanel({method,cart,products,discount,session,role:grant.role,credit,selectedCustomerId,creditDue,valueModeProducts,pending,rxRequested,creditEnabled:showBusinessMenuItem('customers',enabledModules),businessType:grant.businessType,allowNoSession:cashState?.policy.openingRequired===false,fiscal,compact:cashierMode})+'</div>';

 }else if(view==='tax_authority'){
   body=renderTaxAuthority({grant,branding,today});
  }else if(view==='assistant'){
  body=renderProntoAI({history:aiHistory,busy:aiBusy,error:aiError,branchName:branch?.name,role:grant.role});
 }else if(view==='customers'||view==='debts'){
  body=renderCreditView({view,credit,role:grant.role,query:customerQuery,filter:debtFilter,session,selectedCustomerId});
 }else if(['suppliers','purchases','expenses'].includes(view)){
  body=renderFinanceView({view,finance,products,supplierId,lines:purchaseLines,role:grant.role,session});
 }else if(view==='held'){
  body='<div class="shop-sales-tabs" role="group" aria-label="Vendas e carrinhos em espera">'+
   '<button type="button" class="shop-sales-tab" data-shop-sell-tab>Venda actual</button>'+
   '<button type="button" class="shop-sales-tab selected" aria-current="page">Em espera <span>'+heldSales.length+'</span></button></div>'+
   '<section class="shop-box"><h3>Vendas em espera</h3><p class="shop-help">Os carrinhos ficam guardados na filial. Ao recuperar, o stock e os preços são revalidados no servidor.</p>'+
   (heldSales.length?heldSales.map(h=>'<article class="credit-debt-item"><strong>'+esc(h.cart.length)+' artigo(s)</strong><small> · '+esc(safeDate(h.createdAt))+'</small>'+
    '<p>'+esc(h.cart.map(i=>products.find(p=>p.id===i.productId)?.name||'Artigo').join(', '))+'</p>'+
    '<div class="credit-debt-actions"><button type="button" data-shop-hold-resume="'+esc(h.id)+'">Retomar</button><button type="button" data-shop-hold-delete="'+esc(h.id)+'">Eliminar</button></div></article>').join(''):'<p class="shop-help">Não existem vendas suspensas nesta filial.</p>')+'</section>';
 }else if(view==='returns'){
  body=renderReturnView({returns,selectedSaleId:selectedReturnSaleId,session,businessType:grant.businessType});
 }else if(view==='pharmacy'&&grant.businessType==='pharmacy'){
  body=renderPharmacyReviews(pharmacy);
 }else if(view==='trace'&&grant.businessType==='pharmacy'){
  body=renderPharmacyTrace(pharmacyTrace,{from:traceFrom,to:traceTo,role:grant.role});
 }else if(view==='stock_check'){
  body=renderStockConferenceView(stockConference,{period:stockConferencePeriod,today,customFrom:stockConferenceFrom,customTo:stockConferenceTo,branchName:branch?.name||'Filial'});
 }else if(['inventory','alerts','shopping_list'].includes(view)){
  body=renderInventoryView({view,inventory,role:grant.role,selectedProductId,alertDays,query:inventoryQuery,businessType:grant.businessType==='restaurant'&&!restaurantEnabled?'general':grant.businessType});
 }else if(view==='reports'){
  body=(grant.role==='owner'?'<section class="shop-box"><button type="button" data-shop-view="counter_summary">Resumo dos balcões e turnos</button></section>':'')+
   renderReportsView({report,from:reportFrom,to:reportTo,scope:reportScope,
   allAllowed:!data.branchScopeLimited&&['owner','manager','finance'].includes(grant.role)})+
   (restaurantEnabled&&['owner','manager'].includes(grant.role)?renderRestaurantReportSlot({from:reportFrom,to:reportTo}):'');
 }else if(view==='operations'&&operations&&['owner','manager'].includes(grant.role)){
  body='<section class="activity-heading"><div><small>'+esc(businessTypeLabel(grant.businessType))+'</small><h2>'+
    (restaurantEnabled?'Atendimento e pedidos':grant.businessType==='pharmacy'?'Medicamentos e validades':'Produtos e stock')+'</h2></div>'+
    (restaurantEnabled?'<button type="button" data-shop-view="restaurant">Ver atendimentos</button>':
     '<button type="button" data-shop-view="alerts">'+(grant.businessType==='pharmacy'?'Ver validades':'Alertas de stock')+' · '+stockNotifications.total+'</button>')+'</section>'+
   renderOperationsDashboard({state:operations,branches,activeBranchId:branchId,role:grant.role,today,modules:enabledModules,
   restaurantEnabled});
 }else if(view==='counter_summary'&&grant.role==='owner'){
  body=renderCounterShiftSummary({snapshot:counterSummary,filters:counterSummaryFilters,branches,today});
 }else if(view==='settings'&&grant.role==='owner'){
  body=renderOwnerSettings({selected:settingsSection,branding,logoUrl,businessName:grant.name,businessType:grant.businessType,email:account.email,branchName:branch?.name,cashState,staffManagement,branches,alertDays,pendingOffline,enabledModules,navigationPreferences,navigationRole,
   catalogSettings:{products,preferences:catalogPreferences,draft:catalogDraft,query:favoriteSearch},receiptPreferences,fiscal});
 }else if(view==='branding'&&grant.role==='owner'){
  body=renderDocumentBrandingSettings({branding,logoUrl,businessName:grant.name});
 }else if(view==='counter'){
  body=renderCounterQueue({snapshot:restaurant,role:grant.role});
  if(grant.businessType==='restaurant'&&['owner','manager','cashier'].includes(grant.role))body='<div data-restaurant-service-admin></div><div data-restaurant-guest-admin></div>'+body;
 }else if(['restaurant','kitchen'].includes(view)){
  body=renderRestaurantTabs({snapshot:restaurant,products,role:grant.role,session,
   openingRequired:cashState?.policy.openingRequired!==false,view,tableMap:view==='restaurant',selection:restaurantSelection,guestQueue,serviceMode,defaultService:branch?.service});
  if(view==='restaurant'&&restaurantEnabled){
   const manager=['owner','manager'].includes(grant.role);
   const premium=premiumStatus?.status==='active';
   body='<div class="service-bar"><button type="button" data-shop-view="'+(manager?'operations':'cash')+'">← Menu</button>'+
    '<strong>Atendimento</strong><span>'+esc(branch?.name)+'</span></div>'+body+
    '<div data-restaurant-service-admin></div><div data-restaurant-guest-admin></div>'+
    (manager||premium?'<details class="service-management"><summary>'+(manager?'Ementa e gestão do serviço':'Fidelização')+'</summary>'+
     (manager?renderRestaurantPremiumStatus(premiumStatus):'')+
     (premium&&manager?renderMenuEditor(menuSnapshot,products,menuPhotos)+renderRestaurantEtaAdmin(restaurantEta,{role:grant.role,products}):'')+
     (premium?renderRestaurantLoyaltyAdmin(loyaltySnapshot,{role:grant.role,guestQueue}):'')+'</details>':'');
  }
 }else if(view==='stock_usage'){
  body=renderStockUsage({snapshot:stockUsage,products,session,shiftId:stockUsageShift,businessType:grant.businessType});
 }else if(view==='restock'){
  body=renderRestockRequests({snapshot:restock,products,role:grant.role,
   incoming:canDecideRestock?(restockNoticePage||pendingRestockNotices):null,decision:canDecideRestock?selectedRestock:null});
 }else if(view==='transfers'){
  body=renderTransfersView({snapshot:transfers,branches,branchId,products,
   role:grant.role,lineCount:transferLineCount,pendingTransfer,
   incoming:incomingNotices?(transferNoticePage||incomingNotices):null,selected:incomingNotices?selectedTransfer:null});
 }else if(view==='branches'&&grant.role==='owner'){
  const items=branchManagement?.branches||[];
  body=(branchManagement?stockSummary('Rede de filiais',[
   ['Filiais activas',items.filter(b=>b.active).length,'success'],
   ['Armazéns activos',items.filter(b=>b.active&&b.location_type==='warehouse').length],
   ['Balcões activos',items.filter(b=>b.active&&b.location_type==='counter').length],
   ['Filiais inactivas',items.filter(b=>!b.active).length]
  ],'Organização da rede de locais da empresa. Cada filial mantém o seu stock.'):'')+section('Gestão de filiais',
   '<form data-shop-form="branch_create" class="shop-form">'+
   field('name','Nome da nova filial','','required minlength="2" maxlength="120"')+
   '<button class="shop-submit" type="submit">Criar filial</button></form>'+
   '<div class="credit-list stock-branch-list">'+items.map(b=>'<div class="credit-debt-item stock-operation-card">'+
    '<strong>'+esc(b.name)+'</strong> <span class="stock-state" data-tone="'+(b.active?'success':'neutral')+'">'+(b.active?'Activa':'Inactiva')+'</span>'+
    '<p class="stock-branch-kind">'+esc(({warehouse:'Armazém',counter:'Balcão'})[b.location_type]||'Sem classificação')+'</p>'+
    (b.location_type==='counter'?'<p class="shop-help">Armazém principal: '+esc(items.find(location=>location.id===b.primary_warehouse_id)?.name||'Não definido')+'</p>':'')+
    '<small>'+esc(b.products)+' produto(s) · '+esc(b.open_cash)+' caixa(s) abertos</small>'+
    '<form data-shop-form="branch_rename" class="shop-form">'+
    '<input type="hidden" name="branch_id" value="'+esc(b.id)+'">'+
    field('name','Novo nome',b.name,'required minlength="2" maxlength="120"')+
    '<button type="submit">Renomear</button></form>'+
    '<form data-shop-form="branch_configure_location" class="shop-form">'+
    '<input type="hidden" name="branch_id" value="'+esc(b.id)+'">'+
    '<label>Tipo de local<select name="location_type">'+
    [['','Sem classificação'],['warehouse','Armazém'],['counter','Balcão']].map(([value,label])=>
     '<option value="'+value+'"'+((b.location_type||'')===value?' selected':'')+'>'+label+'</option>').join('')+
    '</select></label>'+
    '<label data-branch-warehouse'+(b.location_type==='counter'?'':' hidden')+'>Armazém principal<select name="primary_warehouse_id"'+
    (b.location_type==='counter'?'':' disabled')+'><option value="">Sem armazém definido</option>'+
    items.filter(location=>location.active&&location.location_type==='warehouse'&&location.id!==b.id).map(location=>
     '<option value="'+esc(location.id)+'"'+(location.id===b.primary_warehouse_id?' selected':'')+'>'+esc(location.name)+'</option>').join('')+
    '</select></label>'+
    '<button type="submit">Guardar tipo e armazém</button></form>'+
    '<button type="button" data-branch-toggle="'+esc(b.id)+'" data-branch-active="'+b.active+'">'+
    (b.active?'Desactivar':'Reactivar')+'</button></div>').join('')+'</div>',
   'Só o proprietário altera filiais. Não é possível desactivar a última filial, uma filial com caixa aberto, stock ou vendas em espera.');
 }else if(view==='products'){
  body=stockSummary('Catálogo e entradas',[
   ['Artigos no catálogo carregado',products.length],
   ['Categorias',new Set(products.map(p=>p.category).filter(Boolean)).size],
   ['Artigos sem stock',products.filter(p=>p.stock<=0).length,'danger'],
   ['Artigos abaixo do mínimo',products.filter(p=>p.stock>0&&p.minStock>0&&p.stock<p.minStock).length,'warning']
  ],'Resumo do catálogo disponível nesta filial.')+'<div class="shop-two stock-workspace">'+section('Gerir produtos existentes',
   '<button type="button" class="shop-submit" data-shop-open-inventory>Gerir produtos cadastrados</button>',
   'Editar, desactivar, reactivar ou eliminar produtos com segurança.')+
   section(grant.businessType==='pharmacy'?'Novo medicamento':'Novo produto','<form data-shop-form="product_create" class="shop-form">'+
   field('name',grant.businessType==='pharmacy'?'Nome comercial':'Nome do produto','',grant.businessType==='pharmacy'?'required maxlength="200" list="pronto-medicine-names" placeholder="Nome conforme a embalagem"':'required maxlength="200"')+
   (grant.businessType==='pharmacy'?'<datalist id="pronto-medicine-names">'+[...new Set(products.map(p=>p.name))].slice(0,40).map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist>'+renderPharmacyCategory():
    field('category','Categoria','','maxlength="100" list="shop-preset-categories" placeholder="Escolher ou escrever"')+
    '<datalist id="shop-preset-categories">'+presetCategories(grant.businessType).map(cat=>'<option value="'+esc(cat)+'"></option>').join('')+'</datalist>')+
   (grant.businessType==='pharmacy'?'<label>Tipo de artigo<select name="pharmacy_kind"><option value="medicine">Medicamento</option><option value="hygiene">Artigo de higiene sem finalidade medicinal</option></select></label>'+renderMedicineFields():'')+
   '<label>Unidade<select name="unit">'+[...new Set([...businessPreset(grant.businessType).units,...UNIT_OPTIONS])].filter(u=>UNIT_OPTIONS.includes(u)).map(u=>'<option value="'+esc(u)+'">'+esc(u)+'</option>').join('')+'</select></label>'+
   '<label class="fractional-control"><input type="checkbox" name="allow_fractional" disabled> Permite venda fraccionada</label>'+
   '<p class="shop-help">Active para vender por valor (MT) partes de kg, litro ou metro. Não se aplica a artigos por unidade.</p>'+
   field('price','Preço de venda (MT)','','required type="number" min="0.01" step="0.01"')+
   '<div class="shop-product-code-entry"><label>Código de barras ou referência<input name="code" maxlength="80" autocomplete="off" placeholder="Digitalize ou escreva o código"></label>'+
    '<button type="button" data-shop-product-scan class="shop-product-scan-button">▣ Ler código com a câmara</button>'+
    '<label class="shop-generate-code"><input type="checkbox" name="generate_code"> Produto sem código de fábrica — gerar código interno</label></div>'+
    '<fieldset class="shop-create-photo"><legend>Fotografia obrigatória do produto</legend>'+
    '<div class="shop-create-photo-choices"><label>📷 Tirar foto<input name="product_camera" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"></label>'+
    '<label>🖼 Escolher da galeria<input name="product_photo" type="file" accept="image/jpeg,image/png,image/webp"></label></div>'+
    '<img data-shop-create-photo-preview alt="Pré-visualização da fotografia do produto" hidden>'+
    '<p class="shop-help" data-shop-create-photo-status>Escolha uma fotografia JPEG, PNG ou WebP (até 3 MB). A imagem é obrigatória antes de guardar.</p></fieldset>'+
   field('min_stock','Stock mínimo','0','type="number" min="0" step="0.001"')+
   '<button type="submit" class="shop-submit">Cadastrar produto</button></form>','Código de barras obrigatório ou código interno gerado. A fotografia é obrigatória: o produto só fica à venda após o envio da imagem.')+
   (grant.businessType==='pharmacy'?'':section('Importar produtos por CSV','<form data-shop-form="csv_import" class="shop-form">'+
   '<label>Ficheiro CSV (até 100 produtos)<input type="file" name="csv_file" accept=".csv,text/csv,text/plain" required></label>'+
   '<label><input type="checkbox" name="confirm_import" required> Confirmei os preços, códigos e quantidades do ficheiro</label>'+
   '<button class="shop-submit" type="submit">Validar e importar produtos</button></form>',
   'Até 100 artigos por ficheiro. Colunas obrigatórias: nome;categoria;preco. O stock inicial é opcional. Reveja os dados antes de confirmar.'))+
   section('Receber stock','<form data-shop-form="stock_receive" class="shop-form">'+
   '<label>Produto<select name="product_id" required><option value="">Seleccione o artigo</option>'+options(products)+'</select></label>'+
   field('quantity','Quantidade','','required type="number" min="0.001" step="0.001"')+
   field('lot_number',grant.businessType==='pharmacy'?'Número do lote (obrigatório)':'Número do lote (opcional)','','maxlength="100"'+(grant.businessType==='pharmacy'?' required':''))+
   field('expires_on',grant.businessType==='pharmacy'?'Data de validade (obrigatória)':'Data de validade (opcional)','','type="date"'+(grant.businessType==='pharmacy'?' required min="'+esc(new Date(Date.parse(maputoToday()+'T00:00:00Z')+86400000).toISOString().slice(0,10))+'"':''))+
   field('unit_cost','Custo por unidade (MT, opcional)','','type="number" min="0" step="0.01"')+
   '<button class="shop-submit" type="submit">Registar entrada de stock</button></form>',grant.businessType==='pharmacy'?'Lote e validade são obrigatórios. Não é permitido receber medicamentos vencidos; o servidor valida os dados.':'Cria um lote e um movimento de entrada, sem alterar vendas anteriores.')+'</div>';
 }else if(view==='cash'){
  body=cashQueue('cash',cashNotices)+section('Troca de operador','<button type="button" data-shop-view="shift_handover">Passagem de turno</button>')+
   renderCashManagement({cash:cashState,account,role:grant.role,pendingOffline,
    selectedSessionId:cashNotices?.selected?.record?.id});
 }else if(view==='shift_handover'&&['owner','manager','cashier'].includes(grant.role)){
  body=cashQueue('shift_handover',shiftNotices)+
   renderShiftHandover({snapshot:shiftHandover,catalog:data.products,role:grant.role,userId:account.userId,
    selectedSessionId:shiftNotices?.selected?.record?.session_id});
 }else if(view==='audit'&&grant.role==='owner'){
  body=renderAuditView({audit,search:auditSearch});
 }else if(view==='team'&&grant.role==='owner'){
  body=section('Criar acesso de colaborador',
   '<form data-shop-form="team_invite" class="shop-form">'+
   field('name','Nome completo','','required minlength="2" maxlength="120"')+
   field('email','Email do colaborador','','type="email" required maxlength="254"')+
   '<label>Função<select name="role" required>'+
   '<option value="cashier">Caixa / Vendedor</option><option value="manager">Gerente</option>'+
   '<option value="stock">Stock</option><option value="finance">Financeiro</option>'+
   (!restaurantEnabled?'':'<option value="kitchen">Cozinha</option><option value="comanda">Atendimento de mesas</option>')+'</select></label>'+
   renderStaffBranchChoices(branches,[])+
   '<button type="submit" class="shop-submit">Criar conta e mostrar senha</button></form>'+
   '<p class="shop-help">Após criar a conta, copie o email e a palavra-passe inicial e envie-os por mensagem privada. No primeiro acesso, o colaborador altera a palavra-passe provisória e depois cria o seu PIN de cinco dígitos. Não é enviado email.</p>',
   'Apenas o proprietário pode criar acessos de funcionários; só o administrador geral pode registar novos proprietários.')+
   '<div class="shop-box"><h3>Recursos Humanos</h3><p class="shop-help">Módulo opcional: '+(hrEnabled?'Activo':'Desactivado')+' · Activação pelo Super Admin.</p><button type="button" data-shop-hr>Consultar Recursos Humanos</button></div>'+renderStaffManagement(staffManagement,branches,restaurantEnabled)+renderSuspendedCash(staffCash);
 }else{
  body=section('Vendas registadas nesta filial',
   '<div class="shop-history">'+(data?.sales.length?data.sales.map(s=>
    '<div><strong>'+MONEY(s.amount)+'</strong><small>'+esc(s.method)+' · '+esc(safeDate(s.date))+'</small><span>Ref. '+esc(saleReference(s.id,s.date)||'—')+'</span>'+
    (canSell?'<button type="button" class="secondary" data-shop-reprint-sale="'+esc(s.id)+'">Reimprimir recibo</button>':'')+'</div>').join(''):
    '<p class="shop-help">Ainda não existem vendas registadas nesta loja.</p>')+'</div>',
   'Apresentação limitada às últimas 20 vendas autorizadas. Não substitui os relatórios fiscais.');
 }
 const names=(String(account.displayName||'').trim()||account.email?.split('@')[0]||'Perfil').split(/\s+/);
 const initials=names[0][0]+(names.length>1?names.at(-1)[0]:'');
 const avatar=selling&&!account.personalProfile?.avatar?esc(initials.toUpperCase()):profileAvatar(account.personalProfile);
 const profileHTML='<details class="shop-profile-menu"><summary aria-label="Perfil do utilizador" title="Perfil do utilizador"><span class="shop-profile-avatar" aria-hidden="true">'+avatar+'</span><span class="shop-profile-caption">'+esc(selling?names[0]:account.email||'Perfil')+'</span><span class="shop-profile-chevron" aria-hidden="true">'+icon('chevron_down')+'</span></summary><div class="shop-profile-popover"><div class="shop-profile-identity"><strong>'+esc(account.email)+'</strong><small>'+esc(grant.name)+' · '+esc(grant.role)+'</small></div><button type="button" data-shop-profile>'+icon('user')+'<span>Meu perfil</span></button>'+((hrEnabled||grant.role==='owner')?'<button type="button" data-shop-hr>'+icon('team')+'<span>'+(grant.role==='owner'?'Recursos Humanos':'Minhas solicitações e salários')+'</span></button>':'')+(grant.role==='owner'?'<button type="button" data-shop-announcement>'+icon('alerts')+'<span>Comunicado da empresa</span></button>':'')+saleProfileTools()+'<button type="button" data-shop-logout>'+icon('logout')+'<span>Terminar sessão</span></button></div></details>';
 const actionsHTML='<span data-shop-fullscreen></span>'+shopClockMarkup()+
 (!restaurantEnabled&&grant.businessType!=='pharmacy'&&nav.some(([key])=>key==='sell')?'<button type="button" class="shop-cashier-toggle" data-shop-cashier-toggle aria-pressed="'+(cashierMode&&view==='sell')+'" aria-label="'+(cashierMode&&view==='sell'?'Desactivar Modo Caixa':'Activar Modo Caixa')+'"><span aria-hidden="true">▦</span><span>'+(cashierMode&&view==='sell'?'Modo normal':'Modo Caixa')+'</span></button>':'')+
 '<div class="shop-notification-area">'+
 '<button type="button" class="shop-notification-trigger" data-shop-notifications aria-controls="shop-notification-panel" aria-expanded="'+notificationsOpen+'" aria-label="Notificações: '+notificationCount+' alerta(s)" title="Notificações">'+icon('alerts')+badge(notificationCount,'data-shop-bell-count')+'</button>'+
 notificationPopover+'</div>';
 const toolbar='<div class="shop-toolbar"><label>Empresa<select id="shop-business-select">'+grants.map(b=>'<option value="'+esc(b.id)+'" '+(b.id===grant.id?'selected':'')+'>'+esc(b.name)+'</option>').join('')+'</select></label>'+
 '<label>Filial<select id="shop-branch-select">'+branches.map(b=>'<option value="'+esc(b.id)+'" '+(b.id===branchId?'selected':'')+'>'+esc(b.name)+'</option>').join('')+'</select></label>'+
 '<button type="button" data-shop-refresh aria-label="Sincronizar dados" title="Sincronizar dados">⟳</button>'+
 '<div class="shop-route-arrows" role="group" aria-label="Histórico de navegação">'+
 '<button type="button" data-shop-route="back" aria-label="Voltar" title="Voltar"'+(canGoBack?'':' disabled')+'><span aria-hidden="true">←</span></button>'+
 '<button type="button" data-shop-route="forward" aria-label="Avançar" title="Avançar"'+(canGoForward?'':' disabled')+'><span aria-hidden="true">→</span></button></div>';
 const mobileCashier=(!restaurantEnabled&&grant.businessType!=='pharmacy'&&nav.some(([key])=>key==='sell')?
  '<button type="button" class="shop-mobile-cashier-entry" data-shop-cashier-toggle aria-pressed="'+(cashierMode&&view==='sell')+
  '" aria-label="'+(cashierMode&&view==='sell'?'Voltar ao modo normal':'Activar Modo Caixa')+'">'+
  '<span class="shop-mobile-cashier-icon" aria-hidden="true">▦</span>'+
  '<span class="shop-mobile-cashier-copy"><strong>'+(cashierMode&&view==='sell'?'Modo Caixa activo':'Modo Caixa')+'</strong>'+
  '<small>'+(cashierMode&&view==='sell'?'Voltar ao modo normal':'Abrir venda rápida com leitor de códigos')+'</small></span>'+
  '<span class="shop-mobile-cashier-arrow" aria-hidden="true">›</span></button>':'');
 const holdHTML=(view==='sell'&&holdEnabled&&!cashierMode?'<div class="shop-hold-mobile-bar" role="group" aria-label="Acções da venda actual">'+
  '<div><small>Venda actual</small><strong>'+holdLabel+'</strong></div>'+
  '<button type="button" data-shop-hold aria-label="Colocar venda actual em espera">'+icon('held')+'Pôr em espera</button></div>':'');
 const header=selling?saleHeader({grant,branch,branches,nav,branding,brandHTML:renderShopBrand(branding,logoUrl,grant.name),
  session,optional:cashState?.policy.openingRequired===false,toolbarHTML:toolbar+'</div>'+mobileCashier,
  actionsHTML,profileHTML,holdHTML,heldCount:heldSales.length,hasDraft:draftAvailable}):
  '<div class="shop-brand"><button type="button" class="shop-mobile-menu-trigger" data-shop-menu-toggle aria-label="'+(menuOpen?'Fechar menu':'Abrir menu')+'" aria-controls="shop-sidebar" aria-expanded="'+menuOpen+'">'+icon('menu')+'</button>'+renderShopBrand(branding,logoUrl,grant.name)+'</div>'+
 '<div data-shop-announcements>'+renderHeaderAnnouncements(announcements)+'</div>'+
 '<div class="shop-account"><strong>'+esc(grant.name)+'</strong><small>'+esc(businessTypeLabel(grant.businessType))+'</small></div>'+
  '<div class="shop-header-actions">'+actionsHTML+profileHTML+'</div>';
 const trial=(trialStatus?.is_trial===true?'<div class="pronto-trial-banner" role="status"><strong>🎁 Teste gratuito</strong><span>'+(
  trialStatus.expired?'O seu teste terminou. Escolha um plano para continuar.':
  'Faltam '+Math.max(0,Math.ceil((Date.parse(trialStatus.expires_at)-Date.now())/86400000))+' dia(s) para terminar os 10 dias gratuitos.'
 )+'</span><span class="pronto-trial-contact">Contacte a Ubuntu Service para activar a assinatura.</span></div>':'');
 const profileReminder=(account.personalProfile&&!familyContactsComplete(account.personalProfile)?'<div class="personal-profile-incomplete"><span>Complete os dois contactos familiares obrigatórios no seu perfil.</span><button type="button" data-shop-profile>Completar perfil</button></div>':'');
 const drafts=(view==='sell'||view==='held'?'<section class="shop-box shop-draft-section"><h3>Recuperação de carrinhos</h3><p class="shop-help">Pode guardar o carrinho encriptado neste dispositivo. Sem Internet, pode guardar o carrinho para recuperar mais tarde. A venda só é concluída com ligação. Os carrinhos guardados só podem ser finalizados com Internet.</p>'+
 (cart.length||pending?'<form data-shop-form="draft_save" class="shop-form"><label>Frase de recuperação (mínimo 12 caracteres)<input type="password" name="passphrase" minlength="12" maxlength="128" autocomplete="off" required></label><button class="shop-submit" type="submit">Guardar rascunho encriptado</button></form>':'')+
 (draftAvailable?'<form data-shop-form="draft_restore" class="shop-form"><label>Frase do rascunho guardado<input type="password" name="passphrase" minlength="12" maxlength="128" autocomplete="off" required></label><button class="shop-submit" type="submit">Recuperar rascunho</button></form><button type="button" data-shop-draft-clear class="shop-logout">Apagar rascunho do dispositivo</button>':'')+
 '<p class="shop-help">Se uma venda foi enviada e a resposta falhou, recupere o mesmo pedido e a mesma referência antes de reenviar. Não crie uma venda nova sem conferir os registos.</p></section>':'');
 const financePending=(pendingFinance?'<div class="shop-pending"><strong>Operação financeira por confirmar</strong><p>Confira o histórico da loja antes de tentar outra operação. Repetir o mesmo formulário reutiliza a chave original.</p><button type="button" data-finance-discard>Descartar referência local após conferir</button></div>':'');
 const extras=selling?'<dialog class="sale-extras" aria-label="Opções da venda"><button type="button" data-sale-close>Fechar</button>'+
  '<p class="shop-error" role="alert" data-sale-extra-feedback hidden></p>'+
  '<div data-shop-announcements>'+renderHeaderAnnouncements(announcements)+'</div>'+trial+profileReminder+saleExtras+drafts+financePending+'</dialog>':'';
 return '<div class="shop-shell shop-layout'+(selling?' shop-selling':'')+(view==='restaurant'?' service-workspace':'')+(grant.businessType==='pharmacy'?' pharmacy-workspace':'')+(menuOpen?' shop-menu-open':'')+(sidebarCollapsed?' shop-menu-collapsed':'')+(cashierMode&&view==='sell'?' shop-fast-cashier':'')+'"'+shopAppearanceStyle(branding)+'>'+
 '<button type="button" class="shop-sidebar-shade" data-shop-menu-toggle aria-label="Fechar menu" tabindex="-1"></button>'+
 '<aside id="shop-sidebar" class="shop-sidebar" aria-label="Menu principal">'+
 '<div class="shop-sidebar-top"><div class="shop-sidebar-title shop-nav-label">MENU DO NEGÓCIO</div>'+
 '<button type="button" class="shop-sidebar-collapse" data-shop-sidebar-collapse aria-controls="shop-sidebar-nav" aria-expanded="'+(!sidebarCollapsed)+'" aria-label="'+(sidebarCollapsed?'Expandir menu':'Recolher menu')+'" title="'+(sidebarCollapsed?'Expandir menu':'Recolher menu')+'">'+(sidebarCollapsed?'→':'←')+'</button>'+
 '<button type="button" class="shop-sidebar-close" data-shop-menu-toggle aria-label="Fechar menu">×</button></div>'+
 '<nav id="shop-sidebar-nav" class="shop-nav" aria-label="Áreas da loja">'+menu+'</nav>'+
 '<div class="shop-sidebar-footer shop-nav-label">Ubuntu Service, Lda.</div></aside>'+
 '<div class="shop-workspace"><header class="shop-header">'+header+'</header>'+
 (selling?'':toolbar+'<span class="shop-cash-indicator">'+(session?'Caixa aberto':cashState?.policy.openingRequired===false?'Abertura opcional':'Caixa fechado')+'</span></div>'+mobileCashier+desktopShortcuts+trial)+
 '<main class="shop-main'+(selling&&holdEnabled&&!cashierMode?' shop-main-hold-active':'')+'"><div id="shop-message" role="status" aria-live="polite">'+esc(feedback||'')+'</div>'+
 ((view==='sell'||view==='restaurant')&&!session&&cashState?.policy.openingRequired!==false?cashDialog({grant,branch,cashState,userId:account.userId}):'')+
 (selling?body+extras:profileReminder+'<h2>'+esc(branch?.name||'Loja')+'</h2>'+body+drafts+financePending+
 '<p class="shop-footer">Pronto POS — Menos complicações, mais negócio. © Ubuntu Service, Lda.</p>')+'</main></div>'+
 '<nav class="shop-mobile-bottom'+(customKeys.length?(canSell?' shop-custom-sales-shortcuts':' shop-custom-shortcuts'):'')+'" aria-label="Navegação rápida">'+bottomNav+
 '<button type="button" data-shop-menu-toggle aria-label="Mais funcionalidades" aria-controls="shop-sidebar" aria-expanded="'+menuOpen+'"><span aria-hidden="true">☰</span><small>Mais</small></button></nav></div>';
}
