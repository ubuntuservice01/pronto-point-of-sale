import {legacyReceiptHTML,openLegacyDocument} from './legacy-document-print.js';
import {debtsPage,bindDebtActions} from './debts-ui.js';
import {branchesPage,branchSwitchHTML,branchHighlightsHTML,bindBranchActions} from './branches-ui.js';
import {alertsPage,alertsHomeHTML,bindAlertActions} from './alerts-ui.js';
import {inventoryAlerts} from './alerts.js';
import {alertBadgeHTML,alertPriorityBannerHTML} from './alert-priority-ui.js';
import {checkNewDebt,mozambiqueDate} from './debts.js';
import {sellableQty} from './batches.js';
import {nextProductCode} from './product-code.js';
import {makeHeldSale,loadHeldSales,persistHeldSales,heldSaleChanged,heldSaleMethods} from './held-sales.js';
import {heldSalesDialogHTML} from './held-sales-ui.js';
import {matchesSaleProduct,productByExactCode} from './product-search.js';
import {activeCash,openCash,moveCash,closeCash,attachCashSale,refundSale,paymentMethods} from './cash.js';
import {cashPage,cashLabels,reconciliation} from './cash-ui.js';
import {adminPage,businessResults,businessDetail,adminText} from './admin-ui.js';
import {makeLicensingActions,licenseBadge} from './licensing-ui.js';
import {icon} from './icons.js';
import {catalogPage,peoplePage,bindManagement} from './management-ui.js';
import {commercialPage,bindCommercial} from './commercial-ui.js';
import {dashboardInsightsHTML} from './dashboard-ui.js';
import {parseProductCSV} from './product-import.js';
import {saveCustomer,recordPurchase,recordExpense} from './commercial.js';
import {cartIssues,filterSaleHistory} from './quality.js';
import {allowsFractionalSale,quantityFromValueCents,saleQuantityLabel,validateSaleQuantity} from './sale-by-value.js';
import {landscapeConstraints,visibleCameraCrop,allowDetectedBarcode} from './camera-utils.js';
import {open,read,update,selectTenant,selectBranch,remoteAction,syncOfflineSales} from './storage.js';
import {offlineUnlocked,offlinePending,eraseOffline} from './offline.js';
import {offlineNoticeHTML,offlineSettingsHTML,bindOfflineSettings} from './offline-ui.js';
import {authenticate,isRemote,api,credentials} from './auth.js';
import {units,roles,can,createSale,addProduct} from './model.js';
import {presetSummaryHTML,categorySuggestionsHTML,bindCategorySuggestions} from './business-presets.js';
import {productPhotoHTML,photoFieldHTML,bindProductPhoto,photoFromForm} from './product-photo.js';
const dictionaries={pt:{home:'Início',sell:'Vender',stock:'Produtos',history:'Vendas',team:'Equipa',admin:'Ubuntu',settings:'Definições',tagline:'O seu negócio na palma da mão',demo:'Demonstração local · sem autenticação',welcome:'Vamos fazer o negócio crescer.',subtitle:'Tudo o que precisa, num só lugar.',newSale:'Nova venda',today:'Vendas de hoje',transactions:'Vendas realizadas',products:'Produtos cadastrados',low:'Stock baixo',recent:'Últimas vendas',empty:'Ainda não há vendas. Vamos começar?',search:'Pesquisar por nome ou código',all:'Todos',cart:'A sua venda',emptyCart:'Adicione produtos para começar.',total:'Total',payment:'Forma de pagamento',cash:'Dinheiro',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência',bank:'Banco',received:'Valor recebido',change:'Troco',finish:'Concluir venda',scan:'Escanear',close:'Fechar',quantity:'Quantidade',name:'Nome',price:'Preço de venda (MT)',unit:'Unidade',code:'Código de barras',category:'Categoria',min:'Stock mínimo',add:'Adicionar produto',save:'Guardar',available:'disponíveis',local:'Guardada neste dispositivo',online:'Com ligação',offline:'Sem ligação',pending:'vendas locais',syncNote:'A sincronização entre dispositivos ainda não está ligada. As vendas ficam guardadas neste navegador.',business:'Negócio',role:'Perfil de demonstração',owner:'Proprietário',manager:'Gerente',cashier:'Operador de caixa',finance:'Financeiro',stockRole:'Responsável de stock',createBusiness:'Criar negócio de demonstração',type:'Tipo de comércio',ownerName:'Nome do proprietário',createMember:'Adicionar colaborador de demonstração',noLogin:'As contas e credenciais reais serão activadas com o servidor.',success:'Venda concluída.',notFound:'Código não cadastrado.',cameraError:'A câmara ou a leitura automática não está disponível. Use o código manual ou um leitor externo.',manual:'Introduzir código',lookup:'Adicionar pelo código',permission:'Este perfil não tem acesso a esta função.',stockError:'Confira as quantidades e o stock disponível.',productError:'Confira os dados do produto e o código de barras.',receivedError:'O valor recebido deve cobrir o total.',saveError:'Não foi possível guardar. Tente novamente.',receipt:'Comprovativo de demonstração',share:'Partilhar comprovativo',restock:'Receber stock',restockQty:'Quantidade recebida',noData:'Nenhum registo encontrado.',view:'Ver comprovativo',device:'Dispositivo',language:'Idioma',loading:'A preparar o seu negócio…',storageError:'Não foi possível abrir o armazenamento. Active o armazenamento do navegador e tente novamente.',print:'Imprimir',localOnly:'Este comprovativo não é um documento fiscal.',inventory:'Visão do stock',manage:'Gerir produtos',businesses:'Negócios',account:'Acesso de demonstração',install:'Instalar aplicação',report:'Resumo do negócio',invalid:'Preencha os campos com valores válidos.',stockLabel:'Stock inicial'},en:{home:'Home',sell:'Sell',stock:'Products',history:'Sales',team:'Team',admin:'Ubuntu',settings:'Settings',tagline:'Your business in the palm of your hand',demo:'Local demo · no authentication',welcome:'Let’s grow your business.',subtitle:'Everything you need, in one place.',newSale:'New sale',today:'Sales today',transactions:'Completed sales',products:'Registered products',low:'Low stock',recent:'Recent sales',empty:'No sales yet. Let’s get started!',search:'Search by name or barcode',all:'All',cart:'Your sale',emptyCart:'Add products to get started.',total:'Total',payment:'Payment method',cash:'Cash',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Bank transfer',bank:'Bank',received:'Amount received',change:'Change',finish:'Complete sale',scan:'Scan',close:'Close',quantity:'Quantity',name:'Name',price:'Sale price (MT)',unit:'Unit',code:'Barcode',category:'Category',min:'Minimum stock',add:'Add product',save:'Save',available:'available',local:'Saved on this device',online:'Connected',offline:'Offline',pending:'local sales',syncNote:'Cross-device sync is not connected yet. Sales are saved in this browser.',business:'Business',role:'Demo role',owner:'Owner',manager:'Manager',cashier:'Cashier',finance:'Finance',stockRole:'Stock manager',createBusiness:'Create demo business',type:'Business type',ownerName:'Owner name',createMember:'Add demo team member',noLogin:'Real accounts and credentials will be enabled with the server.',success:'Sale completed.',notFound:'Barcode not registered.',cameraError:'Camera or automatic scanning is unavailable. Enter the code or use an external scanner.',manual:'Enter barcode',lookup:'Add by barcode',permission:'This role cannot access this feature.',stockError:'Check quantities and available stock.',productError:'Check the product details and barcode.',receivedError:'The amount received must cover the total.',saveError:'Could not save. Please try again.',receipt:'Demo receipt',share:'Share receipt',restock:'Receive stock',restockQty:'Quantity received',noData:'No records found.',view:'View receipt',device:'Device',language:'Language',loading:'Getting your business ready…',storageError:'Unable to open storage. Enable browser storage and try again.',print:'Print',localOnly:'This receipt is not a fiscal document.',inventory:'Stock overview',manage:'Manage products',businesses:'Businesses',account:'Demo access',install:'Install app',report:'Business overview',invalid:'Enter valid values in all fields.',stockLabel:'Initial stock'}};
dictionaries.pt.debts='Gestão de Dívidas';dictionaries.en.debts='Debts';dictionaries.pt.alerts='Alertas';dictionaries.en.alerts='Alerts';dictionaries.pt.branches='Filiais';dictionaries.en.branches='Branches';
for(const [pt,en,key] of [['Clientes','Customers','customers'],['Compras','Purchases','purchases'],['Despesas','Expenses','expenses'],['Relatórios','Reports','reports']]){dictionaries.pt[key]=pt;dictionaries.en[key]=en;}
let lang=localStorage.getItem('pronto-language')||'pt';if(!dictionaries[lang])lang='pt';
const t=key=>{if(isRemote){const overrides=lang==='pt'?{demo:'Modo autenticado',local:'Confirmada no servidor',pending:'vendas confirmadas',syncNote:'Neste modo, as operações exigem ligação ao servidor. A sincronização offline está em desenvolvimento.',role:'Perfil',noLogin:'Cada colaborador tem acesso individual e palavra-passe própria.',createBusiness:'Criar negócio',createMember:'Criar colaborador',account:'A sua conta',receipt:'Comprovativo não fiscal',localOnly:'Este comprovativo não é um documento fiscal.'}:{demo:'Authenticated mode',local:'Confirmed by server',pending:'confirmed sales',syncNote:'This mode requires a server connection. Offline synchronisation is in development.',role:'Role',noLogin:'Each team member has an individual account and password.',createBusiness:'Create business',createMember:'Create team member',account:'Your account',receipt:'Non-fiscal receipt',localOnly:'This receipt is not a fiscal document.'};if(overrides[key])return overrides[key];}return dictionaries[lang][key]||key;};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=cents=>new Intl.NumberFormat(lang==='pt'?'pt-MZ':'en-MZ',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100)+' MT';
const icons={cash:'▱',home:'⌂',sell:'＋',stock:'▦',history:'↗',team:'♙',admin:'◈',settings:'⚙'};
let selectedProductCode='',businessSearch='',businessType='',businessStatusFilter='',navigationBusy=false,inspectingBusiness=false,saleInFlight=false,pendingSaleId='',pendingSaleFingerprint='';
let saleFilters={search:'',method:'all',status:'all',from:'',to:''};
let debtDueDate='',selectedCustomerId='',discountText='0',mixed={cash:'',mpesa:'',emola:'',transfer:'',bank:''},holds=[];
let cameraGeneration=0,scannerTorchOn=false;
let state,tenantId='t1',role='owner',page='home',cart=[],query='',category='',method='cash',received='',lastSale=null,stream,scanTimer,audio,installPrompt;
let cashierMode=localStorage.getItem('pronto-cashier-mode')==='1',cashierView='products';
const valueModeProducts=new Set();
let deviceId=localStorage.getItem('pronto-device');if(!deviceId){deviceId=crypto.randomUUID();localStorage.setItem('pronto-device',deviceId);}
const products=()=>state.products.filter(p=>p.tenantId===tenantId);
const sales=()=>state.sales.filter(s=>s.tenantId===tenantId&&(role!=='cashier'||s.userId===(state.auth?.id||'demo-cashier')));
const tenant=()=>state.tenants.find(x=>x.id===tenantId)||{name:'Ubuntu Service',type:'Super Admin',owner:state.auth?.name||'Ubuntu'};
const total=()=>cart.reduce((sum,line)=>sum+Math.round((products().find(p=>p.id===line.productId)?.price||0)*line.quantity),0);
const cents=value=>{const s=String(value??'').trim(),n=Number(s);return s&&Number.isFinite(n)&&n>=0&&Math.abs(n*100-Math.round(n*100))<.00001?Math.round(n*100):NaN;};
const discountAmount=()=>can(role,'discount')?cents(discountText):0;
const dueTotal=()=>Math.max(0,total()-(Number.isFinite(discountAmount())?discountAmount():0));
const splitParts=()=>paymentMethods.map(method=>({method,amount:cents(mixed[method]||'0')})).filter(x=>x.amount>0);
const cashNeeded=()=>method==='cash'?dueTotal():method==='mixed'?(splitParts().find(x=>x.method==='cash')?.amount||0):0;
const roleLabel=r=>r==='super'?'Super Admin':t(r==='stock'?'stockRole':r);
let toastTimer;
function toast(message,type='info'){const n=document.querySelector('#notice');if(!n)return;const value=String(message??'');const error=type==='error'||(type==='info'&&/^(erro|error|não foi possível|invalid|could not|falha|failure)/i.test(value));const success=type==='success'||(type==='info'&&/^(sucesso|success|guardad|saved|adicionad)/i.test(value));n.dataset.kind=error?'error':success?'success':'info';n.setAttribute('role',error?'alert':'status');n.setAttribute('aria-live',error?'assertive':'polite');n.textContent=value;n.classList.remove('show');void n.offsetWidth;n.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.classList.remove('show'),4200);}
function allowedPages(){if(role==='super')return ['admin','home',...(inspectingBusiness?['history']:[]),'settings'];return ['home',...(role==='owner'?['branches']:[]),...(['owner','manager','cashier','finance'].includes(role)?['cash']:[]),...(can(role,'sell')?['sell']:[]),...(can(role,'stock')?['stock']:[]),...(can(role,'alerts')?['alerts']:[]),...(can(role,'history')?['history']:[]),...(can(role,'team')?['team']:[]),...(can(role,'customers')?['customers']:[]),...(can(role,'debts')?['debts']:[]),...(can(role,'purchases')?['purchases']:[]),...(can(role,'expenses')?['expenses']:[]),...(can(role,'reports')?['reports']:[]),...(!isRemote?['admin']:[]),'settings'];}
function nav(mobile=false){
 const items=allowedPages();
 if(!mobile)return items.map(key=>`<button data-page="${key}" class="nav-item ${page===key?'active':''}" ${page===key?'aria-current="page"':''}><span>${icon(key)}${key==='alerts'?alertBadgeHTML(state,tenantId,lang):''}</span>${key==='cash'?cashLabels(lang).title:t(key)}</button>`).join('');
 // Keep all routes permission-aware: cashier, stock and finance retain only authorised shortcuts.
 if(role==='super')return ['admin','home','settings'].filter(key=>items.includes(key)).map(key=>`<button data-page="${key}" class="nav-item ${page===key?'active':''}" ${page===key?'aria-current="page"':''}><span>${icon(key)}</span>${t(key)}</button>`).join('');
 const preferred=items.includes('sell')
  ?['home',items.includes('stock')?'stock':'history','sell',items.includes('alerts')?'alerts':'customers']
  :['home',items.includes('stock')?'stock':'history',items.includes('alerts')?'alerts':'reports',items.includes('purchases')?'purchases':'debts'];
 const visible=[];
 for(const key of [...preferred,'cash','customers','history','stock','alerts','reports','expenses','purchases','settings']){
  if(items.includes(key)&&!visible.includes(key)&&visible.length<4)visible.push(key);
 }
 const mobileItems=[...visible,'more'];
 return mobileItems.map(key=>key==='more'
  ?`<button id="mobile-more" class="nav-item mobile-more ${!visible.includes(page)?'active':''}" aria-label="${lang==='pt'?'Mais opções':'More options'}"><span>${icon('more')}</span>${lang==='pt'?'Mais':'More'}</button>`
  :`<button data-page="${key}" class="nav-item ${key==='sell'?'mobile-sell-action':''} ${page===key?'active':''}" ${page===key?'aria-current="page"':''} ${key==='sell'?'aria-label="'+(lang==='pt'?'Vender — iniciar venda':'Sell — start sale')+'"':''}><span>${icon(key)}${key==='alerts'?alertBadgeHTML(state,tenantId,lang):''}</span>${key==='cash'?cashLabels(lang).title:t(key)}</button>`).join('');
}
async function navigate(target,push=true){if(navigationBusy||saleInFlight||!allowedPages().includes(target))return;navigationBusy=true;const oldPage=page;document.querySelector('#loading-indicator')?.removeAttribute('hidden');try{if(isRemote)state=role==='super'&&target==='admin'?await selectTenant(''):await read();if(target==='admin')inspectingBusiness=false;page=target;query='';selectedProductCode='';if(push)window.history.pushState(null,'',`${location.pathname}${location.search}#${page}`);render();document.querySelector('main h1')?.focus();window.scrollTo({top:0,behavior:'instant'});}catch{page=oldPage;toast(t('saveError'));}finally{navigationBusy=false;document.querySelector('#loading-indicator')?.setAttribute('hidden','');}}
function render({focusSearch=false}={}){const wasSale=page==='sell'&&!!document.querySelector('#sale-cart');const previousCartScroll=wasSale?document.querySelector('#sale-cart').scrollTop:0;const previousScrollY=wasSale?window.scrollY:0;const previousFocus=wasSale?document.activeElement:null;const focusId=previousFocus?.id||'';const searchStart=focusId==='search'?previousFocus.selectionStart:null;const searchEnd=focusId==='search'?previousFocus.selectionEnd:null;stopCamera();saveDraft();document.body.classList.toggle('cashier-mode',cashierMode&&page==='sell'&&can(role,'sell'));document.documentElement.lang=lang==='pt'?'pt-MZ':'en';document.querySelector('#app').innerHTML=`<a class="skip-link" href="#main-content">${lang==='pt'?'Ir para o conteúdo':'Skip to content'}</a><aside class="sidebar"><a class="brand" href="${esc(location.pathname+location.search)}" aria-label="Pronto POS"><img src="/icon.svg" alt=""><span>Pronto<span class="brand-pos"> POS</span><small>${t('tagline')}</small></span></a><div class="shop-card"><span class="shop-icon">▦</span><div><strong>${esc(page==='admin'?'Ubuntu Service':tenant().name)}</strong><small>${esc(page==='admin'?'Super Admin':tenant().type)}</small></div></div><nav aria-label="${t('home')}">${nav()}</nav><div class="sidebar-bottom"><small>Ubuntu Service, Lda.</small></div></aside><div class="workspace"><header><div class="mobile-brand"><img src="/icon.svg" alt="">Pronto POS</div><div class="breadcrumbs">${esc(tenant().name)} <span>/</span> ${t(page)}</div><div class="header-actions">${role==='owner'&&state.branchGroup?branchSwitchHTML({state,tenantId,lang}):''}<span class="connection ${navigator.onLine?'':'off'}" title="${isRemote?(lang==='pt'?'Internet do dispositivo: não garante ligação ao servidor.':'Device connectivity does not confirm server availability.'):(lang==='pt'?'Estado de conectividade do dispositivo.':'Device connectivity status.')}"><i></i>${isRemote?(navigator.onLine?(lang==='pt'?'Internet detectada':'Internet detected'):(lang==='pt'?'Sem internet':'No internet')):t(navigator.onLine?'online':'offline')}</span><button id="language" class="language">${lang==='pt'?'EN':'PT'}</button><button class="avatar profile-button" data-page="settings" aria-label="${t('settings')}">${esc((state.auth?.name||tenant().owner).slice(0,1))}</button></div></header><main id="main-content"><div class="demo-banner"><span>◉ ${t('demo')}</span><span>${sales().length} ${t('pending')}</span></div>${offlineNoticeHTML(lang,isRemote)}${page==='home'?(role==='super'&&!inspectingBusiness?ubuntuOverview():home()):page==='branches'?branchesPage({state,tenantId,lang,money,remote:isRemote}):page==='sell'?sell():page==='cash'?cashPage({state,context:cashContext(),lang,money,session:activeCash(state,cashContext()),canOperate:can(role,'sell'),remote:isRemote}):page==='stock'?stock():page==='alerts'?alertsPage({state,tenantId,lang,role}):page==='history'?history():page==='team'?team():page==='debts'?debtsPage({state,tenantId,lang,money,role}):['customers','purchases','expenses','reports'].includes(page)?commercialPage(page,{state,tenantId,lang,money,role}):page==='admin'?admin():settings()}</main><footer>${lang==='pt'?'Uma plataforma desenvolvida pela':'A platform developed by'} <strong>Ubuntu Service, Lda.</strong></footer></div><nav class="mobile-nav">${nav(true)}</nav><div id="loading-indicator" hidden role="status" aria-label="${t('loading')}"></div><dialog id="modal"></dialog>`;bind();if(wasSale){const freshCart=document.querySelector('#sale-cart');if(freshCart)freshCart.scrollTop=previousCartScroll;const target=focusSearch?document.querySelector('#search'):['search','received','discount','payment','sale-customer'].includes(focusId)?document.getElementById(focusId):null;if(target){target.focus({preventScroll:true});if(target.id==='search'&&searchStart!==null&&searchEnd!==null&&!focusSearch)target.setSelectionRange(searchStart,searchEnd);}if(window.scrollY!==previousScrollY)window.scrollTo({top:previousScrollY,behavior:'instant'});}}
function home(){const day=new Date().toLocaleDateString('en-CA');const today=sales().filter(s=>new Date(s.createdAt).toLocaleDateString('en-CA')===day);const revenue=today.reduce((sum,s)=>sum+s.total,0);return `<div class="page-heading"><div><p class="eyebrow">${t('report')}</p><h1 tabindex="-1">${t('welcome')}</h1><p>${t('subtitle')}</p></div>${can(role,'sell')?`<button class="primary" data-page="sell">＋ ${t('newSale')}</button>`:''}</div><section class="hero"><div><span class="pill">${lang==='pt'?'PRONTO PARA CRESCER':'READY TO GROW'}</span><h2>${lang==='pt'?'Menos complicações.<br>Mais negócio.':'Less hassle.<br>More business.'}</h2><p>${t('tagline')}</p>${can(role,'sell')?`<button class="light" data-page="sell">${t('newSale')} <span>→</span></button>`:''}</div><div class="hero-art" aria-hidden="true"><div class="mini-phone"><div>pronto<span>●</span></div><small>${t('today')}</small><strong>${money(revenue)}</strong><div class="fake-bars"><i></i><i></i><i></i><i></i><i></i></div><p>✓ ${t('local')}</p></div><span class="float-badge">↗</span></div></section>${dashboardInsightsHTML({...state,sales:sales()},tenantId,{lang,money,showFinances:can(role,'reports'),showDebts:can(role,'debts')})}${presetSummaryHTML(tenant().type,lang)}${merchantShortcuts()}${role==='owner'?branchHighlightsHTML({state,tenantId,lang,money}):''}${can(role,'alerts')?alertPriorityBannerHTML(state,tenantId,lang)+alertsHomeHTML({state,tenantId,lang}):''}<div class="dashboard-grid"><section class="panel"><div class="panel-title"><h2>${t('recent')}</h2>${can(role,'history')?`<button class="text-button" data-page="history">${t('history')} →</button>`:''}</div>${saleList(sales().slice(0,4))}</section><section class="panel"><h2>${t('low')}</h2>${products().filter(p=>p.active!==false&&sellableQty(state,p)<=p.min).map(p=>`<div class="list-row"><span class="product-emoji">${icon('products')}</span><div><strong>${esc(p.name)}</strong><small>${sellableQty(state,p)} ${esc(p.unit)} ${t('available')}</small></div><span class="warning">${sellableQty(state,p)}</span></div>`).join('')||`<p class="empty">${t('noData')}</p>`}</section></div>`;}
function cashierFavorites(){
 const counts=new Map();
 for(const s of sales())if(!s.refundId)for(const line of s.lines||[])counts.set(line.productId,(counts.get(line.productId)||0)+Number(line.quantity||0));
 return products().filter(p=>p.active!==false&&sellableQty(state,p)>0&&counts.has(p.id)).sort((a,b)=>counts.get(b.id)-counts.get(a.id)).slice(0,6);
}
function cashierFavoritesHTML(){
 if(!cashierMode)return '';
 const list=cashierFavorites();
 return list.length?`<section class="cashier-favorites"><h2>★ ${lang==='pt'?'Mais vendidos':'Best sellers'}</h2><div class="cashier-favorite-list">${list.map(p=>`<button type="button" data-product="${esc(p.id)}" class="cashier-favorite">${productPhotoHTML(p,esc)}<span>${esc(p.name)}</span></button>`).join('')}</div></section>`:'';
}
function cartSaleLine(line){
 const p=products().find(x=>x.id===line.productId)||{id:line.productId,name:lang==='pt'?'Produto indisponível':'Unavailable product',price:0,unit:'—',stock:0};
 const byValue=valueModeProducts.has(p.id),lineCents=Math.round(p.price*line.quantity);
 return `<div class="cart-row ${p.stock<=0?'cart-row-invalid':''}"><div><strong>${esc(p.name)}</strong><small>${money(p.price)} / ${esc(p.unit)}</small><button type="button" class="sale-value-toggle" data-value-mode="${esc(p.id)}" aria-pressed="${byValue}">${byValue?(lang==='pt'?'⇄ Por quantidade':'⇄ By quantity'):(lang==='pt'?'⇄ Por valor (MT)':'⇄ By amount (MT)')}</button>${byValue?`<small class="sale-value-equivalent">${esc(saleQuantityLabel(line.quantity,p.unit))} · ${money(lineCents)}</small>`:''}</div><div class="quantity">${byValue?`<label class="sale-value-label">${lang==='pt'?'Valor (MT)':'Amount (MT)'}<input data-sale-value="${esc(p.id)}" aria-label="${lang==='pt'?'Valor em MT':'Amount in MT'} ${esc(p.name)}" type="number" min="0.01" step="0.01" inputmode="decimal" value="${(lineCents/100).toFixed(2)}"></label>`:`<button data-minus="${esc(p.id)}" aria-label="− ${esc(p.name)}">−</button><input data-quantity="${esc(p.id)}" aria-label="${t('quantity')} ${esc(p.name)}" inputmode="decimal" type="number" min="${allowsFractionalSale(p)?'0.001':'1'}" step="${allowsFractionalSale(p)?'0.001':'1'}" value="${line.quantity}"><button data-plus="${esc(p.id)}" aria-label="+ ${esc(p.name)}">+</button>`}</div><button class="remove" data-remove="${esc(p.id)}" aria-label="${t('close')} ${esc(p.name)}">×</button></div>`;
}
function sell(){return `<div class="page-heading sale-heading"><div><p class="eyebrow">PRONTO POS</p><h1 tabindex="-1">${cashierMode?(lang==='pt'?'Modo Caixa':'Cashier Mode'):t('newSale')}</h1></div><div class="sale-heading-actions"><button class="${cashierMode?'secondary':'primary'}" id="toggle-cashier-mode" aria-pressed="${cashierMode}">${cashierMode?(lang==='pt'?'Sair do Modo Caixa':'Exit Cashier Mode'):(lang==='pt'?'▣ Modo Caixa':'▣ Cashier Mode')}</button><button class="${cashierMode?'primary':'secondary'}" id="scanner">▣ ${t('scan')}</button></div></div>${!activeCash(state,cashContext())?`<p class="info-note">${lang==='pt'?'Abra o caixa antes de efectuar vendas.':'Open a register before selling.'} <button class="secondary" data-page="cash">${lang==='pt'?'Abrir caixa':'Open register'}</button></p>`:''}${cashierMode?`<div class="cashier-status" role="status"><span class="cashier-status-dot"></span><strong>${activeCash(state,cashContext())?(lang==='pt'?'Caixa aberto':'Register open'):(lang==='pt'?'Caixa fechado':'Register closed')}</strong><span>${esc(state.auth?.name||roleLabel(role))}</span></div>`:''}${cashierMode?`<div class="cashier-mobile-switch" role="group" aria-label="${lang==='pt'?'Vista do Modo Caixa':'Cashier view'}"><button type="button" data-cashier-view="products" aria-pressed="${cashierView==='products'}">${lang==='pt'?'Produtos':'Products'}</button><button type="button" data-cashier-view="cart" aria-pressed="${cashierView==='cart'}">${lang==='pt'?'Carrinho':'Basket'} (${cart.length})</button></div>`:''}<div class="sale-layout" data-cashier-view="${cashierView}"><section id="sale-products"><div class="search-box"><span>⌕</span><input id="search" aria-label="${t('search')}" placeholder="${t('search')}" value="${esc(query||selectedProductCode)}"></div><div class="chips">${['',...new Set(products().map(p=>p.category))].map(c=>`<button data-category="${esc(c)}" class="chip ${category===c?'selected':''}">${esc(c||t('all'))}</button>`).join('')}</div>${cashierFavoritesHTML()}<div class="product-grid" id="product-grid">${productCards()}</div></section><section class="panel cart" id="sale-cart" tabindex="-1"><h2>${t('cart')} <button id="clear-cart" class="text-button" ${cart.length?'':'disabled'}>${lang==='pt'?'Limpar':'Clear'}</button><span class="count">${cart.length}</span></h2><div class="cart-tools"><button class="secondary" id="hold-sale" ${cart.length?'':'disabled'}>${lang==='pt'?'Suspender venda':'Hold sale'}</button><button type="button" class="secondary" id="resume-sale" aria-haspopup="dialog">${lang==='pt'?'Vendas em espera':'Held sales'} (${holds.length})</button></div><div class="cart-lines">${cart.length?cart.map(cartSaleLine).join(''):`<div class="empty-cart"><span>▱</span><p>${t('emptyCart')}</p></div>`}</div>${cartIssues(cart,products(),state).length?`<p class="cart-validation" role="alert">${lang==='pt'?'O carrinho contém produtos indisponíveis ou quantidades inválidas. Corrija-os antes de vender.':'Some products are unavailable or have invalid quantities. Correct the basket before checkout.'}</p>`:''}<div class="checkout"><div class="total"><span>Subtotal</span><strong>${money(total())}</strong></div>${can(role,'discount')?`<label>${lang==='pt'?'Desconto (MT)':'Discount (MT)'}<input id="discount" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(discountText)}"></label>`:''}<div class="total"><span>${t('total')}</span><strong>${money(dueTotal())}</strong></div>${can(role,'customers')?`<label>${lang==='pt'?'Cliente (opcional)':'Customer (optional)'}<select id="sale-customer"><option value="">${lang==='pt'?'Venda sem cliente identificado':'Anonymous sale'}</option>${(state.customers||[]).filter(c=>c.tenantId===tenantId).map(c=>`<option value="${esc(c.id)}" ${c.id===selectedCustomerId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>`:''}<fieldset class="checkout-payment-choice"><legend>${t('payment')}</legend><div class="cashier-payments" role="group" aria-label="${t('payment')}">${[['cash',t('cash')],['mpesa','M-Pesa'],['emola','e-Mola'],['transfer',t('transfer')],['bank',t('bank')],['mixed',lang==='pt'?'Pagamento repartido':'Split payment'],['credit',lang==='pt'?'Venda a crédito':'Credit sale']].map(([key,label])=>`<button type="button" data-quick-payment="${key}" class="cashier-payment ${method===key?'selected':''}" aria-pressed="${method===key}" aria-label="${label}">${label}</button>`).join('')}</div></fieldset><div id="payment-details">${paymentDetails()}</div><p id="payment-help" class="payment-help" aria-live="polite">${paymentHelp()}</p><button id="finish" class="primary full" ${cart.length&&activeCash(state,cashContext())&&!cartIssues(cart,products(),state).length?'':'disabled'}>${t('finish')} →</button><p class="local-note">${isRemote?(lang==='pt'?'A venda será confirmada pelo servidor.':'The sale will be confirmed by the server.'):(lang==='pt'?'A venda será guardada neste dispositivo.':'The sale will be saved on this device.')}</p></div></section></div>${mobileSaleBar()}`;}
function paymentDetails(){return (method==='credit'?`<label>${lang==='pt'?'Data prevista de pagamento':'Payment due date'}<input id="debt-due-date" type="date" required min="${mozambiqueDate()}" value="${esc(debtDueDate)}"></label>`:'')+(method==='mixed'?splitFields():method==='cash'?`<label>${t('received')} (MT)<input id="received" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(received)}" placeholder="0.00"></label>${cashShortcuts()}<div class="change">${t('change')} <strong id="change">${money(Math.max(0,(cents(received)||0)-dueTotal()))}</strong></div>`:'');}
function productCards(){return products().filter(p=>matchesSaleProduct(p,query,category)).map(p=>`<button class="product-card" data-product="${p.id}" ${sellableQty(state,p)<=0?'disabled':''}><div class="product-picture">${productPhotoHTML(p,esc)}<span class="add-circle">＋</span></div><small>${esc(p.category)}</small><strong>${esc(p.name)}</strong><div><b>${money(p.price)}</b><small>/ ${esc(p.unit)}</small></div><span class="stock-count ${p.stock<=p.min?'low-stock':''}">${p.stock} ${esc(p.unit)} ${t('available')}</span></button>`).join('')||`<div class="empty-state sale-empty-results"><span aria-hidden="true">⌕</span><h2>${lang==='pt'?'Nenhum produto encontrado':'No products found'}</h2><p>${query||category?(lang==='pt'?'Experimente outra pesquisa ou categoria.':'Try another search or category.'):(lang==='pt'?'Cadastre produtos para começar a vender.':'Add products to start selling.')}</p>${(query||category)?`<button class="secondary" type="button" id="clear-product-filters">${lang==='pt'?'Limpar pesquisa':'Clear search'}</button>`:''}</div>`;}
function stock(){return `<div class="stock-import-bar"><p>${lang==='pt'?'Já tem uma lista de mercadorias?':'Already have a product list?'}</p><button type="button" class="secondary" id="import-products" ${can(role,'stock')?'':'disabled'}>⇧ ${lang==='pt'?'Importar CSV':'Import CSV'}</button></div>`+catalogPage({items:products(),state,tenantId,lang,money,remote:isRemote});}
function saleList(items){return items.length?items.map(s=>`<button class="list-row sale-row" data-receipt="${esc(s.id)}"><span class="receipt-icon">↗</span><div class="grow"><strong>#${esc(s.id.slice(0,8).toUpperCase())}</strong><small>${new Date(s.createdAt).toLocaleString(lang==='pt'?'pt-MZ':'en-GB')} · ${t(s.method)}</small></div><div class="right"><strong>${money(s.total)}</strong><small>${s.refundId?(lang==='pt'?'Devolvida':'Refunded'):t('local')}</small></div></button>`).join(''):`<div class="empty">${t('empty')}</div>`;}
function history(){return `<div class="page-heading"><div><p class="eyebrow">PRONTO POS</p><h1 tabindex="-1">${t('history')}</h1></div></div><section class="panel history-filters">
  <label>${lang==='pt'?'Pesquisar venda ou artigo':'Search sale or product'}<input id="sale-history-search" type="search" placeholder="${lang==='pt'?'Número da venda, produto, código':'Sale number, product or code'}" value="${esc(saleFilters.search)}"></label>
  <label>${t('payment')}<select id="sale-history-method">${[['all',t('all')],['cash',t('cash')],['mpesa',t('mpesa')],['emola',t('emola')],['transfer',t('transfer')],['bank',t('bank')],['mixed',lang==='pt'?'Repartido':'Mixed']].map(([value,label])=>`<option value="${value}" ${saleFilters.method===value?'selected':''}>${label}</option>`).join('')}</select></label>
  <label>${lang==='pt'?'Estado':'Status'}<select id="sale-history-status">${[['all',t('all')],['completed',lang==='pt'?'Confirmadas':'Completed'],['refunded',lang==='pt'?'Devolvidas':'Refunded']].map(([value,label])=>`<option value="${value}" ${saleFilters.status===value?'selected':''}>${label}</option>`).join('')}</select></label>
  <label>${lang==='pt'?'De (UTC)':'From (UTC)'}<input id="sale-history-from" type="date" value="${esc(saleFilters.from)}"></label>
  <label>${lang==='pt'?'Até (UTC)':'Until (UTC)'}<input id="sale-history-to" type="date" value="${esc(saleFilters.to)}"></label>
  <button id="sale-history-reset" class="secondary">${lang==='pt'?'Limpar filtros':'Clear filters'}</button>
 </section>
 <section class="panel"><div class="panel-title"><h2>${lang==='pt'?'Resultados':'Results'}</h2><span id="sale-history-count" class="result-count">${filterSaleHistory(sales(),saleFilters).length} ${lang==='pt'?'vendas':'sales'}</span></div><div id="sale-history-results" aria-live="polite">${saleList(filterSaleHistory(sales(),saleFilters))}</div></section>${can(role,'refund')?`<section class="panel refund-history"><h2>${lang==='pt'?'Devoluções integrais':'Full returns'}</h2><p class="info-note">${lang==='pt'?'Confirme o reembolso manual ao cliente antes de registar a devolução.':'Confirm manual repayment to the customer before recording the return.'}</p>${sales().filter(s=>!s.refundId).map(s=>`<div class="list-row"><div class="grow"><strong>#${esc(s.id.slice(0,8))}</strong><small>${money(s.total)}</small></div><button class="secondary" data-refund="${esc(s.id)}">${lang==='pt'?'Devolver':'Return'}</button></div>`).join('')||`<p class="empty">${t('noData')}</p>`}</section>`:''}<p class="info-note">${t('syncNote')}</p>`;}
function team(){return peoplePage({items:state.members.filter(m=>m.tenantId===tenantId),state,tenantId,lang,roleLabel,remote:isRemote});}
function settings(){if(isRemote)return remoteSettings();return `<div class="page-heading"><div><h1 tabindex="-1">${t('settings')}</h1><p>${t('account')}</p></div></div><section class="panel settings-panel"><label>${t('business')}<select id="tenant">${state.tenants.map(b=>`<option value="${b.id}" ${b.id===tenantId?'selected':''}>${esc(b.name)}</option>`).join('')}</select></label><label>${t('role')}<select id="role">${roles.map(r=>`<option value="${r}" ${r===role?'selected':''}>${roleLabel(r)}</option>`).join('')}</select></label><label>${t('language')}<select id="lang"><option value="pt" ${lang==='pt'?'selected':''}>Português de Moçambique</option><option value="en" ${lang==='en'?'selected':''}>English</option></select></label><p class="info-note">${t('syncNote')}</p><small>${t('device')}: ${deviceId.slice(0,8)}</small>${installPrompt?`<button id="install" class="primary">${t('install')}</button>`:''}</section>`;}

function updateProductResults(){const grid=document.querySelector('#product-grid');if(!grid)return;grid.innerHTML=productCards();bindProductCards();}
function bindProductCards(){
 document.querySelectorAll('#product-grid [data-product]').forEach(b=>b.onclick=()=>chooseSaleProduct(b.dataset.product));
 click('clear-product-filters',()=>{query='';selectedProductCode='';category='';render({focusSearch:true});});
}
function chooseSaleProduct(id){
 const product=products().find(p=>p.id===id);
 if(!product||!addCart(id,false))return;
 // Show the registered code in the search field without narrowing the catalogue.
 query='';selectedProductCode=product.code||'';
 render();
}

function bindSearch(){
 const search=document.querySelector('#search');
 if(!search)return;
 search.onfocus=()=>{if(selectedProductCode&&!query)search.select();};
 search.oninput=()=>{selectedProductCode='';query=search.value;updateProductResults();};
 search.onkeydown=e=>{
  if(e.key!=='Enter')return;
  const code=search.value.trim();
  if(!code){e.preventDefault();return;}
  const product=productByExactCode(products(),code);
  if(!product)return toast(t('notFound'));
  e.preventDefault();
  if(addCart(product.id,false)){query='';selectedProductCode='';render({focusSearch:true});beep();}
 };
 bindProductCards();
}
function setCheckoutPayment(next){
 if(saleInFlight||!['cash','mpesa','emola','transfer','bank','mixed','credit'].includes(next))return;
 if(method===next)return;
 method=next;received='';
 document.querySelectorAll('[data-quick-payment]').forEach(button=>{
  const selected=button.dataset.quickPayment===method;
  button.classList.toggle('selected',selected);
  button.setAttribute('aria-pressed',String(selected));
 });
 const details=document.querySelector('#payment-details');
 if(details){details.innerHTML=paymentDetails();bindCheckoutFields();}
 updatePaymentMessage();
 if(method==='cash'&&cashierMode&&cashierView==='cart')document.querySelector('#received')?.focus({preventScroll:true});
}
function updatePaymentMessage(){
 const help=document.querySelector('#payment-help');
 if(help)help.textContent=paymentHelp();
}
function updateMixedFields(){
 if(method!=='mixed')return;
 const amount=cashNeeded(),visible=amount>0;
 const receivedBox=document.querySelector('#mixed-cash-received'),changeBox=document.querySelector('#mixed-change');
 if(receivedBox)receivedBox.hidden=!visible;
 if(changeBox)changeBox.hidden=!visible;
 if(!visible){received='';const field=document.querySelector('#received');if(field)field.value='';}
 const change=document.querySelector('#change');
 if(change)change.textContent=money(Math.max(0,(cents(received)||0)-amount));
 updatePaymentMessage();
}
function bindCheckoutFields(){
 const debtDate=document.querySelector('#debt-due-date');
 if(debtDate)debtDate.onchange=()=>{debtDueDate=debtDate.value;saveDraft();};
 const amount=document.querySelector('#received');
 if(amount)amount.oninput=()=>{
  received=amount.value;
  const change=document.querySelector('#change');
  if(change)change.textContent=money(Math.max(0,(cents(received)||0)-cashNeeded()));
  updatePaymentMessage();
  saveDraft();
 };
 document.querySelectorAll('[data-split]').forEach(field=>field.oninput=()=>{
  mixed[field.dataset.split]=field.value;
  updateMixedFields();
 });
 document.querySelectorAll('[data-cash-amount]').forEach(button=>button.onclick=()=>{
  received=button.dataset.cashAmount;
  const field=document.querySelector('#received');
  if(field){field.value=received;field.focus({preventScroll:true});}
  const change=document.querySelector('#change');
  if(change)change.textContent=money(Math.max(0,(cents(received)||0)-cashNeeded()));
  updatePaymentMessage();
  saveDraft();
 });
}

function bind(){bindOfflineSettings({getState:()=>state,getTenantId:()=>tenantId,lang,modal,toast,render,sync:async()=>{const result=await syncOfflineSales();state=await read();return result;}});bindBranchActions({getState:()=>state,getTenantId:()=>tenantId,lang,money,remote:isRemote,submit:async(path,body)=>{state=await remoteAction(path,body);return state;},switchBranch:switchTenant,render,modal,toast});document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));click('mobile-more',moreMenu);bindAdmin();bindCash();bindSaleHistory();bindAlertActions({getState:()=>state,getTenantId:()=>tenantId,getRole:()=>role,lang,remote:isRemote,submit:async(path,body)=>{state=await remoteAction(path,body);return state;},apply:async mutator=>{state=await update(mutator);return state;},reload:async()=>{state=await read();render();},render,modal,toast,openStock:async(id,mode)=>{if(!can(role,'stock'))return;await navigate('stock');const dataset=mode==='receive'?'restock':'batches';const button=[...document.querySelectorAll(mode==='receive'?'[data-restock]':'[data-batches]')].find(node=>node.dataset[dataset]===id);button?.click();}});bindDebtActions({getState:()=>state,getTenantId:()=>tenantId,getRole:()=>role,lang,money,remote:isRemote,submit:async(path,body)=>{state=await remoteAction(path,body);return state;},apply:async fn=>{state=await update(fn);return state;},render,modal,toast,cashContext:cashContext()});bindCommercial({page,getState:()=>state,getTenantId:()=>tenantId,lang,money,save:async(route,body)=>{state=isRemote?await remoteAction(route,body):await update(current=>route==='customers'?saveCustomer(current,tenantId,body):route==='purchases'?recordPurchase(current,tenantId,body,state.auth?.id||'demo-'+role):route==='expenses'?recordExpense(current,tenantId,body,state.auth?.id||'demo-'+role):current);return state;},modal,render,toast});document.querySelectorAll('[data-refund]').forEach(b=>b.onclick=()=>refundForm(b.dataset.refund));click('logout',async()=>{
 if(offlinePending())return toast(lang==='pt'?'Sincronize ou resolva as vendas provisórias antes de terminar sessão.':'Synchronize or resolve provisional sales before signing out.');
 if(!navigator.onLine)return toast(lang==='pt'?'Ligue-se à internet para terminar a sessão.':'Connect to the internet before signing out.');
 try{await api('logout',{});await eraseOffline();location.reload();}catch{toast(t('saveError'));}
});click('sessions',sessionsModal);document.querySelector('#language').onclick=()=>setLang(lang==='pt'?'en':'pt');document.querySelectorAll('[data-quick-payment]').forEach(b=>b.onclick=()=>setCheckoutPayment(b.dataset.quickPayment));document.querySelectorAll('[data-product]').forEach(b=>b.onclick=()=>chooseSaleProduct(b.dataset.product));document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;selectedProductCode='';const searchField=document.querySelector('#search');if(searchField)searchField.value=query;document.querySelectorAll('[data-category]').forEach(other=>other.classList.toggle('selected',other.dataset.category===category));updateProductResults();});bindSearch();
document.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>adjust(b.dataset.minus,-1));document.querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>adjust(b.dataset.plus,1));document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{cart=cart.filter(l=>l.productId!==b.dataset.remove);render();});document.querySelectorAll('[data-quantity]').forEach(input=>input.onchange=()=>{const p=products().find(p=>p.id===input.dataset.quantity);const q=Number(input.value);if(!p||p.active===false||!Number.isFinite(q)||q<=0||q>sellableQty(state,p)||Math.abs(q*1000-Math.round(q*1000))>0.00001||(!allowsFractionalSale(p)&&!Number.isInteger(q))){toast(t('stockError'));render();return;}const entry=cart.find(l=>l.productId===p.id);if(!entry){toast(t('stockError'));render();return;}entry.quantity=q;render();});document.querySelectorAll('[data-value-mode]').forEach(button=>button.onclick=()=>{const id=button.dataset.valueMode;if(valueModeProducts.has(id))valueModeProducts.delete(id);else valueModeProducts.add(id);render();});document.querySelectorAll('[data-sale-value]').forEach(input=>input.onchange=()=>{const p=products().find(p=>p.id===input.dataset.saleValue),entry=cart.find(x=>x.productId===input.dataset.saleValue);try{const amount=cents(input.value);if(!Number.isSafeInteger(amount)||amount<=0)throw Error('amount_invalid');const qty=quantityFromValueCents({priceCents:p.price,amountCents:amount,product:p,available:sellableQty(state,p)});if(!entry)throw Error('quantity_invalid');entry.quantity=qty;render();}catch(error){toast(error.message==='amount_unrepresentable'?(lang==='pt'?'Valor incompatível com a quantidade mínima deste produto. Use outro montante ou venda por quantidade.':'Amount cannot be represented at this product’s quantity precision.'):t('stockError'));render();}});const customer=document.querySelector('#sale-customer');if(customer)customer.onchange=()=>{selectedCustomerId=customer.value;saveDraft();};bindCheckoutFields();click('finish',finish);click('hold-sale',holdSale);click('resume-sale',showHeldSales);const disc=document.querySelector('#discount');if(disc)disc.onchange=()=>{discountText=disc.value;render();};click('clear-cart',clearCart);click('mobile-cart',()=>{if(cashierMode){cashierView=cashierView==='cart'?'products':'cart';render();const target=document.querySelector(cashierView==='cart'?'#sale-cart':'#search');target?.focus({preventScroll:true});}else{document.querySelector('#sale-cart').scrollIntoView({behavior:'smooth',block:'start'});document.querySelector('#sale-cart').focus();}});click('toggle-cashier-mode',()=>{cashierMode=!cashierMode;cashierView='products';localStorage.setItem('pronto-cashier-mode',cashierMode?'1':'0');render();if(cashierMode)document.querySelector('#search')?.focus({preventScroll:true});});document.querySelectorAll('button[data-cashier-view]').forEach(button=>button.onclick=()=>{cashierView=button.dataset.cashierView;render();if(cashierView==='products')document.querySelector('#search')?.focus({preventScroll:true});else document.querySelector('#sale-cart')?.focus({preventScroll:true});});click('scanner',scanner);click('add-product',productForm);click('import-products',importProductsForm);click('add-business',businessForm);click('add-member',memberForm);click('install',async()=>{await installPrompt.prompt();installPrompt=null;render();});document.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>receipt(sales().find(s=>s.id===b.dataset.receipt)));document.querySelectorAll('[data-restock]').forEach(b=>b.onclick=()=>restock(b.dataset.restock));document.querySelectorAll('[data-tenant]').forEach(b=>b.onclick=()=>switchTenant(b.dataset.tenant));const tenantSelect=document.querySelector('#tenant');if(tenantSelect)tenantSelect.onchange=()=>switchTenant(tenantSelect.value);const roleSelect=document.querySelector('#role');if(roleSelect)roleSelect.onchange=()=>{role=roleSelect.value;restoreDraft();restoreHolds();page='home';render();};const language=document.querySelector('#lang');if(language)language.onchange=()=>setLang(language.value);bindManagement({getState:()=>state,getProducts:products,getTenantId:()=>tenantId,apply:async mutator=>{state=await update(mutator);return state;},submit:async(path,body)=>{state=await remoteAction(path,body);return state;},reload:async()=>{state=await read();render();},render,modal,toast,lang,remote:isRemote,roles,roleLabel,money});}
function click(id,fn){const node=document.getElementById(id);if(node)node.onclick=fn;}
function setLang(value){lang=value;localStorage.setItem('pronto-language',lang);render();}
async function switchTenant(id){if(isRemote){try{state=role==='owner'&&state.branchGroup?await selectBranch(id):await selectTenant(id);}catch{toast(t('saveError'));return;}}tenantId=id;role=isRemote?state.auth.role:'owner';inspectingBusiness=role==='super';cart=[];query='';selectedProductCode='';category='';received='';selectedCustomerId='';restoreDraft();restoreHolds();page='home';window.history.pushState(null,'',`${location.pathname}${location.search}#home`);render();}
function addCart(id,redraw=true){if(saleInFlight)return;if(!can(role,'sell'))return toast(t('permission'));const p=products().find(p=>p.id===id);const line=cart.find(l=>l.productId===id);const available=p?sellableQty(state,p)-(line?.quantity||0):0;const increment=p&&['m','m²','kg','g','l','ml'].includes(p.unit)?Math.min(1,available):1;if(!p||p.active===false||available<=0||increment>available)return toast(t('stockError'));if(line)line.quantity=Math.round((line.quantity+increment)*1000)/1000;else cart.push({productId:id,quantity:increment});if(redraw)render({focusSearch:query.trim().length>0});return true;}
function adjust(id,delta){const line=cart.find(l=>l.productId===id);const p=products().find(p=>p.id===id);if(!line||!p||p.active===false){toast(t('stockError'));render();return;}const qty=line.quantity+delta;if(qty<=0)cart=cart.filter(l=>l!==line);else if(qty<=sellableQty(state,p))line.quantity=qty;else toast(t('stockError'));render();}
async function finish(){
 if(saleInFlight||!cart.length)return;
 if(cartIssues(cart,products(),state).length){toast(lang==='pt'?'Corrija os produtos ou quantidades do carrinho antes de continuar.':'Correct unavailable products or invalid quantities before checkout.');return;}
 if(!activeCash(state,cashContext())){toast(lang==='pt'?'Abra o caixa antes de vender.':'Open your register first.');await navigate('cash');return;}
 if(isRemote&&!navigator.onLine&&(!offlineUnlocked()||method!=='cash'||selectedCustomerId||Number(discountText)>0)){
  toast(lang==='pt'?'Offline autenticado: apenas vendas em dinheiro, sem descontos e com acesso offline previamente activado.':'Authenticated offline mode: cash sales only, without discounts, and offline access must be activated beforehand.');return;
 }
 const discount=discountAmount(),net=total()-discount,parts=method==='mixed'?splitParts():undefined;
 if(!Number.isSafeInteger(discount)||discount<0||net<=0){toast(lang==='pt'?'Desconto inválido.':'Invalid discount.');return;}
 if(discount>0&&!can(role,'discount')){toast(t('permission'));return;}
 if(parts&&(parts.length<2||parts.some(p=>!Number.isSafeInteger(p.amount))||parts.reduce((n,p)=>n+p.amount,0)!==net)){toast(lang==='pt'?'A soma dos meios deve coincidir com o total.':'Payment amounts must match the total.');return;}
 if(method==='credit'){try{checkNewDebt(state,tenantId,selectedCustomerId,net,debtDueDate);}catch(error){const pt={debt_customer_required:'Seleccione um cliente para esta venda a crédito.',debt_limit:'Limite autorizado insuficiente. Solicite ao proprietário ou gerente que actualize o limite.',debt_blocked:'Este cliente está bloqueado para vendas a crédito.',debt_due_date:'Indique uma data de pagamento válida.',debt_overdue:'Este cliente tem dívidas vencidas. Regularize antes de conceder novo crédito.'};toast(lang==='pt'?(pt[error.message]||t('saveError')):'Credit sale not authorised. Check the customer, limit and due date.');return;}}
 const cash=method==='cash'?net:method==='mixed'?(parts.find(p=>p.method==='cash')?.amount||0):0,tender=cents(received);
 if(cash&&(!Number.isSafeInteger(tender)||tender<cash)){toast(t('receivedError'));return;}
 const receivedAmount=cash?tender:0;
 const fp=JSON.stringify({tenantId,cart,method,discount,parts,receivedAmount,customerId:selectedCustomerId||null,debtDueDate:method==='credit'?debtDueDate:null});
 if(fp!==pendingSaleFingerprint){pendingSaleId=crypto.randomUUID();pendingSaleFingerprint=fp;}
 const id=pendingSaleId,button=document.querySelector('#finish');saleInFlight=true;button.disabled=true;button.setAttribute('aria-busy','true');
 document.querySelectorAll('main button,main input,main select,.mobile-nav button,.sidebar button,header button').forEach(node=>node.disabled=true);
 button.innerHTML=`<span class="button-spinner" aria-hidden="true"></span>${lang==='pt'?'A guardar a venda…':'Saving sale…'}`;
 try{
  if(!state.sales.some(s=>s.id===id))state=await update(current=>{
   const next=createSale(current,{tenantId,role,cart,method:method==='mixed'?'cash':method,payments:parts,discount,customerId:selectedCustomerId||null,debtDueDate:method==='credit'?debtDueDate:null,received:receivedAmount,deviceId,id,userId:state.auth?.id||`demo-${role}`});
   return isRemote?next:attachCashSale(next,cashContext(),id);
  });
  lastSale=state.sales.find(s=>s.id===id);cart=[];received='';debtDueDate='';selectedCustomerId='';discountText='0';mixed={cash:'',mpesa:'',emola:'',transfer:'',bank:''};pendingSaleId='';pendingSaleFingerprint='';
  render();if(cashierMode)cashierView='products';toast(lastSale?.syncStatus==='pending'?(lang==='pt'?'Venda guardada neste dispositivo, pendente de sincronização.':'Sale stored on this device, pending synchronization.'):t('success'));receipt(lastSale);const receiptDialog=document.querySelector('#modal');if(receiptDialog&&cashierMode)receiptDialog.addEventListener('close',()=>{if(page==='sell')document.querySelector('#search')?.focus({preventScroll:true});},{once:true});
 }catch(error){toast(error.message==='cash_not_open'?(lang==='pt'?'Abra o caixa antes de vender.':'Open a register before selling.'):t('saveError'));render();}
 finally{saleInFlight=false;}
}
function modal(content){const d=document.querySelector('#modal');d.innerHTML=`<button class="modal-close" id="close-modal" aria-label="${t('close')}">×</button>${content}`;d.showModal();document.querySelector('#close-modal').onclick=()=>d.close();queueMicrotask(()=>{if(d.classList.contains('scanner-dialog'))d.querySelector('#scanner-heading')?.focus({preventScroll:true});else d.querySelector('form input:not([type="hidden"]),form select,form textarea')?.focus({preventScroll:true});});d.onclose=stopCamera;return d;}
function field(key,type='text',extra=''){return `<label>${t(key)}<input name="${key}" type="${type}" ${extra} required></label>`;}
function importProductsForm(){if(!can(role,'stock'))return toast(t('permission'));const en=lang==='en';const d=modal(`<h2>${en?'Import products from CSV':'Importar produtos por CSV'}</h2><p class="form-hint">${en?'Use a UTF-8 .csv file with a header. Required: nome, categoria, preco. Optional: codigo, unidade, stock, minimo, validade. Prices in MT. Maximum 200 products.':'Use um ficheiro .csv UTF-8 com cabeçalho. Obrigatórios: nome, categoria, preco. Opcionais: codigo, unidade, stock, minimo, validade. Preços em MT. Máximo de 200 produtos.'}</p><p class="form-hint"><strong>${en?'Example':'Exemplo'}:</strong> nome;categoria;preco;codigo;unidade;stock;minimo;validade</p><form id="import-products-form"><label>${en?'Choose a CSV file':'Escolher ficheiro CSV'}<input name="csv" type="file" accept=".csv,text/csv" required></label><div id="import-preview" role="status" aria-live="polite"></div><button type="submit" class="primary full" disabled>${en?'Import valid products':'Importar produtos válidos'}</button></form>`);const f=d.querySelector('form'),preview=d.querySelector('#import-preview'),button=f.querySelector('button[type="submit"]');let batch=[];f.querySelector('[name="csv"]').onchange=async event=>{batch=[];button.disabled=true;const file=event.target.files?.[0];if(!file)return;try{if(file.size>300000)throw Error('csv_size');const parsed=parseProductCSV(await file.text(),products().map(p=>p.code));batch=parsed.products;preview.textContent=`${parsed.products.length} ${en?'valid products':'produtos válidos'} · ${parsed.errors.length} ${en?'invalid/duplicate rows':'linhas inválidas ou duplicadas'}${parsed.errors.length?' ('+parsed.errors.slice(0,12).join(', ')+')':''}`;button.disabled=!batch.length;}catch{preview.textContent=en?'Invalid CSV. Check the file and column headers.':'CSV inválido. Verifique o ficheiro e os cabeçalhos.';}};f.onsubmit=async event=>{event.preventDefault();if(!batch.length)return;button.disabled=true;let saved=0;for(const product of batch){try{state=await update(current=>addProduct(current,tenantId,product));saved++;}catch{break;}}d.close();render();toast(`${saved}/${batch.length} ${en?'products imported':'produtos importados'}${saved<batch.length?(en?' — check remaining rows.':' — verifique as linhas restantes.'):''}`);};}
function productForm(){if(!can(role,'stock'))return toast(t('permission'));const d=modal(`<h2>${t('add')}</h2><form id="product-form" class="product-form-organized"><fieldset class="form-section"><legend>${lang==='pt'?'Identificação':'Identification'}</legend>${field('name','text','maxlength="100"')}${field('category','text','maxlength="60"')}${categorySuggestionsHTML(tenant().type,lang)}<label>${t('code')}<input name="code" maxlength="80" inputmode="text" autocomplete="off" placeholder="${esc(nextProductCode(state,tenantId).code)}"></label><p class="form-hint">${lang==='pt'?'Se deixar em branco, o sistema atribui automaticamente um código único ao guardar. Pode indicar o código de barras de fábrica, se existir.':'Leave empty to automatically assign a unique product code. You may enter an existing manufacturer barcode.'}</p><p class="form-hint">${lang==='pt'?'Pode usar um leitor de código de barras USB/Bluetooth: seleccione o campo e leia o código.':'USB/Bluetooth barcode reader: focus the field and scan.'}</p></fieldset><fieldset class="form-section"><legend>${lang==='pt'?'Preço e quantidades':'Price and quantities'}</legend><div class="form-grid">${field('price','number','min="0.01" step="0.01" inputmode="decimal"')}<label>${t('unit')}<select name="unit">${units.map(u=>`<option>${esc(u)}</option>`).join('')}</select></label>${field('stockLabel','number','min="0" step="0.001" value="0"')}${field('min','number','min="0" step="0.001" value="0"')}</div><label class="fractional-control"><input type="checkbox" name="allowFractional"> ${lang==='pt'?'Permite venda fraccionada':'Allow fractional sales'}</label><p class="form-hint">${lang==='pt'?'Active para vender parte de um kg, litro ou metro por quantidade ou por valor (MT). Para artigos por unidade, mantenha desactivada.':'Enable for divisible products to sell by quantity or value.'}</p><label>${lang==='pt'?'Data de validade (opcional)':'Expiry date (optional)'}<input type="date" name="expiryDate" aria-describedby="product-expiry-help"></label><p class="form-hint" id="product-expiry-help">${lang==='pt'?'Deixe em branco se o produto não tiver data de validade.':'Leave blank if this product has no expiry date.'}</p><p class="form-hint">${lang==='pt'?'Para controlar várias validades, crie o produto com stock 0 e depois use Receber lote.':'For multiple expiry dates, create the product with stock 0 and use Receive batch.'}</p></fieldset><fieldset class="form-section"><legend>${lang==='pt'?'Fotografia':'Photograph'}</legend>${photoFieldHTML('',lang==='en',false)}</fieldset><button class="primary full">${t('save')}</button></form>`);bindCategorySuggestions(d.querySelector('#product-form'));const unitField=d.querySelector('[name="unit"]'),fractionField=d.querySelector('[name="allowFractional"]');const updateFractionUnit=()=>{fractionField.disabled=!allowsFractionalSale({unit:unitField.value,allowFractional:true});if(fractionField.disabled)fractionField.checked=false;};unitField.addEventListener('change',updateFractionUnit);updateFractionUnit();bindProductPhoto(d.querySelector('#product-form'),()=>toast(lang==='pt'?'Não foi possível ler a fotografia. Use uma imagem até 8 MB.':'Could not read the photo. Use an image up to 8 MB.'));document.querySelector('#product-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const button=e.target.querySelector('button[type="submit"]')||e.target.querySelector('button.primary');button.disabled=true;try{const photo=await photoFromForm(e.target);const existingIds=new Set(products().map(p=>p.id));state=await update(current=>addProduct(current,tenantId,{name:f.get('name').trim(),category:f.get('category').trim(),code:f.get('code').trim(),price:Math.round(Number(f.get('price'))*100),unit:f.get('unit'),allowFractional:f.has('allowFractional'),stock:Number(f.get('stockLabel')),min:Number(f.get('min')),expiryDate:String(f.get('expiryDate')||''),photo,emoji:'📦'}));const registered=products().find(p=>!existingIds.has(p.id));d.close();render();if(registered)toast((lang==='pt'?'Produto registado com o código: ':'Product registered with code: ')+registered.code,'success');}catch{toast(t('productError'));}finally{if(d.open)button.disabled=false;}};}
function businessForm(){const d=modal(`<h2>${t('createBusiness')}</h2><p>${t('noLogin')}</p><form id="business-form">${field('name','text','maxlength="100"')}<label>${t('type')}<select name="type">${['Mercearia','Ferragem','Cosméticos','Boutique','Papelaria','Comércio geral'].map(value=>`<option value="${value}">${esc(lang==='en'?({'Mercearia':'Grocery','Ferragem':'Hardware','Cosméticos':'Cosmetics','Boutique':'Boutique','Papelaria':'Stationery','Comércio geral':'General retail'}[value]):value)}</option>`).join('')}</select></label>${field('ownerName','text','maxlength="100"')}<button class="primary full">${t('save')}</button></form>`);document.querySelector('#business-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if([...f.values()].some(v=>!v.trim()))return toast(t('invalid'));const id=crypto.randomUUID();const submit=e.target.querySelector('button');submit.disabled=true;try{state=await update(current=>({...current,tenants:[...current.tenants,{id,name:f.get('name').trim(),type:f.get('type').trim(),owner:f.get('ownerName').trim()}],members:[...current.members,{id:crypto.randomUUID(),tenantId:id,name:f.get('ownerName').trim(),role:'owner'}]}));d.close();render();if(isRemote){credentials(state.onboarding);delete state.onboarding;}}catch{submit.disabled=false;toast(t('saveError'));}};}
function memberForm(){if(!can(role,'team'))return toast(t('permission'));const d=modal(`<h2>${t('createMember')}</h2><p>${t('noLogin')}</p><form id="member-form">${field('name','text','maxlength="100"')}<label>${t('role')}<select name="role">${roles.filter(r=>r!=='owner').map(r=>`<option value="${r}">${roleLabel(r)}</option>`).join('')}</select></label><button class="primary full">${t('save')}</button></form>`);document.querySelector('#member-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if(!f.get('name').trim())return toast(t('invalid'));const submit=e.target.querySelector('button');try{submit.disabled=true;state=await update(current=>({...current,members:[...current.members,{id:crypto.randomUUID(),tenantId,name:f.get('name').trim(),role:f.get('role'),active:true}]}));d.close();render();if(isRemote){credentials(state.onboarding);delete state.onboarding;}}catch{submit.disabled=false;toast(t('saveError'));}};}
function restock(id){if(!can(role,'stock'))return toast(t('permission'));const d=modal(`<h2>${t('restock')}</h2><form id="stock-form">${field('restockQty','number','min="0.001" step="0.001" inputmode="decimal"')}<button class="primary full">${t('save')}</button></form>`);document.querySelector('#stock-form').onsubmit=async e=>{e.preventDefault();const q=Number(new FormData(e.target).get('restockQty'));const p=products().find(p=>p.id===id);if(!Number.isFinite(q)||q<=0||(['un','caixa','pacote','saco','rolo','par','conjunto'].includes(p.unit)&&!Number.isInteger(q)))return toast(t('invalid'));try{state=await update(current=>({...current,products:current.products.map(p=>p.id===id&&p.tenantId===tenantId?{...p,stock:Math.round((p.stock+q)*1000)/1000}:p)}));d.close();render();if(isRemote){credentials(state.onboarding);delete state.onboarding;}}catch{toast(t('saveError'));}};}
function receipt(s){if(!s)return;modal(`<div class="receipt"><img src="/icon.svg" alt="Pronto POS"><h2>${esc(tenant().name)}</h2><p>${t('receipt')} · #${esc(s.id.slice(0,8).toUpperCase())}</p>${s.syncStatus==='pending'?`<p class="offline-provisional"><strong>${lang==='pt'?'VENDA PROVISÓRIA — NÃO CONFIRMADA':'PROVISIONAL SALE — NOT CONFIRMED'}</strong><br>${lang==='pt'?'Aguarda sincronização com o servidor.':'Awaiting server synchronization.'}</p>`:''}${s.customerId?`<p>${lang==='pt'?'Cliente':'Customer'}: ${esc((state.customers||[]).find(c=>c.id===s.customerId)?.name||'—')}</p>`:''}${s.lines.map(l=>`<div class="list-row"><div>${esc(l.name)}<small>${l.quantity} ${esc(l.unit)} × ${money(l.price)}</small></div><strong>${money(l.total)}</strong></div>`).join('')}<div class="receipt-payments">${s.discount?`<p>Subtotal: ${money(s.subtotal)} · ${lang==='pt'?'Desconto':'Discount'}: ${money(s.discount)}</p>`:''}${(s.payments||[{method:s.method,amount:s.total}]).map(p=>`<div><span>${p.method==='credit'?(lang==='pt'?'Crédito':'Credit'):t(p.method)}</span><strong>${money(p.amount)}</strong></div>`).join('')}</div><div class="total">${t('total')}<strong>${money(s.total)}</strong></div><p>${s.method==='credit'?(lang==='pt'?'Venda a crédito':'Credit sale'):s.method==='mixed'?(lang==='pt'?'Pagamento repartido':'Split payment'):t(s.method)}${s.method==='credit'?' · '+(lang==='pt'?'Pagar até':'Due by')+': '+esc(s.debtDueDate||'—'):' · '+t('received')+': '+money(s.received)}<br>${t('change')}: ${money(s.change)}</p><small>${t('localOnly')}</small><button id="share-receipt" class="primary full">${t('share')}</button><button id="print-receipt" class="secondary full">${t('print')}</button></div>`);click('print-receipt',()=>{
 try{
  const html=legacyReceiptHTML({sale:s,tenantId,tenantName:tenant().name,customerName:(state.customers||[]).find(c=>c.id===s.customerId&&c.tenantId===tenantId)?.name||'—',money,lang,methodLabel:method=>method==='credit'?(lang==='pt'?'Crédito':'Credit'):method==='mixed'?(lang==='pt'?'Pagamento repartido':'Split payment'):t(method)});
  if(!openLegacyDocument(html,{lang}))toast(lang==='pt'?'Autorize a janela de impressão.':'Allow the print window.');
 }catch{toast(t('saveError'));}
});click('share-receipt',async()=>{const text=[tenant().name,s.syncStatus==='pending'?(lang==='pt'?'VENDA PROVISÓRIA — NÃO CONFIRMADA':'PROVISIONAL SALE — NOT CONFIRMED'):'',t('receipt'),...s.lines.map(l=>`${l.name}: ${l.quantity} ${l.unit} — ${money(l.total)}`),`${t('total')}: ${money(s.total)}`,s.method==='credit'?(lang==='pt'?'Venda a crédito. Data limite: ':'Credit sale. Due: ')+(s.debtDueDate||'—'):'',t('localOnly')].join('\n');try{if(navigator.share)await navigator.share({title:'Pronto POS',text});else{await navigator.clipboard.writeText(text);toast(lang==='pt'?'Comprovativo copiado.':'Receipt copied.');}}catch(error){if(error.name!=='AbortError')toast(t('saveError'));}});}
function beep(){try{audio ||= new (window.AudioContext||window.webkitAudioContext)();audio.resume();const oscillator=audio.createOscillator();const gain=audio.createGain();oscillator.connect(gain);gain.connect(audio.destination);oscillator.frequency.value=1050;gain.gain.setValueAtTime(.12,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.13);oscillator.start();oscillator.stop(audio.currentTime+.14);navigator.vibrate?.(60);}catch{/* Visual confirmation remains available. */}}
function stopCamera(){
 cameraGeneration++;
 clearTimeout(scanTimer);scanTimer=null;
 const current=stream;stream=null;
 current?.getTracks().forEach(track=>track.stop());
 const video=document.querySelector('#camera');if(video)video.srcObject=null;
 scannerTorchOn=false;
}
async function scanner(){
 stopCamera();
 const en=lang==='en';
 const d=modal(`<h2 id="scanner-heading" tabindex="-1">${t('scan')}</h2>
  <p class="scanner-intro">${en?'Point the rear camera at the barcode. The horizontal frame makes scanning easier.':'Aponte a câmara traseira para o código de barras. O enquadramento horizontal facilita a leitura.'}</p>
  <div class="scanner-viewfinder" id="scanner-viewfinder">
   <video id="camera" autoplay muted playsinline aria-label="${en?'Landscape camera preview':'Pré-visualização horizontal da câmara'}"></video>
   <div class="scanner-guide" aria-hidden="true"><span></span></div>
   <button type="button" id="scanner-fullscreen" class="scanner-fullscreen" aria-label="${en?'Expand landscape preview':'Expandir pré-visualização horizontal'}" title="${en?'Full screen':'Ecrã inteiro'}">⛶</button>
  </div>
  <p class="scanner-status" id="camera-status" role="status" aria-live="polite">${en?'Starting rear camera…':'A iniciar a câmara traseira…'}</p>
  <div class="scanner-toolbar">
   <button type="button" class="secondary" id="scanner-flip">${en?'Switch camera':'Trocar câmara'}</button>
   <button type="button" class="secondary" id="scanner-torch" hidden>${en?'Turn on light':'Ligar luz'}</button>
   <button type="button" class="secondary" id="scanner-restart" hidden>${en?'Restart camera':'Reiniciar câmara'}</button>
  </div>
  <form id="barcode-form" autocomplete="off"><label>${t('manual')}<input name="barcode" maxlength="120" inputmode="text" autocomplete="off" required></label><button class="primary full">${t('lookup')}</button></form>
  <button type="button" id="scanner-done" class="secondary full">${en?'Finish scanning':'Concluir leitura'}</button>`);
 d.classList.add('scanner-dialog');
 const view=d.querySelector('#scanner-viewfinder'),video=d.querySelector('#camera'),indicator=d.querySelector('#camera-status');
 const flipButton=d.querySelector('#scanner-flip'),torchButton=d.querySelector('#scanner-torch'),restartButton=d.querySelector('#scanner-restart');
 let cameraFacing='environment',readCount=0,lastDetected=null,detector=null;
 const status=(message,state='info')=>{if(d.open){indicator.textContent=message;indicator.dataset.state=state;}};
 const lookup=(code,automatic=false)=>{
  const value=String(code||'').trim();
  const p=products().find(p=>p.active!==false&&p.code===value);
  if(!p){status(en?'Barcode not registered. Enter another code.':'Código não cadastrado. Tente outro código.','error');return false;}
  if(!addCart(p.id,false)){status(en?'Product unavailable or insufficient stock.':'Produto indisponível ou sem stock suficiente.','error');return false;}
  readCount++;beep();
  status(`${en?'Added':'Adicionado'}: ${p.name} · ${money(p.price)} · ${readCount} ${en?'scanned':'lidos'}`,'success');
  if(!automatic)d.querySelector('input[name="barcode"]').value='';
  return true;
 };
 d.querySelector('#barcode-form').onsubmit=event=>{event.preventDefault();lookup(new FormData(event.target).get('barcode'));};
 d.querySelector('#scanner-done').onclick=()=>d.close();
 d.querySelector('#scanner-fullscreen').onclick=async()=>{
  try{
   if(document.fullscreenElement===view){await document.exitFullscreen();return;}
   if(typeof view.requestFullscreen!=='function')throw Error('unsupported');
   await view.requestFullscreen();
   try{await screen.orientation?.lock?.('landscape');}catch{/* An embedded mobile preview may refuse screen locking. */}
  }catch{status(en?'Fullscreen may be blocked in the preview. Rotate your phone if necessary.':'O ecrã inteiro pode estar bloqueado na prévia. Rode o telemóvel, se necessário.');}
 };
 torchButton.onclick=async()=>{
  const track=stream?.getVideoTracks()[0];
  if(!track)return;
  try{
   await track.applyConstraints({advanced:[{torch:!scannerTorchOn}]});
   scannerTorchOn=!scannerTorchOn;
   torchButton.textContent=scannerTorchOn?(en?'Turn off light':'Desligar luz'):(en?'Turn on light':'Ligar luz');
  }catch{status(en?'This camera does not allow switching the light.':'Esta câmara não permite activar a luz.');}
 };
 const scanningSurface=document.createElement('canvas');scanningSurface.width=960;scanningSurface.height=540;
 const surface=scanningSurface.getContext('2d',{willReadFrequently:true});
 const scan=async(generation)=>{
  if(!d.open||!stream||generation!==cameraGeneration||document.hidden)return;
  try{
   if(detector&&video.readyState>=2&&surface){
    const crop=visibleCameraCrop(video.videoWidth,video.videoHeight,view.clientWidth,view.clientHeight);
    if(crop){
     surface.drawImage(video,crop.x,crop.y,crop.width,crop.height,0,0,scanningSurface.width,scanningSurface.height);
     const codes=await detector.detect(scanningSurface);
     const value=codes[0]?.rawValue;
     const now=Date.now();
     if(value&&allowDetectedBarcode(lastDetected,value,now)){
      lastDetected={code:value,at:now};
      lookup(value,true);
     }
    }
   }
  }catch(error){
   if(error?.name==='NotSupportedError'||error?.name==='TypeError'){
    detector=null;status(en?'Automatic scanning is unavailable here. Use a barcode reader or enter the code.':'Leitura automática indisponível neste navegador. Use um leitor externo ou introduza o código.');
   }
  }
  if(d.open&&stream&&generation===cameraGeneration&&!document.hidden)scanTimer=setTimeout(()=>scan(generation),350);
 };
 async function startCamera(){
  stopCamera();
  const generation=cameraGeneration;
  restartButton.hidden=true;torchButton.hidden=true;flipButton.disabled=true;
  status(en?'Opening landscape camera…':'A abrir a câmara em formato horizontal…');
  if(!navigator.mediaDevices?.getUserMedia){
   status(en?'Camera not available in this browser. Enter the code manually.':'Câmara indisponível neste navegador. Introduza o código manualmente.','error');
   restartButton.hidden=false;flipButton.disabled=false;return;
  }
  let acquired;
  try{
   try{acquired=await navigator.mediaDevices.getUserMedia(landscapeConstraints(cameraFacing));}
   catch(error){
    if(error?.name!=='OverconstrainedError')throw error;
    acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:cameraFacing}},audio:false});
   }
   if(!d.open||generation!==cameraGeneration){acquired.getTracks().forEach(track=>track.stop());return;}
   stream=acquired;
   video.srcObject=acquired;
   await video.play();
   if(!d.open||generation!==cameraGeneration){stopCamera();return;}
   flipButton.disabled=false;
   const track=acquired.getVideoTracks()[0],caps=track?.getCapabilities?.()||{};
   torchButton.hidden=!caps.torch;
   scannerTorchOn=false;
   detector=typeof window.BarcodeDetector==='function'?new window.BarcodeDetector():null;
   status(detector?(en?'Camera ready. Align the barcode inside the horizontal guide.':'Câmara pronta. Coloque o código de barras dentro da moldura horizontal.'):(en?'Camera ready. This browser has no automatic barcode scanning; enter the code manually.':'Câmara pronta. Este navegador não permite leitura automática; introduza o código manualmente.'));
   scan(generation);
  }catch(error){
   if(acquired&&stream!==acquired)acquired.getTracks().forEach(track=>track.stop());
   stopCamera();
   if(d.open){
    const denied=['NotAllowedError','PermissionDeniedError','SecurityError'].includes(error?.name);
    status(denied?(en?'Camera permission denied. Allow access in the browser or enter the code.':'Acesso à câmara recusado. Autorize no navegador ou introduza o código.'):(en?'Could not open the camera. Use the code field or retry.':'Não foi possível abrir a câmara. Use o campo de código ou tente novamente.'),'error');
    restartButton.hidden=false;flipButton.disabled=false;
   }
  }
 }
 flipButton.onclick=async()=>{cameraFacing=cameraFacing==='environment'?'user':'environment';lastDetected=null;await startCamera();};
 restartButton.onclick=()=>startCamera();
 const onVisibility=()=>{if(document.hidden&&d.open){stopCamera();status(en?'Camera paused. Tap Restart when you return.':'Câmara em pausa. Toque em Reiniciar quando regressar.');restartButton.hidden=false;}};
 document.addEventListener('visibilitychange',onVisibility);
 d.addEventListener('close',()=>{document.removeEventListener('visibilitychange',onVisibility);stopCamera();d.classList.remove('scanner-dialog');render();},{once:true});
 await startCamera();
}
function refreshConnectionWithoutFocusLoss(){
 if(!state)return;
 if(page!=='sell')return render();
 const badge=document.querySelector('.connection');
 if(badge){badge.classList.toggle('off',!navigator.onLine);badge.querySelector('i')?.setAttribute('aria-hidden','true');
  badge.lastChild.textContent=isRemote?(navigator.onLine?(lang==='pt'?'Internet detectada':'Internet detected'):(lang==='pt'?'Sem internet':'No internet')):t(navigator.onLine?'online':'offline');}
 // Updating a browser-native select while its menu is open closes the menu.
 // Reconcile products in place; leave the active search and checkout elements mounted.
 updateProductResults();
 const finishButton=document.querySelector('#finish');
 if(finishButton)finishButton.disabled=!cart.length||!activeCash(state,cashContext())||!!cartIssues(cart,products(),state).length;
}
window.addEventListener('online',async()=>{
 if(!state)return;
 if(isRemote&&offlineUnlocked()&&offlinePending()){
  try{const result=await syncOfflineSales();state=await read();refreshConnectionWithoutFocusLoss();
   if(result.status==='conflict')toast(lang==='pt'?'Uma venda offline entrou em conflito. Verifique as operações pendentes.':'An offline sale encountered a conflict. Review pending operations.');
  }catch{refreshConnectionWithoutFocusLoss();}
 }else refreshConnectionWithoutFocusLoss();
});window.addEventListener('offline',refreshConnectionWithoutFocusLoss);window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
const channel=!isRemote&&'BroadcastChannel' in window?new BroadcastChannel('pronto-pos'):null;window.addEventListener('pos-updated',()=>channel?.postMessage('updated'));if(channel)channel.onmessage=async()=>{state=await read();refreshConnectionWithoutFocusLoss();};
try{await authenticate();state=await open();if(isRemote){role=state.auth.role;tenantId=state.tenants[0]?.id||state.auth.tenantId;page=role==='super'?'admin':'home';}restoreDraft();restoreHolds();const requested=location.hash.slice(1);if(allowedPages().includes(requested))page=requested;render();if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});}catch{document.querySelector('#app').innerHTML=`<div class="error-screen"><h1 tabindex="-1">Pronto POS</h1><p>${isRemote?(lang==='pt'?'Não foi possível ligar ao servidor. Confira a ligação e tente novamente.':'Could not connect to the server. Check your connection and try again.'):t('storageError')}</p><a href="/">${lang==='pt'?'Tentar novamente':'Try again'}</a></div>`;}

function remoteSettings(){const licence=tenant().license;const expiry=licence?.expiresAt?new Date(licence.expiresAt).toLocaleDateString(lang==='en'?'en-GB':'pt-MZ',{timeZone:'UTC',year:'numeric',month:'short',day:'numeric'}):null;return `<div class="page-heading"><div><h1 tabindex="-1">${t('settings')}</h1><p>${t('account')}</p></div></div><section class="panel settings-panel"><h2>${esc(state.auth.name)}</h2><p>${roleLabel(role)} · ${esc(state.auth.username)}</p>${role!=='super'&&licence?`<div class="info-note"><strong>${lang==='pt'?'Licenciamento':'Licence'}</strong><p>${licenseBadge(licence,lang)}</p>${licence.planName?`<p>${esc(licence.planName)}</p>`:''}${expiry?`<p>${lang==='pt'?'Válida até':'Valid until'}: ${esc(expiry)} (UTC)</p>`:''}<small>${lang==='pt'?'Para renovar, contacte a Ubuntu Service.':'Contact Ubuntu Service to renew.'}</small></div>`:''}<label>${t('language')}<select id="lang"><option value="pt" ${lang==='pt'?'selected':''}>Português de Moçambique</option><option value="en" ${lang==='en'?'selected':''}>English</option></select></label><p class="info-note">${t('syncNote')}</p><button id="sessions" class="secondary full">${lang==='pt'?'Dispositivos e sessões':'Devices and sessions'}</button><button id="logout" class="primary full">${lang==='pt'?'Terminar sessão':'Sign out'}</button></section>${offlineSettingsHTML(lang,role,isRemote)}`;}
async function sessionsModal(){try{const items=await api('sessions');const d=modal(`<h2>${lang==='pt'?'Sessões activas':'Active sessions'}</h2>${items.map(s=>`<div class="list-row"><div class="grow"><strong>${esc(s.device)}</strong><small>${new Date(s.expires).toLocaleString()}</small></div>${s.current?`<small>${lang==='pt'?'Actual':'Current'}</small>`:`<button class="secondary" data-revoke="${esc(s.id)}">${lang==='pt'?'Terminar':'End'}</button>`}</div>`).join('')}`);d.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=async()=>{await api('sessions/revoke',{id:b.dataset.revoke});d.close();await sessionsModal();});}catch{toast(t('saveError'));}}

function admin(){return adminPage({businesses:state.tenants,state,lang,search:businessSearch,type:businessType,status:businessStatusFilter,remote:isRemote});}
function licensingActions(){return makeLicensingActions({getState:()=>state,submit:async(path,body)=>{state=await remoteAction(path,body);return state;},reload:async()=>{state=await read();render();},render,modal,toast,lang});}
function bindBusinessActions(root=document){root.querySelectorAll('[data-business-details]').forEach(button=>button.onclick=()=>showBusiness(button.dataset.businessDetails));root.querySelectorAll('[data-tenant]').forEach(button=>button.onclick=()=>{stopCamera();document.querySelector('#modal')?.close();switchTenant(button.dataset.tenant);});const reset=root.querySelector('#reset-business-filters');if(reset)reset.onclick=()=>{businessSearch='';businessType='';businessStatusFilter='';render();};}
function bindAdmin(){const search=document.querySelector('#business-search');const select=document.querySelector('#business-type');const status=document.querySelector('#business-status-filter');const refresh=()=>{document.querySelector('#admin-results').innerHTML=businessResults({businesses:state.tenants,lang,search:businessSearch,type:businessType,status:businessStatusFilter,remote:isRemote});bindBusinessActions(document.querySelector('#admin-results'));};if(search)search.oninput=()=>{businessSearch=search.value;refresh();};if(select)select.onchange=()=>{businessType=select.value;refresh();};if(status)status.onchange=()=>{businessStatusFilter=status.value;refresh();};bindBusinessActions();if(isRemote)licensingActions().bindDashboard(document);}
function moreMenu(){const d=modal(`<h2>${lang==='pt'?'O seu negócio':'Your business'}</h2><nav class="more-menu">${nav()}</nav>`);d.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>{d.close();navigate(button.dataset.page);});}
function showBusiness(id){
 const business=state.tenants.find(b=>b.id===id);if(!business)return;
 const d=modal(businessDetail({business,state,lang,remote:isRemote,events:state.businessEvents||[]}));
 bindBusinessActions(d);
 d.querySelector('#edit-business')?.addEventListener('click',()=>{d.close();businessEdit(id);});
 d.querySelector('#status-business')?.addEventListener('click',()=>{d.close();businessStatus(id);});
 if(isRemote)licensingActions().bindBusiness(d,id);
}
function businessAdminError(error){
 const en=lang==='en';
 if(error?.message==='revision_conflict')return en?'Another administrator changed this business. The latest details will be loaded.':'Outro administrador alterou este negócio. Os dados actualizados serão carregados.';
 if(error?.message==='no_change')return en?'No changes to save.':'Não existem alterações para guardar.';
 if(error?.message==='invalid_email')return en?'Invalid email address.':'Endereço de email inválido.';
 if(error?.message==='offline_remote')return en?'An internet connection is required.':'Esta operação exige ligação à internet.';
 return t('saveError');
}
async function refreshBusinessAdmin(){if(isRemote){state=await read();}render();}
function businessEdit(id){
 const business=state.tenants.find(b=>b.id===id);if(!business)return;
 const l=adminText(lang),remote=isRemote;
 const d=modal(`<h2>${l.edit}</h2><p class="info-note">${l.editHint}${remote?'':' '+l.localText}</p>
 <form id="edit-business-form"><label>${t('name')}<input name="name" value="${esc(business.name)}" maxlength="100" required></label>
 <label>${l.owner}<input name="owner" value="${esc(business.owner)}" maxlength="100" required></label>
 <label>${l.type}<input name="type" value="${esc(business.type)}" maxlength="60" required></label>
 <label>${l.contact}<input name="phone" type="tel" autocomplete="tel" value="${esc(business.phone||'')}" maxlength="40"></label>
 <label>${l.email}<input name="email" type="email" autocomplete="email" value="${esc(business.email||'')}" maxlength="120"></label>
 <label>${l.address}<input name="address" value="${esc(business.address||'')}" maxlength="160"></label>
 ${remote?`<label>${l.reason}<textarea name="reason" maxlength="250" rows="2" required></textarea></label>`:''}
 <button class="primary full">${l.save}</button></form>`);
 d.querySelector('form').onsubmit=async event=>{
  event.preventDefault();const f=new FormData(event.target),fields=Object.fromEntries(['name','owner','type','phone','email','address'].map(key=>[key,String(f.get(key)||'').trim()]));
  if(['name','owner','type'].some(k=>!fields[k]))return toast(t('invalid'));
  const reason=String(f.get('reason')||'').trim();if(remote&&!reason)return toast(t('invalid'));
  const button=event.target.querySelector('button');button.disabled=true;
  try{
   if(remote)state=await remoteAction('businesses/edit',{businessId:id,expectedRevision:business.revision||0,...fields,reason});
   else state=await update(current=>({...current,tenants:current.tenants.map(b=>b.id===id?{...b,...fields}:b)}));
   d.close();businessType='';render();
   toast(lang==='pt'?'Dados do negócio actualizados.':'Business details updated.');
  }catch(error){
   button.disabled=false;d.querySelector('#edit-business-error')?.remove();
   toast(businessAdminError(error));
   if(error.message==='revision_conflict'){d.close();try{await refreshBusinessAdmin();}catch{}}
  }
 };
}
function businessStatus(id){
 const business=state.tenants.find(b=>b.id===id);if(!business)return;
 const l=adminText(lang),suspended=isRemote?business.active===0:business.demoStatus==='paused',nextActive=suspended;
 const d=modal(`<h2>${suspended?l.resume:l.pause}</h2><p><strong>${esc(business.name)}</strong></p>
 <p class="info-note">${suspended?l.confirmResume:l.confirmPause}</p>
 <form id="business-status-form"><label>${l.reason}<textarea name="reason" maxlength="250" rows="3" required></textarea></label>
 <button class="primary full">${suspended?l.resume:l.pause}</button></form>`);
 d.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const reason=String(new FormData(e.target).get('reason')||'').trim();if(!reason)return toast(t('invalid'));
  const button=e.target.querySelector('button');button.disabled=true;
  try{
   if(isRemote)state=await remoteAction('businesses/status',{businessId:id,expectedRevision:business.revision||0,active:nextActive,reason});
   else state=await update(old=>({...old,tenants:old.tenants.map(b=>b.id===id?{...b,demoStatus:nextActive?'active':'paused'}:b)}));
   d.close();render();toast(nextActive?(lang==='pt'?'Negócio reactivado.':'Business reactivated.'):(lang==='pt'?'Negócio suspenso. Sessões terminadas.':'Business suspended. Sessions terminated.'));
  }catch(error){
   button.disabled=false;toast(businessAdminError(error));
   if(error.message==='revision_conflict'){d.close();try{await refreshBusinessAdmin();}catch{}}
  }
 };
}
function ubuntuOverview(){const l=adminText(lang);return `<div class="page-heading"><div><p class="eyebrow">UBUNTU SERVICE</p><h1 tabindex="-1">${lang==='pt'?'Uma visão clara da plataforma.':'A clear view of your platform.'}</h1><p>${l.subtitle}</p></div></div><section class="admin-summary"><article><small>${l.businesses}</small><strong>${state.tenants.length}</strong></article><article><small>${l.types}</small><strong>${new Set(state.tenants.map(b=>b.type)).size}</strong></article><article><small>${lang==='pt'?'Perfil de acesso':'Access role'}</small><strong class="small-value">Super Admin</strong></article></section><section class="panel"><h2>${l.businesses}</h2><p>${l.accessText}</p><button class="primary" data-page="admin">${t('businesses')} →</button></section>`;}
window.addEventListener('popstate',()=>{if(state)navigate(location.hash.slice(1)||'home',false);});

function merchantShortcuts(){const cards=[...(can(role,'sell')?[['sell',lang==='pt'?'Vender agora':'Sell now',lang==='pt'?'Uma venda em poucos passos':'A sale in just a few steps']]:[]),...(can(role,'alerts')?[['alerts',lang==='pt'?'Alertas e reposição':'Alerts and restock',lang==='pt'?'Validades, stock e sugestões':'Expiry, stock and suggestions']]:[]),...(can(role,'stock')?[['stock',lang==='pt'?'Gerir produtos':'Manage products',lang==='pt'?'Produtos e entradas de stock':'Products and stock receipts']]:[]),...(can(role,'history')||role==='super'?[['history',lang==='pt'?'Consultar vendas':'View sales',lang==='pt'?'Histórico e comprovativos':'History and receipts']]:[])];return `<section class="quick-actions" aria-label="${lang==='pt'?'Atalhos do negócio':'Business shortcuts'}">${cards.map(([key,title,text])=>`<button data-page="${key}"><span class="quick-icon">${icon(key)}</span><div><strong>${title}</strong><small>${text}</small></div><span class="quick-arrow">→</span></button>`).join('')}</section>`;}
function mobileSaleBar(){return `<div class="mobile-sale-bar"><div><small>${cart.length} ${lang==='pt'?'produtos na venda':'products in sale'}</small><strong>${money(dueTotal())}</strong></div><button id="mobile-cart" class="primary">${cashierMode&&cashierView==='cart'?(lang==='pt'?'Ver produtos':'View products'):(lang==='pt'?'Ver venda':'View sale')} <span>${cart.length}</span> →</button></div>`;}
function cashShortcuts(){const amount=dueTotal()/100;const suggestions=[amount,...[100,200,500,1000].filter(value=>value>amount)].slice(0,4);return `<div class="cash-shortcuts">${suggestions.map((value,i)=>`<button type="button" data-cash-amount="${value.toFixed(2)}">${i===0?(lang==='pt'?'Valor exacto':'Exact amount'):money(Math.round(value*100))}</button>`).join('')}</div>`;}
function paymentHelp(){if(!cart.length)return '';if(method==='credit')return lang==='pt'?'Venda a crédito: escolha um cliente autorizado e indique a data de pagamento. Não entra dinheiro no caixa nesta venda.':'Credit sale: choose an authorised customer and payment due date. No money enters the register on this sale.';if(method==='mixed')return lang==='pt'?'A soma dos meios deve coincidir com o total.':'Payment amounts must match the total.';if(method!=='cash')return lang==='pt'?'Confirme o recebimento antes de concluir.':'Confirm payment before finishing.';if(!received.trim())return lang==='pt'?'Introduza o valor entregue pelo cliente.':'Enter the cash tendered.';const left=dueTotal()-cents(received);return left>0?`${lang==='pt'?'Faltam':'Remaining'} ${money(left)}`:(lang==='pt'?'Confira o troco.':'Check the change.');}
function clearCart(){if(!cart.length)return;const d=modal(`<h2>${lang==='pt'?'Limpar esta venda?':'Clear this sale?'}</h2><p>${lang==='pt'?'Os produtos serão retirados do carrinho. O stock não será alterado.':'Items will be removed from the basket. Stock will not change.'}</p><button id="confirm-clear" class="primary full">${lang==='pt'?'Sim, limpar venda':'Yes, clear sale'}</button><button id="keep-sale" class="secondary full">${lang==='pt'?'Continuar a venda':'Continue sale'}</button>`);d.querySelector('#confirm-clear').onclick=()=>{cart=[];received='';debtDueDate='';pendingSaleId='';pendingSaleFingerprint='';d.close();render();};d.querySelector('#keep-sale').onclick=()=>d.close();}
function draftKey(){return `pronto-draft:${tenantId}:${role}`;}
function saveDraft(){if(isRemote||!state||!can(role,'sell'))return;try{sessionStorage.setItem(draftKey(),JSON.stringify({cart,method,received,selectedCustomerId,debtDueDate}));}catch{/* Sale entry remains available when browser storage is restricted. */}}
function restoreDraft(){cart=[];received='';selectedCustomerId='';if(isRemote||!can(role,'sell'))return;try{const draft=JSON.parse(sessionStorage.getItem(draftKey())||'null');if(!draft)return;cart=(draft.cart||[]).filter(l=>products().some(p=>p.id===l.productId&&p.active!==false)&&Number.isFinite(l.quantity)&&l.quantity>0);method=['cash','mpesa','emola','transfer','bank','mixed','credit'].includes(draft.method)?draft.method:'cash';received=String(draft.received||'');debtDueDate=String(draft.debtDueDate||'');selectedCustomerId=(state.customers||[]).some(c=>c.id===draft.selectedCustomerId&&c.tenantId===tenantId)?draft.selectedCustomerId:'';}catch{/* Ignore damaged drafts; confirmed sales stay in IndexedDB. */}}

function cashContext(){return {tenantId,userId:state.auth?.id||`demo-${role}`,deviceId,role};}
function cashError(error){const key=error.message;return lang==='pt'?({cash_insufficient:'O caixa não tem dinheiro suficiente para esta retirada.',cash_difference_note:'Explique as diferenças na observação do fecho.',cash_not_open:'Este caixa já não está aberto.',cash_already_open:'Já existe um caixa aberto neste dispositivo.',cash_amount:'Indique um valor válido, com até duas casas decimais.'}[key]||'Não foi possível guardar o movimento.') : ({cash_insufficient:'Insufficient cash for this withdrawal.',cash_difference_note:'Explain closing differences in the note.',cash_not_open:'This register is no longer open.',cash_already_open:'A register is already open on this device.',cash_amount:'Enter a valid amount with at most two decimal places.'}[key]||'Unable to save this movement.');}
function parseCash(value){const number=Number(value);if(!String(value).trim()||!Number.isFinite(number)||number<0||Math.abs(number*100-Math.round(number*100))>.00001)throw Error('cash_amount');return Math.round(number*100);}
function bindCash(){click('cash-open',()=>cashForm('open'));click('cash-in',()=>cashForm('in'));click('cash-out',()=>cashForm('out'));click('cash-close',cashCloseForm);document.querySelectorAll('[data-cash-review]').forEach(button=>button.onclick=()=>{const session=(state.cashSessions||[]).find(s=>s.id===button.dataset.cashReview&&s.tenantId===tenantId);if(session)modal(reconciliation({state,session,lang,money,closed:true}));});}
function cashForm(type){if(!can(role,'sell'))return;const l=cashLabels(lang);const d=modal(`<h2>${type==='open'?l.open:l[type]}</h2><form id="cash-form"><label>${type==='open'?l.opening:l.amount}<input name="amount" type="number" min="${type==='open'?'0':'0.01'}" step="0.01" inputmode="decimal" required></label>${type==='open'?'':`<label>${l.reason}<input name="reason" maxlength="200" required></label>`}<button class="primary full">${l.save}</button></form>`);d.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),button=e.target.querySelector('button');try{const amount=parseCash(f.get('amount'));button.disabled=true;state=isRemote?await remoteAction(type==='open'?'cash/open':'cash/move',type==='open'?{opening:amount}:{type,amount,reason:f.get('reason')}):await update(current=>type==='open'?openCash(current,cashContext(),amount):moveCash(current,cashContext(),{type,amount,reason:f.get('reason')}));d.close();render();toast(lang==='pt'?'Caixa actualizado.':'Register updated.');}catch(error){button.disabled=false;toast(cashError(error));}};}
function cashCloseForm(){const session=activeCash(state,cashContext());if(!session)return;const d=modal(`<form id="cash-close-form">${reconciliation({state,session,lang,money})}</form>`);const form=d.querySelector('form');form.querySelectorAll('[data-expected]').forEach(input=>input.oninput=()=>{const amount=cents(input.value);form.querySelector(`[data-difference="${input.name}"]`).textContent=`${cashLabels(lang).difference}: ${Number.isSafeInteger(amount)?money(amount-Number(input.dataset.expected)):'—'}`;});form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),button=form.querySelector('button');try{const counted=Object.fromEntries(paymentMethods.map(method=>[method,parseCash(f.get(method))]));button.disabled=true;state=isRemote?await remoteAction('cash/close',{counted,note:f.get('note')}):await update(current=>closeCash(current,cashContext(),counted,f.get('note')));d.close();render();toast(lang==='pt'?'Caixa fechado.':'Register closed.');}catch(error){button.disabled=false;toast(cashError(error));}};}


function splitFields(){const en=lang==='en',cash=cashNeeded();return `<div class="split-payments"><p>${en?'Enter amount per payment method.':'Indique o montante por meio de pagamento.'}</p><div class="split-grid">${paymentMethods.map(m=>`<label>${t(m)} (MT)<input data-split="${m}" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(mixed[m])}"></label>`).join('')}</div><label id="mixed-cash-received" ${cash>0?'':'hidden'}>${t('received')} (MT)<input id="received" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(received)}"></label><div class="change" id="mixed-change" ${cash>0?'':'hidden'}>${t('change')} <strong id="change">${money(Math.max(0,(cents(received)||0)-cash))}</strong></div></div>`;}
function heldUserId(){return state.auth?.id||'demo-'+role;}
function heldStorage(){return isRemote?sessionStorage:localStorage;}
function restoreHolds(){holds=can(role,'sell')?loadHeldSales(heldStorage(),tenantId,heldUserId()):[];}
function storeHolds(next){persistHeldSales(heldStorage(),tenantId,heldUserId(),next);holds=next;}
function holdCurrentSale(){
 return makeHeldSale({
  id:crypto.randomUUID(),tenantId,userId:heldUserId(),cart,products:products(),
  method,received,discountText,mixed,customerId:selectedCustomerId,debtDueDate
 });
}
function holdSale(){
 if(saleInFlight||!can(role,'sell')||!cart.length)return;
 try{storeHolds([...holds,holdCurrentSale()]);}
 catch{return toast(lang==='pt'?'Não foi possível guardar a venda em espera. O carrinho permanece intacto.':'Unable to hold this sale. Your basket is unchanged.');}
 cart=[];received='';selectedCustomerId='';debtDueDate='';discountText='0';
 method='cash';mixed={cash:'',mpesa:'',emola:'',transfer:'',bank:''};
 pendingSaleId='';pendingSaleFingerprint='';selectedProductCode='';query='';
 render();toast(lang==='pt'?'Venda guardada em espera.':'Sale saved on hold.','success');
}
function showHeldSales(){
 if(saleInFlight||!can(role,'sell'))return;
 const d=modal(heldSalesDialogHTML({
  holds,customers:state.customers||[],products:products(),tenantId,lang,money,currentCartCount:cart.length
 }));
 d.classList.add('held-sales-dialog');
 d.addEventListener('close',()=>d.classList.remove('held-sales-dialog'),{once:true});
 d.querySelectorAll('[data-resume-held]').forEach(button=>button.onclick=()=>resumeHeldSale(button.dataset.resumeHeld,d));
}
function resumeHeldSale(id,dialog){
 if(saleInFlight)return;
 const selected=holds.find(h=>h.id===id&&h.tenantId===tenantId&&h.userId===heldUserId());
 if(!selected)return toast(lang==='pt'?'Esta venda em espera já não está disponível.':'Held sale is no longer available.');
 try{
  const next=holds.filter(h=>h.id!==id);
  if(cart.length)next.push(holdCurrentSale());
  storeHolds(next);
 }catch{return toast(lang==='pt'?'Não foi possível trocar de venda. Nada foi perdido.':'Could not switch baskets. No sale was lost.');}
 cart=selected.cart.map(line=>({...line}));
 method=heldSaleMethods.includes(selected.method)?selected.method:'cash';
 received=String(selected.received||'');
 discountText=String(selected.discountText||'0');
 mixed={cash:'',mpesa:'',emola:'',transfer:'',bank:'',...(selected.mixed||{})};
 selectedCustomerId=(state.customers||[]).some(c=>c.id===selected.selectedCustomerId&&c.tenantId===tenantId)?selected.selectedCustomerId:'';
 debtDueDate=String(selected.debtDueDate||'');
 pendingSaleId='';pendingSaleFingerprint='';selectedProductCode='';query='';
 cashierView='cart';
 dialog.close();
 render();
 document.querySelector('#sale-cart')?.scrollIntoView({block:'start',behavior:'instant'});
 const changed=heldSaleChanged(selected,products());
 toast(changed?(lang==='pt'?'Venda recuperada. Verifique preços, stock e quantidades antes de concluir.':'Sale restored. Check prices, stock and quantities before completing.'):
  (lang==='pt'?'Venda recuperada. Confirme o pagamento antes de concluir.':'Sale resumed. Confirm payment before completing.'),changed?'error':'success');
}
function refundForm(id){if(!can(role,'refund'))return toast(t('permission'));const s=sales().find(x=>x.id===id&&!x.refundId);if(!s)return;if(!activeCash(state,cashContext())){toast(lang==='pt'?'Abra um caixa antes de devolver.':'Open a register before a return.');return;}const en=lang==='en',electronic=(s.payments||[{method:s.method}]).some(p=>p.method!=='cash'),d=modal(`<h2>${en?'Full return':'Devolução integral'} · #${esc(s.id.slice(0,8))}</h2><p>${en?'All items will be restored to stock.':'Todos os artigos serão devolvidos ao stock.'}</p><strong>${money(s.total)}</strong><div class="receipt-payments">${(s.payments||[{method:s.method,amount:s.total}]).map(p=>`<div><span>${t(p.method)}</span><strong>${money(p.amount)}</strong></div>`).join('')}</div><form id="refund-form"><label>${en?'Reason':'Motivo'}<textarea name="reason" rows="3" maxlength="300" required></textarea></label><label class="confirm-refund"><input type="checkbox" name="confirmed" required> ${electronic?(en?'I confirm that I have manually repaid the customer. No electronic refund will be sent by this app.':'Confirmo que reembolsei manualmente o cliente. O sistema não envia reembolsos electrónicos.'):(en?'I confirm the money was returned to the customer.':'Confirmo que o dinheiro foi devolvido ao cliente.')}</label><button class="primary full">${en?'Record return':'Registar devolução'}</button></form>`);d.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),reason=String(f.get('reason')).trim(),btn=e.target.querySelector('button');if(!reason||f.get('confirmed')!=='on')return;btn.disabled=true;const refund={id:crypto.randomUUID(),saleId:id,reason,manualConfirmed:true};try{state=isRemote?await remoteAction('refunds',refund):await update(current=>refundSale(current,cashContext(),refund));d.close();render();toast(en?'Return recorded.':'Devolução registada.');}catch(error){btn.disabled=false;toast(error.message==='cash_insufficient'?(en?'Insufficient cash for this refund.':'Dinheiro insuficiente no caixa.'):t('saveError'));}};}

function bindSaleHistory(){
 const output=document.getElementById('sale-history-results');
 if(!output)return;
 const redraw=()=>{
  const filtered=filterSaleHistory(sales(),saleFilters);
  output.innerHTML=saleList(filtered);
  document.getElementById('sale-history-count').textContent=`${filtered.length} ${lang==='pt'?'vendas':'sales'}`;
  output.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>receipt(sales().find(s=>s.id===b.dataset.receipt)));
 };
 for(const [id,key] of [['sale-history-search','search'],['sale-history-method','method'],['sale-history-status','status'],['sale-history-from','from'],['sale-history-to','to']]){
  const node=document.getElementById(id);
  if(!node)continue;
  node[id==='sale-history-search'?'oninput':'onchange']=()=>{
    saleFilters[key]=node.value;
    if(saleFilters.from&&saleFilters.to&&saleFilters.from>saleFilters.to){
     if(key==='from'){saleFilters.to='';document.getElementById('sale-history-to').value='';}
     else if(key==='to'){saleFilters.from='';document.getElementById('sale-history-from').value='';}
    }
    redraw();
  };
 }
 click('sale-history-reset',()=>{saleFilters={search:'',method:'all',status:'all',from:'',to:''};render();});
}
