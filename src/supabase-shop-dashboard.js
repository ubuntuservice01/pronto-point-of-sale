import {mountTerminals,terminalMessage} from './pos-terminals.js';
import {bindTraining,openTraining,closeTraining} from './training-entry.js';
import {cartQuotationHTML} from './cart-quotation.js';
import {bindSearch} from './ui/workspace.js';
import {captureSaleView,showSaleStage,openSaleDialog} from './sale-workspace.js';
import {mountTaxAuthority} from './tax-authority.js';
import {mountRestaurantReportPanel,restaurantReportDocumentData,restaurantReportCSV} from './restaurant-reports-ui.js';
import {mountRecipePanel} from './restaurant-recipe-ui.js';
import {createRestaurantGuestAdmin} from './restaurant-guest-admin.js';
import {createRestaurantServiceAdmin} from './restaurant-service-admin.js';
import {createRestaurantCheckout} from './restaurant-checkout.js';
import {loyaltyFormData} from './restaurant-loyalty-admin.js';
import {restaurantOrderNoticeCount,restaurantServiceNoticeCount} from './restaurant-service-notices.js';
import {menuInput} from './restaurant-menu.js';
import {mergeRestaurantEtaSnapshot,etaSettingsInput,etaPriorityInput} from './restaurant-eta-admin.js';
import {openHumanResources} from './human-resources.js';
import {renderHeaderAnnouncements} from './header-announcements.js';
import {openPersonalProfile,openStaffPersonalProfile} from './personal-profile.js';
import {normalizeFiscalJournal,journalExport} from './fiscal-journal.js';
import {vatCatalogRate} from './central-vat.js';
import {fiscalSHA256,fiscalIntegrityManifest,verifyFiscalFile} from './fiscal-export-integrity.js';
import {customerBasket,customerDisplay,clearCustomerDisplay,mountCustomerDisplaySettings} from './ui/pronto-customer-display.js';
import {mountWindowsReceiptSettings,readWindowsReceiptLayout,windowsReceiptPrinter} from './ui/pronto-windows-print.js';
import {cashNoticeLabels,canReceiveCashNotice,renderCashNoticeQueue} from './cash-notices-ui.js';
import {renderRestockDecisions} from './restock-requests-ui.js';
import {canReceiveTransfer,renderIncomingTransfers} from './supabase-transfers-ui.js';
import {operationsBranchOptions,renderOperationsResults,operationsPeriod,operationsTrendRanges} from './operations-dashboard.js';
import {createOperationsCharts} from './operations-charts.js';
import {refreshKitchenStatuses,startPreparationTimers} from './kitchen-timing.js';
import {createShopRouteHistory} from './shop-route-history.js';
import {receiptSettingsFromForm,renderReceiptSettingsPreview,sampleSaleReceipt} from './sale-receipt-settings-ui.js';
import {renderShopAppearancePreview} from './shop-appearance.js';
import {categoryFilterValue,saleCatalogCategories,saleCatalogDraft,FAVORITE_PRODUCT_LIMIT} from './sale-catalog-preferences.js';
import {renderFavoriteCandidates} from './sale-catalog-ui.js';
import {shopNavigation,canOpenShopView,shopDestination,defaultShopView,shopStartView,SHOP_NAVIGATION_ROLES,shopNavigationChoices} from './shop-navigation.js';
import {BUSINESS_MODULE_PRESETS,showBusinessMenuItem} from './business-modules.js';
import {restaurantServicePayload} from './restaurant-tabs-ui.js';
import {stockUsageCategories} from './stock-usage-ui.js';
import {readShiftCounts} from './shift-handover-ui.js';
import {normalizeCashControl,ownOpenSession,cashSessionsCSV} from './supabase-cash-ui.js';
import {showConfirmModal,showSuccessModal,showInfoModal} from './ui/pronto-modal.js';
import {catalogFeedback} from './ui/pronto-catalog-controls.js';
import {showProntoFeedback,clearProntoFeedback,clearProntoLoadingFeedback,prontoFeedbackKind} from './ui/pronto-feedback.js';
import {startProntoLoading,updateProntoLoading} from './ui/pronto-loading.js';
import {customerMessage} from './customer-copy.js';
import {confirmedSaleReceipt,savedSaleReceipt,showSaleCompleteModal,printSaleReceipt,queueWindowsSaleReceipt} from './ui/pronto-sale-success.js';
import {saveOfflineCash,restoreOfflineCash,clearOfflineCash,offlineCashKeys} from './supabase-cash-offline.js';
import {readStaffBranchChoices} from './supabase-team-management-ui.js';
import {showProntoCredentials} from './pronto-credentials-ui.js';
import {renderShopScreen,renderShopProductResults,shopPaymentPanel,renderShopNotificationPanel} from './supabase-shop-ui.js';
import {readMedicineFields,readPharmacyCategory,PHARMACY_OTHER} from './pharmacy.js';
import {rxItems} from './pharmacy-review-ui.js';
import {pharmacyTraceCSV} from './pharmacy-trace-ui.js';
import {stockConferenceRange,stockConferenceWorkbook,stockConferencePrintData} from './stock-conference-ui.js';
import {validatePharmacyReceipt,maputoToday} from './pharmacy-batches.js';
import {findScannedShopProduct,openShopCodeScanner,scannerCartSnapshot} from './shop-mobile-scanner.js';
import {PAYMENT_METHODS,toCents,toQuantity,makeSaleRequest,checkoutRejection,productsAfterSale,cartTotal,esc,MONEY} from './supabase-shop-core.js';
import {quantityFromValueCents,validateSaleQuantity,allowsFractionalSale} from './sale-by-value.js';
import {checkoutCashPreview} from './supabase-checkout-change.js';
import {makeCreditSaleRequest,makeDebtPaymentRequest,searchCustomers} from './supabase-credit-core.js';
import {creditStatementHTML,creditWhatsAppURL} from './supabase-credit-ui.js';
import {shoppingListCSV,inventoryNotificationSummary,inventoryAlerts,renderInventoryResults} from './supabase-inventory-ui.js';
import {reportsCSV,reportDocumentData} from './supabase-reports-ui.js';
import {parseFiscalSettingsForm,fiscalDocumentPrintHTML,parseFiscalNoteAdjustments,parseFiscalSaleIdentity,parseGLConfig,parseGLReport,glReportDocumentData,glReportPrintHTML,parseVATAssessment,vatDocumentData,parseInvoiceRegister,invoiceRegisterDocumentData,invoiceRegisterCSV,monthlyFiscalMapData,monthlyFiscalMapCSV,validateFiscalInterchangeSource} from './supabase-fiscal-ui.js';
import {normalizeDocumentBranding,serializeDocumentBranding,brandedDocumentHTML,documentLogoIssue} from './supabase-document-branding.js';
import {buildBrandedXLSX} from './supabase-document-xlsx.js';
import {auditCSV} from './supabase-audit-ui.js';
const maputoDate=(time=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'}).format(time);
import {makeShopDraft,saveShopDraft,restoreShopDraft,hasShopDraft,clearShopDraft} from './supabase-shop-draft.js';
import {parseProductCSV} from './product-import.js';

const confirmShop=message=>{
 const danger=/suspender|bloquear|desactiv|cancelar|eliminar|apagar|descartar|retirada|encerrar|encerramento excepcional|fechar sem conferência|definitiv/i.test(String(message));
 return showConfirmModal({title:danger?'Confirmar intervenção':'Confirmar operação',message:String(message),
  danger,confirmText:danger?'Sim, continuar':'Confirmar',cancelText:'Voltar'});
};
// Explicit, isolated PostgreSQL checkout pilot. The existing SQLite POS is untouched.
export async function mountSupabaseMerchantPilot({root,client,account,onLogout}){
 if(!account?.grants?.length||account.ubuntuAdmin)throw Error('shop_access_required');
 const aborter=new AbortController(),signal=aborter.signal;
 let announcements=[],announcementBusiness=null,announcementSequence=0;
 const operationsCharts=createOperationsCharts(root);
 root.ownerDocument?.addEventListener('pronto-theme',()=>void operationsCharts.sync(),{signal});
 signal.addEventListener('abort',operationsCharts.clear,{once:true});
 let hrEnabled=false,hrBusinessId=null;
 let grant=account.grants[0],branches=[],branchId='',data=null,cart=[],
  view=defaultShopView(grant.role),
  method='cash',discount='0',query='',notice='',busy=false,pending=null,pendingCSV=null,
  credit=null,selectedCustomerId='',customerQuery='',debtFilter='open',creditDue='',pendingPayment=null,
  finance=null,supplierId='',purchaseLines=1,pendingFinance=null,heldSales=[],resumedHoldId=null,holdIdToSave=null,returns=null,selectedReturnSaleId='',pendingReturn=null,pendingCashMove=null,inventory=null,selectedProductId='',alertDays=30,inventoryQuery='',inventoryFilters={},stockConference=null,stockConferencePeriod='1',stockConferenceFrom='',stockConferenceTo='',report=null,pharmacy=null,pharmacyTrace=null,traceFrom=maputoDate(new Date(Date.now()-29*86400000)),traceTo=maputoDate(),reportFrom=maputoDate(new Date(Date.now()-29*86400000)),reportTo=maputoDate(),reportScope='branch',branchManagement=null,
  transfers=null,transferLineCount=1,pendingTransfer=null,staffManagement=null,audit=null,auditPage=0,auditSearch='',staffCash=null,cashState=null,pendingCashOffline=0,shiftHandover=null,branding=null,brandLogoUrl='',settingsSection='personalizacao',fiscal=null,enabledModules,menuOpen=false,sidebarCollapsed=false,notificationsOpen=false,cashierMode=false,accessBlocked=false,accessCheckBusy=false,closeScanner=null,prontoAIHistory=[],prontoAIBusy=false,prontoAIError='',prontoAIScopeKey='';
 let pendingUncertain=false,checkoutRevision=0;
 const staleSaleViews=new Set();
 let serviceMode='tables',review=null;
 const reviewSignature=()=>JSON.stringify([grant.id,branchId,account.userId,...cart.map(i=>[i.productId,i.quantity])]);
 const currentReview=()=>review?.signature===reviewSignature()?review:null;
 const restaurantEnabled=()=>grant.businessType==='restaurant'&&showBusinessMenuItem('restaurant',enabledModules);
 let navigationPreferences,navigationRole='cashier',receiptPreferences;
 let catalogPreferences,catalogDraft,favoriteSearch='',saleFilter='';
 const valueModeProducts=new Set();
 const routeHistory=createShopRouteHistory();
 let trialStatus=null,trialStatusBusinessId='';
 let restock=null,pendingRestock=null;
 let stockUsage=null,pendingStockUsage=null,stockUsageShift='';
 const cashNoticeView=(target,load,missing,failed)=>{
  const {item,all,page}=cashNoticeLabels[target];
  return {load,section:'#shop-'+target+'-notices',item,all,page,
   detailHeading:'data-notice-detail-heading',listHeading:'data-notice-list-heading',missing,failed,
   render:options=>renderCashNoticeQueue({target,...options,role:grant.role,userId:account.userId})};
 };
 const noticeViews={
  cash:cashNoticeView('cash','cashCloseNotices','Esta sessão já não está disponível para decisão.',
   'Não foi possível abrir a sessão de caixa. Tente novamente.'),
  shift_handover:cashNoticeView('shift_handover','shiftReceiptNotices','Esta passagem de turno já não está disponível.',
   'Não foi possível abrir a passagem de turno. Tente novamente.'),
  transfers:{load:'incomingTransfers',section:'#shop-incoming-transfers',item:'data-incoming-transfer',
   all:'data-incoming-all',page:'data-incoming-page',detailHeading:'data-incoming-transfer-heading',
   listHeading:'data-incoming-list-heading',render:renderIncomingTransfers,
   missing:'Esta transferência já não está disponível nesta filial.',
   failed:'Não foi possível abrir a transferência. Tente novamente.'},
  restock:{load:'restockDecisionNotices',section:'#shop-restock-decisions',item:'data-restock-notice',
   all:'data-restock-notice-all',page:'data-restock-notice-page',detailHeading:'data-notice-detail-heading',
   listHeading:'data-notice-list-heading',render:renderRestockDecisions,
   missing:'Este pedido já não está disponível nesta filial.',
   failed:'Não foi possível abrir o pedido de reposição. Tente novamente.'}
 };
 const branchNotices=Object.fromEntries(Object.keys(noticeViews).map(target=>
  [target,{head:null,page:null,selected:null,request:0,busy:false}]));
 const resetBranchNotices=()=>{
  for(const state of Object.values(branchNotices)){
   Object.assign(state,{head:null,page:null,selected:null,busy:false});
   state.request++;
  }
 };
 const readLoyaltyReview=async(business,branch)=>{if(!['owner','manager'].includes(grant.role)||typeof client.restaurantLoyaltyReview!=='function')return null;try{return (await client.restaurantLoyaltyReview(business,branch,'queue')).pending;}catch{return null;}};
 let menuScope=null,premiumScope=null,loyaltyScope=null,etaScope=null,etaSequence=0,restaurant=null,pendingRestaurant=null,kitchenRefreshBusy=false,restaurantSelection='';
 const etaContext=()=>etaScope?.business===grant.id&&etaScope?.branch===branchId?etaScope.snapshot:null;
 const resetRestaurantEta=()=>{etaSequence++;etaScope=null;};
 const readRestaurantEta=async(business,branch)=>{
  if(grant.businessType!=='restaurant'||typeof client.restaurantEta!=='function')return null;
  try{return await client.restaurantEta(business,branch);}catch{return null;}
 };
 let guestAdmin=null,serviceAdmin=null,restaurantCheckout=null;
 const initialOperations=()=>{
  const today=maputoDate();
  return {filters:{...operationsPeriod('week',today),branchId:null,category:'all'},snapshot:null,branches:null,
   page:0,cursors:[null],loading:false,error:'',financialReport:null,financialError:'',trend:[],trendError:'',trendFetchedAt:null};
 };
 let operations=initialOperations(),operationsSequence=0;
 let counterSummary=null;
 let counterSummaryFilters={from:maputoDate(),to:maputoDate(),branchId:null};
 let productPhotoPreviewURL=null;
 let lastLogoRetry=0;
 const clearProductPhotoPreview=()=>{
  if(productPhotoPreviewURL){URL.revokeObjectURL(productPhotoPreviewURL);productPhotoPreviewURL=null;}
 };
 const scope=()=>({userId:account.userId,businessId:grant.id,branchId});
 const confirmFiscal=async(form,message,{alreadyBusy=false}={})=>{
  const initial=scope(),before=fiscal;
  const accepted=await showConfirmModal({title:'Confirmar operação fiscal',message,danger:true,confirmText:'Confirmar',cancelText:'Voltar'});
  return accepted&&!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.()&&
   (alreadyBusy||!busy)&&grant.role==='owner'&&view==='settings'&&settingsSection==='fiscal'&&
   initial.userId===account.userId&&initial.businessId===grant.id&&initial.branchId===branchId&&before===fiscal&&root.contains(form);
 };
 const alertDaysKey=()=> 'pronto-alert-days:'+grant.id;
 const readAlertDays=()=>{
  try{
   const value=Number(localStorage.getItem(alertDaysKey()));
   return [7,15,30,60,90,180,365].includes(value)?value:30;
  }catch{return 30;}
 };
 alertDays=readAlertDays();
 // The same identity, colours and logo are reused by each formatted workbook.
 const fiscalDownloadBlob=async(blob,filename,r)=>{
  const b=grant.id;
  if(r?.business_id!==b||grant.role!=='owner'||signal.aborted||accessBlocked||client.isScreenLocked?.())throw Error('Exportação fiscal sem autorização.');
  if(disconnected())throw Error('Ligue-se à Internet para registar a exportação fiscal.');
  const manifest=await fiscalIntegrityManifest(blob,{filename,businessId:b,kind:r.kind,from:r.from,to:r.to});
  if(grant.id!==b||signal.aborted||accessBlocked||client.isScreenLocked?.())throw Error('Sessão alterada durante a exportação.');
  const registered=await client.recordFiscalExport(b,{...manifest,request_id:crypto.randomUUID(),hash_scope:'file_bytes'});
  manifest.export_id=registered.id;manifest.recorded_at=registered.recorded_at;
  if(grant.id!==b||signal.aborted||accessBlocked||client.isScreenLocked?.())throw Error('Sessão alterada durante a exportação.');
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  fiscal={...fiscal,integrityManifest:manifest,integrityResult:'',exportHistory:null};render();
 };
 const printFiscalReport=async(win,r,b)=>{
  // Print-to-PDF is browser controlled: identify the validated source, not inaccessible PDF bytes.
  glReportDocumentData(r);
  if(disconnected())throw Error('Ligue-se à Internet para registar a preparação do PDF.');
  const hash=await fiscalSHA256(JSON.stringify(r));
  if(grant.id!==b||signal.aborted||accessBlocked||client.isScreenLocked?.())throw Error('Sessão alterada durante a exportação.');
  const recorded=await client.recordFiscalExport(b,{business_id:b,kind:r.kind,from:r.from,to:r.to,filename:'pronto-'+r.kind+'-'+r.from+'-'+r.to+'.pdf',request_id:crypto.randomUUID(),hash_scope:'report_source',sha256:hash,byte_length:null});
  if(grant.id!==b||signal.aborted||accessBlocked||client.isScreenLocked?.())throw Error('Sessão alterada durante a exportação.');
  win.opener=null;win.document.write(glReportPrintHTML(r,branding,hash));win.document.close();
  fiscal={...fiscal,exportHistory:null};render();
 };
 const downloadBrandedExcel=async({title,period,summary=[],sections=[],filename,fiscalSource=null,isCurrent=()=>true})=>{
  if(!isCurrent())throw Error('report_context_changed');
  const documentBranding=branding;
  let logoPng=null;
  if(documentBranding?.logoPath){
   try{
    const signed=await client.documentLogoUrl(documentBranding.logoPath);
    const response=await fetch(signed,{cache:'no-store'});
    if(!response.ok)throw Error('logo_fetch_failed');
    const image=await createImageBitmap(await response.blob());
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,300/image.width,160/image.height);
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    image.close?.();
    const png=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('logo_conversion_failed')),'image/png'));
    logoPng=new Uint8Array(await png.arrayBuffer());
   }catch{/* The report remains available if the private logo is temporarily unavailable. */}
  }
  if(!isCurrent())throw Error('report_context_changed');
  const bytes=buildBrandedXLSX({branding:documentBranding,title,period,summary,sections,logoPng});
  if(fiscalSource)return fiscalDownloadBlob(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename,fiscalSource);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');
  link.href=url;link.download=filename;
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 };
 bindTraining(root,client,()=>accessBlocked?null:grant,signal,account.displayName||account.email);
 const authorizedView=target=>canOpenShopView(target,grant.role,grant.businessType)&&showBusinessMenuItem(target,enabledModules);
 const disconnected=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
 const leave=async()=>{
  closeScanner?.();
  clearProntoFeedback();
  aborter.abort();root.innerHTML='';
  try{await client.signOut();}finally{onLogout();}
 };
 // Every operation that acquires the busy flag must release its progress banner.
 // Confirmed success or actionable failure notifications are preserved.
 const finishBusy=()=>{busy=false;clearProntoLoadingFeedback();};
 const showMessage=(text,warning=false)=>{
  const safe=customerMessage(text,{warning});
  notice=safe;
  const el=root.querySelector('#shop-message');
  if(el){el.textContent=safe;el.classList.toggle('shop-error',warning);}
  const modalFeedback=root.querySelector('dialog[open] [data-opening-feedback],dialog[open] [data-service-feedback]');
  if(modalFeedback){modalFeedback.textContent=warning?safe:'';modalFeedback.hidden=!warning;}
  const inline=root.querySelector('#shop-checkout-feedback');
  if(inline){inline.textContent=warning?safe:'';inline.hidden=!warning;}
  const extra=root.querySelector('.sale-extras[open] [data-sale-extra-feedback]');
  if(extra){
   extra.textContent=warning?safe:'';extra.hidden=!warning;
   if(warning)extra.scrollIntoView({block:'nearest'});
  }
  // Global, screen-reader accessible feedback survives rerender() and empty cards.
  // Keep the existing inline notices as a secondary source of information.
  // Legacy customerMessage deliberately hides temporary statuses from inline text.
  // Show a safe, non-blocking progress indicator while the request is underway.
  const progress=!warning&&prontoFeedbackKind(text,false)==='loading'?String(text||'').trim():'';
  if(progress)showProntoFeedback(progress,{kind:'loading'});
  else if(safe)showProntoFeedback(safe,{kind:prontoFeedbackKind(safe,warning)});
  else if(busy)showProntoFeedback('A processar operação…',{kind:'loading'});
  else clearProntoFeedback();
 };
 const session=()=>cashState?ownOpenSession(cashState,account.userId):data?.sessions.find(s=>s.operatorId===account.userId)||null;
 const offlineCount=()=>offlineCashKeys(localStorage,scope()).length;
 const photoCache=new Map();
 const hydrateProductPhotos=(element=root)=>{
  for(const img of element.querySelectorAll('[data-shop-product-photo]')){
   const path=img.dataset.shopProductPhoto;
   if(!path||!client.productPhotoUrl)continue;
   const cached=photoCache.get(path);
   if(cached&&cached.expiresAt>Date.now()&&cached.url){img.src=cached.url;continue;}
   // Reuse in-flight signed URL requests when a quick tap triggers a re-render.
   const pending=cached&&cached.expiresAt>Date.now()?cached.pending:client.productPhotoUrl(path);
   if(!cached||cached.expiresAt<=Date.now())photoCache.set(path,{pending,expiresAt:Date.now()+230000});
   void pending.then(url=>{
    if(photoCache.get(path)?.pending===pending)photoCache.set(path,{url,expiresAt:Date.now()+230000});
    if(img.isConnected&&!signal.aborted)img.src=url;
   }).catch(()=>{
    if(photoCache.get(path)?.pending===pending)photoCache.delete(path);
    if(img.isConnected)img.alt='Fotografia indisponível';
   });
  }
 };
 const selectedAppearanceLogo=new WeakMap();
 const readBrandingForm=form=>{
  const fields=new FormData(form);
  return normalizeDocumentBranding({
   displayName:fields.get('display_name'),nuit:fields.get('nuit'),address:fields.get('address'),
   phone:fields.get('phone'),email:fields.get('email'),
   primaryColor:fields.get('primary_color'),secondaryColor:fields.get('secondary_color'),
   footerNote:fields.get('footer_note'),template:fields.get('template'),
   logoPath:branding?.logoPath||'',appBrandingEnabled:fields.has('app_branding_enabled')
  },grant.name);
 };
 const updateAppearancePreview=form=>{
  const preview=form.querySelector('#shop-appearance-preview');
  if(preview)preview.innerHTML=renderShopAppearancePreview(
   readBrandingForm(form),selectedAppearanceLogo.get(form)||brandLogoUrl,grant.name);
 };
 const accessibleRoute=route=>authorizedView(route.view)&&showBusinessMenuItem(route.view,enabledModules);
 const customerBridge=customerDisplay();
 let lastCustomerState='',customerConfirmationUntil=0;
 const customerBrand=()=>({name:branding?.displayName||grant.name,logo:brandLogoUrl});
 const publishCustomer=state=>{
  if(!customerBridge||accessBlocked||signal.aborted||client.isScreenLocked?.())return;
  const snapshot=JSON.stringify(state);
  if(snapshot===lastCustomerState)return;
  lastCustomerState=snapshot;
  void customerBridge.publish(state).catch(()=>{if(lastCustomerState===snapshot)lastCustomerState='';});
 };
 const resetCustomer=()=>{
  lastCustomerState='';customerConfirmationUntil=0;
  if(customerBridge)clearCustomerDisplay(window);
 };
 const syncCustomer=(tableForm=null)=>{
  if(!customerBridge||!data||root.inert)return;
  const brand=customerBrand();
  if(tableForm?.closest('details[open]')&&view==='restaurant'){
   const total=Number(tableForm.dataset.restaurantTotal);
   const cash=checkoutCashPreview({method:tableForm.elements.method.value,totalCents:total,
    receivedRaw:tableForm.elements.cash_received.value});
   customerConfirmationUntil=0;
   publishCustomer({phase:'cart',...brand,total,received:cash.received,
    change:cash.state==='short'?null:cash.change});
   return;
  }
  if(view!=='sell'||!cart.length){
   if(Date.now()>=customerConfirmationUntil)publishCustomer({phase:'idle',...brand});
   return;
  }
  customerConfirmationUntil=0;
  const form=root.querySelector('#shop-sale-form');
  const cash=checkoutCashPreview({method,totalCents:Number(form?.dataset.shopTotalCents),
   receivedRaw:form?.elements.namedItem('cash_received')?.value,
   cashPortionRaw:form?.elements.namedItem('pay_cash')?.value});
  if(cash.state==='short')cash.change=null;
  publishCustomer(customerBasket({...brand,cart,products:data.products,discount:grant.role==='cashier'?'0':discount,cash}));
 };
 const confirmCustomer=({total,credit=false,received=null,change=null})=>{
  if(!Number.isSafeInteger(total)||total<0)return;
  customerConfirmationUntil=Date.now()+8000;
  lastCustomerState='';
  publishCustomer({phase:credit?'credit':'paid',...customerBrand(),total,received,change});
 };
 signal.addEventListener('abort',resetCustomer,{once:true});
 window.addEventListener('pronto-customer-unlocked',()=>{lastCustomerState='';syncCustomer();},{signal});
 root.addEventListener('toggle',event=>{
  if(!event.target.matches?.('.restaurant-checkout'))return;
  const payment=event.target.querySelector('.service-payment');
  if(event.target.open){
   openSaleDialog(payment,()=>{
    event.target.open=false;
    event.target.querySelector('summary')?.focus({preventScroll:true});
    syncCustomer();
   });
   root.querySelectorAll('.restaurant-checkout[open]').forEach(details=>{
    if(details!==event.target)details.open=false;
   });
  }else if(payment?.open)payment.close();
  syncCustomer(root.querySelector('.restaurant-checkout[open] [data-shop-form="restaurant_tab_pay"]'));
 },{capture:true,signal});
 const render=()=>{
  if(!data||accessBlocked)return;
  if(root.querySelector('[data-personal-profile-dialog][open]'))return;
  clearProductPhotoPreview();
  routeHistory.record(view,settingsSection);
  restaurantCheckout?.capture();
  if(review&&!currentReview())review=null;
  if(method==='credit'&&!pending&&(!authorizedView('customers')||rxItems(cart,data.products).length))method='cash';
  const restoreSale=view==='sell'&&!cashierMode?captureSaleView(root):null;
  root.innerHTML=renderShopScreen({serviceMode,rxRequested:!!currentReview(),restaurantEta:etaContext(),serviceNotices:serviceAdmin?.getQueue(),orderNotices:guestAdmin?.getOrders(),guestNotices:guestAdmin?.getQueue(),menuSnapshot:menuScope?.business===grant.id&&menuScope?.branch===branchId?menuScope.snapshot:null,menuPhotos:menuScope?.business===grant.id&&menuScope?.branch===branchId?menuScope.photos:{},premiumStatus:premiumScope?.business===grant.id&&premiumScope?.branch===branchId?premiumScope.status:null,loyaltySnapshot:loyaltyScope?.business===grant.id&&loyaltyScope?.branch===branchId?loyaltyScope.snapshot:null,hrEnabled:hrBusinessId===grant.id&&hrEnabled,announcements:announcementBusiness===grant.id?announcements:[],trialStatus:trialStatusBusinessId===grant.id?trialStatus:null,account,grants:account.grants,grant,branches,branchId,data,cart,valueModeProducts:[...valueModeProducts],view,method,discount,query,feedback:notice,pending,
   draftAvailable:hasShopDraft(localStorage,scope()),credit,selectedCustomerId,customerQuery,debtFilter,creditDue,finance,supplierId,purchaseLines,pendingFinance,heldSales,returns,selectedReturnSaleId,inventory,selectedProductId,alertDays,inventoryQuery,inventoryFilters,report,reportFrom,reportTo,reportScope,branchManagement,transfers,restock,stockUsage,stockUsageShift,restaurant,restaurantSelection,transferLineCount,pendingTransfer,
   cashNoticeState:branchNotices.cash,shiftNoticeState:branchNotices.shift_handover,
   transferNotices:branchNotices.transfers.head,transferNoticePage:branchNotices.transfers.page,selectedTransfer:branchNotices.transfers.selected,
   restockNotices:branchNotices.restock.head,restockNoticePage:branchNotices.restock.page,selectedRestock:branchNotices.restock.selected,staffManagement,audit,auditSearch,staffCash,pharmacy,pharmacyTrace,traceFrom,traceTo,stockConference,stockConferencePeriod,stockConferenceFrom,stockConferenceTo,counterSummary,counterSummaryFilters,operations,today:maputoDate(),cashState,shiftHandover,pendingOffline:pendingCashOffline,menuOpen,sidebarCollapsed,notificationsOpen,cashierMode,branding,logoUrl:brandLogoUrl,settingsSection,enabledModules,navigationPreferences,navigationRole,catalogPreferences,catalogDraft,favoriteSearch,saleFilter,receiptPreferences,fiscal,aiHistory:prontoAIHistory,aiBusy:prontoAIBusy,aiError:prontoAIError,
   canGoBack:routeHistory.canMove(-1,accessibleRoute),canGoForward:routeHistory.canMove(1,accessibleRoute)});
  restoreSale?.({pending,quantity:cart.length});
  if(view==='settings'&&settingsSection==='terminais'&&grant.role==='owner'){
   const business=grant.id;
   mountTerminals(root,{client,business,confirm:confirmShop,current:()=>!signal.aborted&&!accessBlocked&&grant.id===business&&grant.role==='owner'&&view==='settings'&&settingsSection==='terminais'});
  }
  if(view==='tax_authority'){
   const business=grant.id,branch=branchId;
   mountTaxAuthority(root,{client,business,isCurrent:()=>!signal.aborted&&!accessBlocked&&grant.id===business&&branchId===branch&&view==='tax_authority'&&authorizedView('tax_authority')});
  }
  void operationsCharts.sync();
  guestAdmin?.render();serviceAdmin?.render();restaurantCheckout?.render();
  const recipePanel=root.querySelector('[data-recipe-panel]');
  if(recipePanel&&view==='inventory'&&grant.businessType==='restaurant'&&['owner','manager'].includes(grant.role)){
   const business=grant.id,branch=branchId,productId=selectedProductId,product=inventory?.products.find(p=>p.id===productId);
   mountRecipePanel(recipePanel,{client,business,branch,product,products:inventory?.products||[],
    isCurrent:()=>!signal.aborted&&!accessBlocked&&grant.id===business&&branchId===branch&&selectedProductId===productId&&view==='inventory'&&['owner','manager'].includes(grant.role)});
  }
  const restaurantReportPanel=root.querySelector('[data-restaurant-report-panel]');
  if(restaurantReportPanel&&view==='reports'&&restaurantEnabled()&&['owner','manager'].includes(grant.role)){
   const business=grant.id,branch=branchId;
   mountRestaurantReportPanel(restaurantReportPanel,{client,business,branch,signal,
    isCurrent:()=>!accessBlocked&&grant.id===business&&branchId===branch&&view==='reports'&&grant.businessType==='restaurant'&&['owner','manager'].includes(grant.role),
    onExport:async(format,snapshot,current)=>{
     if(!current()||snapshot.business_id!==business||snapshot.branch_id!==branch)throw Error('restaurant_report_context');
     const branchName=branches.find(b=>b.id===branch)?.name||'Filial';
     const documentBranding=branding;
     const businessName=grant.name;
     const title='Relatório operacional de restaurante';
     const payload=restaurantReportDocumentData(snapshot,branchName);
     const filename='restaurante-'+snapshot.start+'-'+snapshot.end;
     if(format==='xlsx'){
      await downloadBrandedExcel({...payload,title,period:snapshot.start+' a '+snapshot.end,filename:filename+'.xlsx',isCurrent:current});
     }else if(format==='csv'){
      const url=URL.createObjectURL(new Blob([restaurantReportCSV(snapshot,branchName,businessName)],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download=filename+'.csv';document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
     }else if(format==='pdf'){
      const win=window.open('','_blank');if(!win)throw Error('print_window_blocked');
      win.opener=null;
      try{
       const logoUrl=documentBranding?.logoPath?await client.documentLogoUrl(documentBranding.logoPath):'';
       if(!current())throw Error('restaurant_report_context');
       const html=brandedDocumentHTML({...payload,landscape:true,branding:documentBranding,logoUrl,title,
        subtitle:'Relatório interno · valores em meticais',scopeNote:'Documento não fiscal. Consulte as notas de interpretação.'});
       win.document.open();win.document.write(html);win.document.close();
       if(win.document.readyState==='complete'){if(!current())throw Error('restaurant_report_context');win.focus();win.print();}
       else win.addEventListener('load',()=>{if(!current()){win.close();return;}win.focus();win.print();},{once:true});
      }catch(error){win.close();throw error;}
     }
    }});
  }
  hydrateProductPhotos();
  syncCustomer();
  void mountCustomerDisplaySettings(root.querySelector('[data-customer-display-settings]'),customerBridge);
  void mountWindowsReceiptSettings(root.querySelector('[data-windows-print-settings]'),undefined,updateReceiptPreview);
 };
 const catalogSettingsOpen=()=>grant.role==='owner'&&view==='settings'&&settingsSection==='catalogo'&&Boolean(catalogPreferences);
 const updateSaleResults=()=>{
  const results=root.querySelector('#shop-product-results');
  if(!results)return;
  results.scrollTop=0;
  results.innerHTML=renderShopProductResults(data?.products||[],query,{fast:cashierMode,cart,saleFilter,catalogPreferences});
  hydrateProductPhotos(results);
 };
 const resetCatalogScope=()=>{
  catalogPreferences=undefined;catalogDraft=undefined;favoriteSearch='';saleFilter='';
 };
 const loadSaleCatalog=async()=>{
  if(!authorizedView('sell'))return undefined;
  try{return await client.saleCatalogPreferences?.(grant.id,branchId);}
  catch{return undefined;}
 };
 const loadShopPreference=async method=>{
  try{return await client[method]?.(grant.id);}
  catch{return undefined;}
 };
 const refreshHeaderAnnouncements=async()=>{
  if(signal.aborted||accessBlocked||client.isScreenLocked?.()||typeof client.headerAnnouncements!=='function')return;
  const business=grant.id,seq=++announcementSequence;
  try{
   const rows=await client.headerAnnouncements(business);
   if(signal.aborted||seq!==announcementSequence||grant.id!==business||accessBlocked||client.isScreenLocked?.())return;
   announcements=rows;announcementBusiness=business;
   const slot=root.querySelector('[data-shop-announcements]');
   if(slot){const html=renderHeaderAnnouncements(rows);if(slot.innerHTML!==html)slot.innerHTML=html;}
  }catch{if(seq===announcementSequence&&grant.id===business){announcements=[];announcementBusiness=null;root.querySelector('[data-shop-announcements]')?.replaceChildren();}}
 };
 const announcementTimer=setInterval(()=>void refreshHeaderAnnouncements(),60000);
 signal.addEventListener('abort',()=>clearInterval(announcementTimer),{once:true});
 const readOwnerTrial=async()=>{
  try{return grant.role==='owner'?await client.myTrialStatus(grant.id):null;}
  catch{return null;}
 };
 const loadFiscal=async()=>{
  if(typeof client.fiscalSnapshot!=='function')return null;
  const business=grant.id;
  const ownerDetails=async()=>{
   if(grant.role!=='owner'||typeof client.fiscalSeriesSnapshot!=='function')return {};
   try{
    const [series,workbench]=await Promise.all([
     client.fiscalSeriesSnapshot(business),client.fiscalWorkbench?.(business).catch(()=>null)
    ]);
    return {series,workbench:workbench??null};
   }catch{return {seriesError:true};}
  };
  const [snapshot,details]=await Promise.all([client.fiscalSnapshot(business),ownerDetails()]);
  return snapshot?{...snapshot,...details}:snapshot;
 };
 const loadProfile=async()=>{
  try{if(typeof client.personalProfile==='function')account.personalProfile=await client.personalProfile();}
  catch{/* A missing profile does not prevent sales. */}
 };
 const refresh=async(selectFirst=false)=>{
  checkoutRevision++;
  if(selectFirst){announcementSequence++;announcements=[];announcementBusiness=null;}
  void refreshHeaderAnnouncements();
  const profile=selectFirst&&account.personalProfile===undefined?loadProfile():null;
  const hrScope=grant.id;
  if(selectFirst){hrEnabled=false;hrBusinessId=null;}
  const preferences=Promise.all([loadShopPreference('businessModules'),loadShopPreference('shopNavigationPreferences'),
   authorizedView('sell')?loadShopPreference('saleReceiptPreferences'):undefined,loadShopPreference('hrEnabled')]);
  const applyPreferences=([modules,navigation,receipt,hr])=>{
   if(grant.id===hrScope){hrEnabled=hr===true;hrBusinessId=hrScope;}
   if(modules!==undefined)enabledModules=modules;
   if(navigation!==undefined)navigationPreferences=navigation;
   if(receipt!==undefined)receiptPreferences=receipt;
  };
  if(selectFirst){
   guestAdmin?.reset();serviceAdmin?.reset();
   routeHistory.clear();resetCatalogScope();resetBranchNotices();receiptPreferences=undefined;
   enabledModules=undefined;navigationPreferences=undefined;navigationRole='cashier';
   resetRestaurantEta();restaurant=null;pendingRestaurant=null;restaurantSelection='';
   restock=null;pendingRestock=null;stockUsage=null;pendingStockUsage=null;stockUsageShift='';
   operationsSequence++;operations=initialOperations();
   counterSummary=null;
   counterSummaryFilters={from:maputoDate(),to:maputoDate(),branchId:null};
   notificationsOpen=false;prontoAIHistory=[];prontoAIBusy=false;prontoAIError='';prontoAIScopeKey='';
   trialStatus=null;trialStatusBusinessId=grant.id;
   updateProntoLoading('A abrir a filial');
   const [availableBranches,trial]=await Promise.all([
    client.merchantBranches(grant.id,grant.businessType),readOwnerTrial()
   ]);
   branches=availableBranches;trialStatus=trial??null;
   if(!branches.length)throw Error('shop_no_branch');
   branchId=branches[0].id;serviceMode=branches[0].service||'tables';
   review=null;cashierMode=false;valueModeProducts.clear();cart=[];pending=null;method='cash';discount='0';query='';credit=null;selectedCustomerId='';customerQuery='';debtFilter='open';creditDue='';finance=null;supplierId='';purchaseLines=1;heldSales=[];resumedHoldId=null;holdIdToSave=null;returns=null;selectedReturnSaleId='';inventory=null;selectedProductId='';inventoryQuery='';inventoryFilters={};report=null;pharmacyTrace=null;stockConference=null;reportScope='branch';audit=null;auditPage=0;auditSearch='';
   applyPreferences(await preferences);
   view=shopStartView(grant,navigationPreferences,enabledModules);
  }
  if(!selectFirst)applyPreferences(await preferences);
  if(!authorizedView(view))view=shopStartView(grant,navigationPreferences,enabledModules);
  if(selectFirst)updateProntoLoading('A preparar os produtos e a caixa');
  const nextCatalog=loadSaleCatalog();
  data=await client.merchantSnapshot(grant.id,branchId,grant.businessType);
  if(view==='shift_handover')shiftHandover=await client.shiftHandoverSnapshot(grant.id,branchId);
  menuScope=null;premiumScope=null;loyaltyScope=null;resetRestaurantEta();
  if(restaurantEnabled()&&['owner','manager','cashier'].includes(grant.role)&&typeof client.restaurantPremiumStatus==='function'){
   const business=grant.id,branch=branchId;
   try{const status=await client.restaurantPremiumStatus(business,branch);
    if(grant.id===business&&branchId===branch&&!signal.aborted&&!accessBlocked)premiumScope={business,branch,status};
    if(status?.status==='active'&&view==='restaurant'&&typeof client.restaurantLoyalty==='function'){
     try{const [snapshot,decisions,campaigns,reviewQueue]=await Promise.all([
       client.restaurantLoyalty(business,branch,'snapshot'),
       client.restaurantLoyaltyDecision(business,branch,'queue'),
       client.restaurantLoyaltyCampaigns(business,branch,'list'),readLoyaltyReview(business,branch)]);
      if(grant.id===business&&branchId===branch&&!signal.aborted&&!accessBlocked)
       loyaltyScope={business,branch,snapshot:{...snapshot,pendingRewards:decisions.pending,awaitingDelivery:decisions.to_fulfill,campaigns:campaigns.campaigns,reviewQueue}};
     }catch{/* No missing optional module may interrupt the conventional POS. */}
    }
    if(status?.status==='active'&&view==='restaurant'&&typeof client.restaurantMenu==='function'){
     const snapshot=await client.restaurantMenu(business,branch),photos={};
     await Promise.all((data?.products||[]).filter(p=>p.photoPath||p.photo_path).slice(0,200).map(async p=>{try{photos[p.id]=await client.productPhotoUrl(p.photoPath||p.photo_path);}catch{}}));
     if(grant.id===business&&branchId===branch&&!signal.aborted&&!accessBlocked)menuScope={business,branch,snapshot,photos};
    }
   }catch{/* An unavailable optional add-on must not interrupt conventional POS. */}
  }
  if(authorizedView(view)&&['restaurant','kitchen','counter'].includes(view)){
   const business=grant.id,branch=branchId,epoch=++etaSequence;
   const [snapshot,estimate]=await Promise.all([client.restaurantSnapshot(business,branch),readRestaurantEta(business,branch)]);
   if(epoch===etaSequence&&grant.id===business&&branchId===branch&&!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.()){
    etaScope={business,branch,snapshot:estimate};restaurant=mergeRestaurantEtaSnapshot(snapshot,estimate);
   }
  }
  if(view==='restock')restock=await client.restockSnapshot(grant.id,branchId);
  if(view==='stock_usage'){
   stockUsage=await client.stockUsageSnapshot(grant.id,branchId);
   if(!stockUsage.items.some(item=>item.session_id===stockUsageShift))stockUsageShift='';
  }
  // Independent snapshots run in parallel so a slow secondary screen does not
  // force 10+ sequential network round-trips on a mobile connection.
  const loadBranding=async()=>{
   let settings;
   try{settings=typeof client.documentSettings==='function'?await client.documentSettings(grant.id):normalizeDocumentBranding({},grant.name);}
   catch{settings=normalizeDocumentBranding({},grant.name);}
   let logoUrl='';
   if(settings.logoPath&&typeof client.documentLogoUrl==='function'){
    try{logoUrl=await client.documentLogoUrl(settings.logoPath);}catch{/* Only the logo is unavailable. */}
   }
   return {settings,logoUrl};
  };
  const [nextPreferences,nextCatalogPreferences,nextBrand,nextCash,nextBranches,nextStaff,nextStaffCash,nextAudit,
   nextTransfers,nextCredit,nextFinance,nextHolds,nextReturns,nextInventory,nextPharmacy,nextPharmacyTrace,nextFiscal]=await Promise.all([
    preferences,nextCatalog,loadBranding(),
    typeof client.cashControl==='function'?client.cashControl('snapshot',cashData({})):null,
    grant.role==='owner'?client.manageBranch('list',{business_id:grant.id}):null,
    grant.role==='owner'?client.ownerStaffSnapshot(grant.id):null,
    grant.role==='owner'?client.ownerSuspendedCash(grant.id):null,
    view==='audit'&&grant.role==='owner'?client.ownerAuditSnapshot(grant.id,auditPage):audit,
    ['owner','manager','stock','finance'].includes(grant.role)?client.transferSnapshot(grant.id):null,
    typeof client.creditSnapshot==='function'?client.creditSnapshot(grant.id,branchId):null,
    typeof client.financeSnapshot==='function'?client.financeSnapshot(grant.id,branchId):null,
    typeof client.holdList==='function'&&['owner','manager','cashier'].includes(grant.role)?client.holdList(grant.id,branchId):[],
    typeof client.returnSnapshot==='function'&&['owner','manager'].includes(grant.role)?client.returnSnapshot(grant.id,branchId):null,
    typeof client.inventorySnapshot==='function'&&['owner','manager','stock','finance'].includes(grant.role)?client.inventorySnapshot(grant.id,branchId,grant.businessType):null,
    grant.businessType==='pharmacy'&&view==='pharmacy'&&typeof client.pharmacySnapshot==='function'?client.pharmacySnapshot(grant.id,branchId):null,
    grant.businessType==='pharmacy'&&view==='trace'&&authorizedView('trace')&&typeof client.pharmacyTraceSnapshot==='function'?client.pharmacyTraceSnapshot(grant.id,branchId,traceFrom,traceTo):null,
    loadFiscal(),profile
   ]);
  applyPreferences(nextPreferences);
  if(nextCatalogPreferences!==undefined)catalogPreferences=nextCatalogPreferences;
  if(saleFilter==='favorites'&&!data.products.some(product=>catalogPreferences?.favoriteProductIds.includes(product.id)))saleFilter='';
  if(saleFilter.startsWith('category:')&&!data.products.some(product=>categoryFilterValue(product.category||'')===saleFilter))saleFilter='';
  branding=nextBrand.settings;brandLogoUrl=nextBrand.logoUrl;
  cashState=nextCash?normalizeCashControl(nextCash):null;
  pendingCashOffline=offlineCount();
  branchManagement=nextBranches;staffManagement=nextStaff;staffCash=nextStaffCash;
  audit=nextAudit;transfers=nextTransfers;credit=nextCredit;finance=nextFinance;
  heldSales=nextHolds;returns=nextReturns;inventory=nextInventory;pharmacy=nextPharmacy;pharmacyTrace=nextPharmacyTrace;fiscal=nextFiscal;
  if(inventory?.products&&data?.products){
   const productsById=new Map(data.products.map(product=>[product.id,product]));
   inventory.products=inventory.products.map(p=>({...p,...productsById.get(p.id),medicine:p.medicine}));
  }
  if(credit&&selectedCustomerId&&!credit.customers.some(c=>c.id===selectedCustomerId&&c.active))selectedCustomerId='';
  staleSaleViews.clear();
  render();
  for(const target of Object.keys(noticeViews)){
   if(!branchNotices[target].head&&!branchNotices[target].busy)void loadBranchNotices(target,{interactive:true});
  }
  void guestAdmin?.refresh({includeQrs:['restaurant','counter'].includes(view),force:true});
  void serviceAdmin?.refresh({force:true});
 };
 const safeLoad=async(first=false,fullScreen=false,changingScope=false)=>{
  if(busy)return;busy=true;
  if(changingScope){
   data=null;cashState=null;review=null;restaurant=null;pendingRestaurant=null;cashierMode=false;
   root.innerHTML='<main class="shop-loading" aria-busy="true">A abrir o estabelecimento…</main>';
  }
  const loading=fullScreen||changingScope?startProntoLoading({title:changingScope?'A abrir o estabelecimento':'A actualizar a loja'}):null;
  let succeeded=false;
  try{
   await refresh(first);showMessage('');
   succeeded=true;
  }catch(e){
   if(e.message==='shop_no_branch'||e.detail==='branch_access_denied'){lockedScreen('no_branch');return;}
   if(e.message==='supabase_unauthorized'||e.message==='shop_access_required'){
    loading?.cancel();await leave();return;
   }
   if((first||changingScope||!data)&&!signal.aborted&&!accessBlocked){
    data=null;
    root.innerHTML='<section class="login-shell pronto-auth-test"><div class="panel login-panel">'+
     '<p role="alert" id="shop-message"></p><button type="button" data-reload-shop="'+(first?'business':'branch')+'">Tentar novamente</button>'+
     '<button type="button" class="secondary full" data-shop-logout>Terminar sessão</button></div></section>';
   }
   showMessage('Não foi possível abrir os dados da loja. Confirme a licença e a ligação à internet.',true);
  }finally{finishBusy();
   if(loading){if(succeeded)void loading.finish();else loading.cancel();}
  }
  if(first&&succeeded){
   if(view==='reports')await loadReports();
   if(view==='stock_check')await loadStockConference();
  }
 };
 const lockedScreen=(reason)=>{
  guestAdmin?.reset();serviceAdmin?.reset();
  announcementSequence++;announcements=[];announcementBusiness=null;
  root.querySelector('[data-personal-profile-dialog]')?.close();
  closeScanner?.();
  const message={
   blocked:'O seu acesso foi bloqueado pelo proprietário. Contacte o responsável.',
   outside_schedule:'Fora do horário de trabalho. Aguarde a abertura programada ou contacte o responsável.',
   suspended:'A sua conta está suspensa. Contacte o responsável.',
   business_unavailable:'A loja não está disponível. Contacte o responsável.',
   no_branch:'A sua conta não tem acesso a nenhuma filial activa. Contacte o proprietário.',
   not_associated:'A sua conta já não está associada a esta loja.'
  }[reason]||'Não é possível confirmar o acesso. Aguarde a ligação à internet.';

  operationsSequence++;operations=initialOperations();resetBranchNotices();
  resetCustomer();
  closeTraining(root.ownerDocument);
  accessBlocked=true;notificationsOpen=false;data=null;resetRestaurantEta();restaurant=null;pendingRestaurant=null;restaurantSelection='';shiftHandover=null;restock=null;pendingRestock=null;stockUsage=null;pendingStockUsage=null;stockUsageShift='';cart=[];pending=null;credit=null;finance=null;returns=null;inventory=null;branding=null;brandLogoUrl='';photoCache.clear();
  operationsCharts.clear();
  root.innerHTML='<section class="login-shell pronto-auth-test"><div class="panel login-panel">'+
   '<h2>Acesso ao Pronto POS encerrado</h2><p role="alert">'+esc(message)+'</p>'+
   '<p class="form-hint">A verificação é automática. Nenhum dado comercial fica disponível enquanto o acesso estiver bloqueado.</p>'+
   '<button type="button" data-shop-logout class="secondary full">Terminar sessão</button></div></section>';
 };
 const checkStaffAccess=async()=>{
  if(signal.aborted||grant.role==='owner'||accessCheckBusy)return !accessBlocked;
  if(disconnected())return !accessBlocked;
  accessCheckBusy=true;
  try{
   const state=await client.myAccessStatus(grant.id);
   if(!state.allowed){
    if(!accessBlocked)lockedScreen(state.reason);
    return false;
   }
   if(branchId||accessBlocked){
    const allowedBranches=await client.merchantBranches(grant.id,grant.businessType);
    if(!allowedBranches.length){
     if(!accessBlocked)lockedScreen('no_branch');
     return false;
    }
    if(!accessBlocked&&!allowedBranches.some(branch=>branch.id===branchId)){
     lockedScreen('no_branch');
    }
    if(!accessBlocked&&(branches.length!==allowedBranches.length||
     branches.some((branch,i)=>branch.id!==allowedBranches[i].id||branch.name!==allowedBranches[i].name))){
     if(busy)return true;
     photoCache.clear();
     await safeLoad(true);
     return !accessBlocked;
    }
   }
   if(accessBlocked){
    if(busy)return false;
    const latest=await client.account();
    const permitted=latest.grants.find(g=>g.id===grant.id);
    if(!permitted){lockedScreen('not_associated');return false;}
    account=latest;grant=permitted;accessBlocked=false;
    await safeLoad(true);
   }
   return true;
  }catch(error){
   if(error.message==='supabase_unauthorized'){await leave();return false;}
   if(!signal.aborted&&!accessBlocked)lockedScreen('connection_lost');
   return false;
  }finally{accessCheckBusy=false;}
 };
 const canViewBranchNotices=target=>showBusinessMenuItem(target,enabledModules)&&
  (target==='cash'||target==='shift_handover'?canReceiveCashNotice(grant.role):canReceiveTransfer(grant.role));
 const updateNoticePopover=()=>{
  const area=root.querySelector('.shop-notification-area');
  const trigger=area?.querySelector('[data-shop-notifications]');
  if(!trigger)return;
  trigger.setAttribute('aria-expanded',String(notificationsOpen));
  const current=area.querySelector('#shop-notification-panel');
  if(!notificationsOpen){current?.remove();return;}
  const canViewAlerts=authorizedView('alerts');
  const stock=canViewAlerts?inventoryNotificationSummary(inventory,grant.businessType==='pharmacy'?90:alertDays,grant.businessType):
   {total:0,items:[]};
  const template=document.createElement('template');
  template.innerHTML=renderShopNotificationPanel({stock,canViewAlerts,guests:guestAdmin?.getQueue(),orders:guestAdmin?.getOrders(),services:serviceAdmin?.getQueue(),
   cash:canViewBranchNotices('cash')?branchNotices.cash.head:null,
   shift:canViewBranchNotices('shift_handover')?branchNotices.shift_handover.head:null,
   transfers:canViewBranchNotices('transfers')?branchNotices.transfers.head:null,
   restock:canViewBranchNotices('restock')?branchNotices.restock.head:null});
  const panel=template.content.firstElementChild;
  if(current?.isEqualNode(panel))return;
  const watchFocus=current?.contains(document.activeElement);
  const active=watchFocus?document.activeElement:null;
  const focusAttribute=active&&[...Object.values(noticeViews).flatMap(({item,all})=>[item,all]),'data-service-notice','data-guest-notice','data-order-notice']
   .find(attribute=>active.hasAttribute(attribute));
  if(current)current.replaceWith(panel);else area.appendChild(panel);
  if(watchFocus){
   const button=focusAttribute&&Array.from(panel.querySelectorAll('['+focusAttribute+']'))
    .find(item=>item.getAttribute(focusAttribute)===active.getAttribute(focusAttribute));
   (button||trigger).focus({preventScroll:true});
  }
 };
 const refreshAlertBadges=()=>{
  const count=authorizedView('alerts')?inventoryNotificationSummary(inventory,grant.businessType==='pharmacy'?90:alertDays,grant.businessType).total:0;
  const total=count+(guestAdmin?.getQueue()?.pending_count||0)+restaurantOrderNoticeCount(guestAdmin?.getOrders())+restaurantServiceNoticeCount(serviceAdmin?.getQueue())+Object.keys(noticeViews).reduce((sum,target)=>
   sum+(canViewBranchNotices(target)?branchNotices[target].head?.total||0:0),0);
  for(const [selector,value] of [['[data-shop-alert-count]',count],['[data-shop-bell-count]',total]]){
   root.querySelectorAll(selector).forEach(badge=>{
    badge.hidden=value===0;badge.textContent=value>99?'99+':String(value);
    badge.setAttribute('aria-label',value+' alerta(s)');
   });
  }
  root.querySelector('[data-shop-view="alerts"]')?.setAttribute('aria-label','Alertas'+(count?' ('+count+')':''));
  root.querySelector('[data-shop-notifications]')?.setAttribute('aria-label','Notificações: '+total+' alerta(s)');
 };
 const updateNoticeSection=(target,focusTarget=null)=>{
  const config=noticeViews[target],state=branchNotices[target];
  const section=root.querySelector(config.section);
  if(!section||!focusTarget&&target!=='transfers'&&section.querySelector('form :focus, details[open]'))return;
  const active=section.contains(document.activeElement)?document.activeElement:null;
  const template=document.createElement('template');
  template.innerHTML=config.render({incoming:state.page||state.head,selected:state.selected,branches,branchId});
  const next=Array.from(template.content.childNodes);
  if(section.childNodes.length!==next.length||next.some((node,index)=>!node.isEqualNode(section.childNodes[index]))){
   section.replaceChildren(template.content);
   if(active&&!focusTarget){
    const attributes=[config.item,config.page,config.detailHeading,config.listHeading,'data-transfer-receive'];
    const attribute=attributes.find(name=>active.hasAttribute(name));
    const replacement=attribute&&Array.from(section.querySelectorAll('['+attribute+']'))
     .find(node=>node.getAttribute(attribute)===active.getAttribute(attribute));
    const formAction=active.closest('form')?.dataset.shopForm;
    const formButton=formAction&&Array.from(section.querySelectorAll('form button[type="submit"]'))
     .find(node=>node.form?.dataset.shopForm===formAction);
    (replacement||formButton||section.querySelector('h3'))?.focus({preventScroll:true});
   }
  }
  if(focusTarget)section.querySelector('['+focusTarget+']')?.focus();
 };
 const loadBranchNotices=async(target,{interactive=false,page=0,focusId=null,focusHeading=false}={})=>{
  const config=noticeViews[target],state=branchNotices[target];
  if(signal.aborted||accessBlocked||disconnected()||client.isScreenLocked?.()||!branchId||
   !canViewBranchNotices(target)||typeof client[config.load]!=='function'||
   (!interactive&&(busy||state.busy||document.hidden)))return;
  const business=grant.id,branch=branchId,request=++state.request;
  const current=()=>request===state.request&&!signal.aborted&&!accessBlocked&&
   grant.id===business&&branchId===branch&&canViewBranchNotices(target)&&!client.isScreenLocked?.();
  state.busy=true;
  try{
   const openPage=!interactive&&view===target?state.page?.page:null;
   const [result,olderPage]=await Promise.all([
    client[config.load](business,branch,page,focusId),
    openPage?client[config.load](business,branch,openPage).catch(()=>null):null
   ]);
   if(!current())return;
   if(page===0)state.head=result;
   if(view===target){
    if(interactive&&focusHeading)state.page=page===0?null:result;
    else if(olderPage&&state.page?.page===openPage)state.page=olderPage;
    if(state.page&&state.page.page*10>=result.total)state.page=null;
    if(focusId&&state.selected?.id===focusId)
     state.selected={id:focusId,record:result.detail,error:result.detail?'':config.missing};
   }
  }catch(error){
   if(!current())return;
   if(error.message==='supabase_forbidden'||error.message==='supabase_unauthorized'){
    state.head=null;state.page=null;state.selected=null;
   }else if(interactive&&focusId&&state.selected?.id===focusId){
    if(focusHeading)state.selected={id:focusId,error:config.failed};
   }else if(interactive&&page>0)showMessage('Não foi possível actualizar a lista.',true);
  }finally{
   if(request===state.request)state.busy=false;
   if(current()){
    refreshAlertBadges();updateNoticePopover();
    if(view===target)updateNoticeSection(target,focusHeading?
     (focusId&&page===0?config.detailHeading:config.listHeading):null);
   }
  }
 };
 const refreshBranchNotices=()=>{
  for(const target of Object.keys(noticeViews)){
   void loadBranchNotices(target,{focusId:view===target?branchNotices[target].selected?.id||null:null});
  }
 };
 let alertRefreshBusy=false;
 const refreshAlerts=async()=>{
  if(signal.aborted||accessBlocked||busy||alertRefreshBusy||disconnected()||document.hidden||
   client.isScreenLocked?.()||!authorizedView('alerts')||!branchId||typeof client.inventorySnapshot!=='function')return;
  alertRefreshBusy=true;
  const business=grant.id,branch=branchId,user=account.userId;
  try{
   const next=await client.inventorySnapshot(business,branch,grant.businessType);
   if(signal.aborted||accessBlocked||grant.id!==business||branchId!==branch||account.userId!==user||client.isScreenLocked?.())return;
   inventory=next;
   refreshAlertBadges();
   updateNoticePopover();
   if(view==='alerts'&&!root.querySelector('input:focus,textarea:focus,select:focus'))render();
  }catch{/* Keep the existing view; do not manufacture alerts on network failure. */}
  finally{alertRefreshBusy=false;}
 };
 const alertTimer=setInterval(()=>{void refreshAlerts();},120000);
 signal.addEventListener('abort',()=>clearInterval(alertTimer),{once:true});
 const branchNoticeTimer=setInterval(refreshBranchNotices,30000);
 signal.addEventListener('abort',()=>clearInterval(branchNoticeTimer),{once:true});
 const accessTimer=setInterval(()=>{void checkStaffAccess();},5000);
 signal.addEventListener('abort',()=>clearInterval(accessTimer),{once:true});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){closeScanner?.();return;}
  void checkStaffAccess().then(ok=>{if(ok){void refreshAlerts();refreshBranchNotices();}});
 },{signal});
 window.addEventListener('focus',()=>{void checkStaffAccess().then(ok=>{if(ok){void refreshAlerts();refreshBranchNotices();}});},{signal});
 const loadStockConference=async()=>{
  if(!authorizedView('stock_check')||disconnected()||client.isScreenLocked?.())
   return showMessage('A conferência precisa de um utilizador autorizado e ligação à Internet.',true);
  if(busy)return;
  busy=true;showMessage('A calcular o inventário por período…');
  try{
   const {from,to}=stockConferenceRange(maputoDate(),stockConferencePeriod,stockConferenceFrom,stockConferenceTo);
   const business=grant.id,branch=branchId;
   const result=await client.stockConferenceSnapshot(business,branch,from,to);
   if(business!==grant.id||branch!==branchId||signal.aborted||client.isScreenLocked?.())return;
   stockConference=result;
   render();showMessage('Lista preparada. Pode imprimir ou descarregar o Excel e conferir as mercadorias.');
  }catch(error){
   stockConference=null;render();
   showMessage('Não foi possível obter a conferência. ('+String(error.message||'erro')+')',true);
  }finally{finishBusy();}
 };
 const loadReports=async()=>{
  if(disconnected())return showMessage('Sem internet, não é possível actualizar relatórios.',true);
  if(busy)return;
  busy=true;showMessage('');
  try{
   report=await client.reportsSnapshot(grant.id,reportScope==='all'?null:branchId,reportFrom,reportTo);
   render();showMessage('Relatório actualizado. Os valores são operacionais e não substituem documentos fiscais.');
  }catch(error){report=null;render();showMessage('Não foi possível obter o relatório. Verifique as datas e permissões. ('+error.message+')',true);}
  finally{finishBusy();}
 };
 const loadCounterSummary=async(page=0)=>{
  if(busy||grant.role!=='owner')return;
  if(disconnected())return showMessage('É necessária ligação para consultar o resumo dos balcões.',true);
  const {branchId:summaryBranch,from,to}=counterSummaryFilters;
  busy=true;showMessage('');
  try{
   counterSummary=await client.ownerCounterShiftSummary(grant.id,summaryBranch,from,to,page);
   if(view==='counter_summary')render();
  }catch(error){
   counterSummary=null;
   render();
   showMessage(error.detail==='counter_summary_invalid_period'?
    'Escolha um período de até 31 dias, com datas até hoje.':
    'Não foi possível carregar o resumo dos balcões.',true);
  }finally{finishBusy();}
 };
 const updateOperationsResults=()=>{
  const target=root.querySelector('#shop-operations-results');
  if(!target)return;
  target.innerHTML=renderOperationsResults({...operations,modules:enabledModules,activeBranchId:branchId,
   restaurantEnabled:restaurantEnabled()});
  void operationsCharts.sync();
 };
 const loadOperations=async({page=0,quiet=false}={})=>{
  if(view!=='operations'||!authorizedView('operations')||accessBlocked||client.isScreenLocked?.())return;
  if(disconnected()){
   if(!quiet){operations.error='Ligue-se à Internet para actualizar o painel.';operations.financialReport=null;operations.financialError='Ligue-se à Internet para consultar os indicadores.';updateOperationsResults();}
   return;
  }
  if(quiet&&(operations.loading||busy||document.hidden))return;
  const request=++operationsSequence,business=grant.id,filters=operations.filters;
  const isCurrent=()=>!signal.aborted&&request===operationsSequence&&business===grant.id&&view==='operations';
  operations.loading=true;
  if(!quiet){operations.error='';updateOperationsResults();}
  try{
   const snapshot=await client.operationsDashboard(business,filters,operations.cursors[page]);
   if(!isCurrent()||client.isScreenLocked?.())return;
   operations.snapshot=snapshot;operations.page=page;operations.branches=snapshot.branches;operations.error='';
   const next=snapshot.events.at(-1);
   operations.cursors=operations.cursors.slice(0,page+1);
   if(snapshot.has_more&&next)operations.cursors.push({at:next.at,key:next.key});
   const select=root.querySelector('#shop-operations-form [name="branch_id"]');
   if(select){const options=operationsBranchOptions(snapshot.branches,select.value);if(select.innerHTML!==options)select.innerHTML=options;}
   // The activity RPC confirms permitted branches before financial data is requested.
   // Restricted managers must choose a single authorised branch, never the company aggregate.
   const cached=operations.financialReport;
   const sameScope=cached&&cached.branchId===filters.branchId&&cached.start===filters.from&&cached.end===filters.to;
   const refreshFinance=!sameScope||(page===0&&(!quiet||Date.now()-(operations.financialFetchedAt||0)>=120000));
   const clearTrend=()=>{operations.trend=[];operations.trendError='';operations.trendFetchedAt=null;};
   if(!filters.branchId&&grant.role!=='owner'&&data?.branchScopeLimited!==false){
    operations.financialReport=null;
    operations.financialError='Seleccione uma filial autorizada para consultar os indicadores financeiros.';clearTrend();
   }else if(filters.branchId&&!snapshot.branches.some(b=>b.id===filters.branchId)){
    operations.financialReport=null;
    operations.financialError='Não tem acesso aos indicadores desta filial.';clearTrend();
   }else if(refreshFinance){
    operations.financialReport=null;operations.financialError='';
    try{
     const financeResult=await client.reportsSnapshot(business,filters.branchId,filters.from,filters.to);
     if(!isCurrent()||client.isScreenLocked?.())return;
     if(financeResult.branchId!==filters.branchId||financeResult.start!==filters.from||financeResult.end!==filters.to)
      throw Error('dashboard_financial_scope');
     operations.financialReport=financeResult;operations.financialFetchedAt=Date.now();
     // At most seven bounded subqueries, two concurrent. Refresh manually or every five minutes.
     if(!sameScope||!operations.trendFetchedAt||(!quiet&&page===0)||Date.now()-operations.trendFetchedAt>=300000){
      const ranges=operationsTrendRanges(filters.from,filters.to);
      const trend=[];
      for(let i=0;i<ranges.length;i+=2){
       if(!isCurrent()||client.isScreenLocked?.()||accessBlocked)return;
       const batch=await Promise.allSettled(ranges.slice(i,i+2).map(async range=>{
        const row=ranges.length===1?financeResult:await client.reportsSnapshot(business,filters.branchId,range.from,range.to);
        if(row.branchId!==filters.branchId||row.start!==range.from||row.end!==range.to)throw Error('dashboard_trend_scope');
        return {...range,net:row.totals.net,expenses:row.totals.expenses};
       }));
       if(!isCurrent()||client.isScreenLocked?.()||accessBlocked)return;
       batch.forEach((r,j)=>trend.push(r.status==='fulfilled'?r.value:{...ranges[i+j],net:null,expenses:null}));
      }
      operations.trend=trend;
      operations.trendFetchedAt=Date.now();
      operations.trendError=trend.some(r=>r.net===null||r.expenses===null)?'Alguns intervalos estão indisponíveis; não representam vendas a zero.':'';
     }
    }catch{
     if(!isCurrent()||client.isScreenLocked?.())return;
     operations.financialError='Não foi possível consultar os indicadores financeiros para este período e filial.';clearTrend();
    }
   }
  }catch(error){
   if(!isCurrent())return;
   const denied=['operations_access_denied','operations_branch_denied'].includes(error.detail)||
    error.message==='supabase_unauthorized';
   if(denied)operations.snapshot=null;
   operations.financialReport=null;
   operations.financialError=denied?'Não tem acesso aos indicadores seleccionados.':'Não foi possível actualizar os indicadores financeiros.';
   operations.trend=[];operations.trendError='';operations.trendFetchedAt=null;
   operations.error=error.detail==='operations_invalid_period'?
    'Escolha um período de até 31 dias, com datas até hoje.':
    denied?'Não tem acesso aos dados seleccionados.':'Não foi possível actualizar o painel.';
  }finally{
   if(isCurrent()){
    operations.loading=false;
    updateOperationsResults();
   }
  }
 };
 const loadAudit=async()=>{
  if(disconnected())return showMessage('É necessário estar online para consultar a auditoria.',true);
  if(busy||grant.role!=='owner')return;
  busy=true;showMessage('');
  try{audit=await client.ownerAuditSnapshot(grant.id,auditPage);
   render();showMessage('Histórico de actividades actualizado.');}
  catch(error){audit=null;render();showMessage('Não foi possível consultar a auditoria. ('+error.message+')',true);}
  finally{finishBusy();}
 };
 const lockPending=()=>{if(!pending)return false;showMessage('Existe uma venda por confirmar. Reenvie o mesmo pedido ou confira a venda antes de descartá-lo.',true);return true;};
 const add=(id,delta=1)=>{
  if(lockPending())return;
  const p=data.products.find(x=>x.id===id);
  if(!p)return showMessage('Produto indisponível.',true);
  const item=cart.find(x=>x.productId===id);
  const q=(item?.quantity||0)+delta;
  if(q>(p.availableStock??p.stock))return showMessage('Stock insuficiente.',true);
  if(q<=0){
   cart=cart.filter(x=>x.productId!==id);
   valueModeProducts.delete(id);
   if(!cart.length)discount='0';
  }
  else if(item)item.quantity=q;
  else cart.push({productId:id,quantity:q});
  if(!cashierMode&&root.querySelector('[data-sale-stage="pay"]'))showSaleStage(root,'catalog',false);
  notice='';render();
 };
 const scanCode=code=>{
  if(accessBlocked||client.isScreenLocked?.()||view!=='sell'||!authorizedView('sell'))return 'Leitura disponível apenas no ponto de venda desbloqueado.';
  if(pending)return 'Resolva a venda pendente antes de adicionar outro produto.';
  const product=findScannedShopProduct(data?.products,code);
  if(!product)return 'Código não encontrado nesta loja.';
  const inCart=cart.find(row=>row.productId===product.id)?.quantity||0;
  if(inCart+1>(product.availableStock??product.stock))return 'Produto sem stock suficiente para esta venda.';
  add(product.id);return cashierMode?{accepted:true,name:product.name,productId:product.id,
   quantity:cart.find(row=>row.productId===product.id)?.quantity||0,
   itemCount:cart.reduce((n,row)=>n+Number(row.quantity||0),0),
   items:scannerCartSnapshot(cart,data.products)}:true;
 };
 const updateCashChangePreview=()=>{
  const form=root.querySelector('#shop-sale-form');
  const box=form?.querySelector('[data-shop-change-preview]');
  if(!form||!box)return;
  const preview=checkoutCashPreview({
   method,totalCents:Number(form.dataset.shopTotalCents),
   receivedRaw:form.elements.namedItem('cash_received')?.value??'',
   cashPortionRaw:form.elements.namedItem('pay_cash')?.value??'0'
  });
  box.dataset.state=preview.state;
  const amount=box.querySelector('[data-shop-change-amount]');
  const note=box.querySelector('[data-shop-change-note]');
  if(!amount||!note)return;
  const messages={
   waiting:['—','Introduza o valor recebido para calcular o troco.'],
   empty:['—','Adicione produtos à venda para calcular o troco.'],
   no_cash:['—','Este pagamento repartido não inclui dinheiro físico.'],
   invalid:['—','Introduza um valor de dinheiro válido.'],
   invalid_split:['—','Confira o valor da parte paga em dinheiro.'],
   exact:[MONEY(0),'Pagamento exacto. Não há troco.'],
   change:[MONEY(preview.change||0),'Troco a entregar ao cliente.'],
   short:['Falta '+MONEY(preview.shortfall||0),'O dinheiro recebido é insuficiente.'],
  };
  const [value,description]=messages[preview.state]||messages.invalid;
  amount.textContent=value;
  note.textContent=description;
  syncCustomer();
 };
 const updatePanel=(editingDiscount=false)=>{
  const panel=root.querySelector('#shop-checkout-panel');
  if(!panel||!data)return;
  const next=shopPaymentPanel({method,cart,products:data.products,discount,session:session(),role:grant.role,credit,selectedCustomerId,creditDue,valueModeProducts:[...valueModeProducts],pending,rxRequested:!!currentReview(),creditEnabled:showBusinessMenuItem('customers',enabledModules),businessType:grant.businessType,allowNoSession:cashState?.policy.openingRequired===false,fiscal,compact:cashierMode});
  const dialog=panel.querySelector('.sale-payment[open]');
  if(dialog){
   // Keep the top-layer dialog and its return focus intact while changing method.
   const template=document.createElement('template');
   template.innerHTML=next;
   const active=document.activeElement;
   const selector=active?.id==='shop-credit-customer'?'#shop-credit-customer':
    active?.hasAttribute('data-shop-credit')?'[data-shop-credit]':'[data-shop-method][aria-pressed="true"]';
   dialog.replaceChildren(...template.content.querySelector('.sale-payment').childNodes);
   panel.querySelector('.sale-client').replaceWith(template.content.querySelector('.sale-client'));
   dialog.querySelector(selector)?.focus({preventScroll:true});
  }else if(editingDiscount&&!cashierMode){
   // Do not displace the focused field or lose a tap on Pagar when the field blurs.
   const template=document.createElement('template');
   template.innerHTML=next;
   const fresh=template.content;
   const totals=panel.querySelector('.sale-totals');
   const discountField=totals.querySelector('.sale-discount');
   for(const child of [...totals.children])if(child!==discountField)child.remove();
   const updated=fresh.querySelector('.sale-totals');
   const marker=updated.querySelector('.sale-discount');
   while(updated.firstChild!==marker)totals.insertBefore(updated.firstChild,discountField);
   marker.remove();
   totals.append(...updated.childNodes);
   panel.querySelector('.sale-payment').replaceWith(fresh.querySelector('.sale-payment'));
   panel.querySelector('[data-sale-cart]').replaceWith(fresh.querySelector('[data-sale-cart]'));
  }else{
   const scroll=panel.querySelector('.sale-lines')?.scrollTop||0;
   const active=panel.contains(document.activeElement)?document.activeElement:null;
   panel.outerHTML=next;
   const updated=root.querySelector('#shop-checkout-panel');
   const list=updated?.querySelector('.sale-lines');
   if(list){
    list.scrollTop=scroll;hydrateProductPhotos(updated);
    const target=active?.matches('[data-shop-method]')?'[data-shop-method][aria-pressed="true"]':
     active?.matches('[data-shop-credit]')?'[data-shop-credit]':active?.id==='shop-sale-customer'?'#shop-sale-customer':null;
    if(target)updated.querySelector(target)?.focus({preventScroll:true});
   }
  }
  // The mobile payment shortcuts are outside the checkout panel; keep both
  // groups in sync without replacing the search field or the product list.
  root.querySelectorAll('.shop-methods-mobile-quick [data-shop-method]').forEach(button=>{
   const selected=button.dataset.shopMethod===method;
   button.setAttribute('aria-pressed',String(selected));
   button.classList.toggle('selected',selected);
  });
  syncCustomer();
 };
 const cashData=fields=>({business_id:grant.id,branch_id:branchId,...fields});
 const updateTablePayment=form=>{
  const cash=form.elements.method.value==='cash';
  for(const button of form.querySelectorAll('[data-service-method]'))button.setAttribute('aria-pressed',String(button.dataset.serviceMethod===form.elements.method.value));
  const input=form.elements.cash_received,change=form.querySelector('[data-restaurant-change]');
  form.querySelector('[data-restaurant-cash]').hidden=!cash;
  change.hidden=!cash;
  input.required=cash;
  form.querySelectorAll('[data-restaurant-digital]').forEach(el=>el.hidden=cash);
  if(!cash)return;
  if(!input.value.trim()){change.textContent='Indique o valor recebido para calcular o troco.';return;}
  try{
   const remaining=toCents(input.value)-Number(form.dataset.restaurantTotal);
   change.textContent=remaining<0?'Falta receber '+MONEY(-remaining):'Troco a entregar · '+MONEY(remaining);
  }catch{change.textContent='Indique um valor de dinheiro válido.';}
 };
 const receiptSettingsOpen=()=>grant.role==='owner'&&view==='settings'&&settingsSection==='taloes'&&Boolean(receiptPreferences);
 const makeReceiptPreview=form=>{
  const preferences=receiptSettingsFromForm(form);
  const device=readWindowsReceiptLayout(root.querySelector('[data-windows-print-settings]'));
  const layout=(device.paperFormat||preferences.paperFormat)==='a4'?'standard':preferences.layout;
  return {
   receipt:sampleSaleReceipt(grant.name,branches.find(branch=>branch.id===branchId)?.name||'',layout),
   branding,logoUrl:brandLogoUrl,receiptPreferences:preferences,...device
  };
 };
 const updateReceiptPreview=()=>{
  const form=root.querySelector('#shop-receipt-settings-form');
  const preview=form?.querySelector('#shop-receipt-settings-preview');
  if(!preview)return;
  const layout=makeReceiptPreview(form);
  preview.innerHTML=renderReceiptSettingsPreview(layout);
  const calibrationButton=form.querySelector('[data-shop-receipt-test="calibration"]');
  if(calibrationButton)calibrationButton.hidden=!(layout.printer&&layout.paperFormat!=='a4');
 };
 const printConfirmedReceipt=(receipt,options,paperFormat)=>{
  const desktop=windowsReceiptPrinter();
  if(desktop)return queueWindowsSaleReceipt(receipt,options,desktop).then(()=>showMessage('Recibo enviado para a fila de impressão.'));
  try{printSaleReceipt(receipt,{...options,paperFormat});}
  catch{showMessage('Não foi possível abrir a impressão. Podes tentar novamente em Vendas recentes.',true);}
 };
 const loadSavedReceipt=async(saleId,settlement=null)=>{
  const stored=await client.saleReceipt(grant.id,branchId,saleId,{signal,retail:receiptPreferences?.layout==='retail'});
  return savedSaleReceipt({...stored,
   shop:grant.name,branch:branches.find(b=>b.id===branchId)?.name||'',
   seller:stored.sale.seller_id===account.userId?account.email:'',settlement});
 };
 const showSavedReceipt=async(saleId,context,settlement=null)=>{
  const receipt=await loadSavedReceipt(saleId,settlement);
  const printOptions={branding,logoUrl:brandLogoUrl,receiptPreferences};
  void showSaleCompleteModal(receipt,{context,receiptPreferences,
   onPrint:paperFormat=>printConfirmedReceipt(receipt,printOptions,paperFormat)});
  return receipt;
 };
 // Sale reads have a shorter lifetime than the workspace. A new sale, a
 // full refresh or a scope switch invalidates any previous responses.
 const currentSaleScope=(business,branch,user)=>!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.()&&
  grant.id===business&&branchId===branch&&account.userId===user;
 const reconcileCheckout=async(request,revision,{rejected=false}={})=>{
  const {business_id:business,branch_id:branch}=request,user=account.userId;
  const same=()=>revision===checkoutRevision&&currentSaleScope(business,branch,user);
  if(!same())return;
  const readCredit=Boolean(request.customer_id||staleSaleViews.has('customers'));
  const [next,cash,customers]=await Promise.all([
   client.merchantSnapshot(business,branch,grant.businessType,{signal}),
   client.cashControl?.('snapshot',{business_id:business,branch_id:branch},{signal}),
   readCredit?client.creditSnapshot?.(business,branch):null
  ]);
  if(!same()||pending||!data)return;
  if((next.businessId&&next.businessId!==business)||(next.branchId&&next.branchId!==branch))return;
  if(cash)cashState=normalizeCashControl(cash);
  if(customers){
   credit=customers;staleSaleViews.delete('customers');staleSaleViews.delete('debts');
  }
  staleSaleViews.delete('history');staleSaleViews.delete('cash');
  // Never replace the next customer's cart, price list or payment form.
  if(!rejected&&cart.length){
   data={...data,sales:next.sales,sessions:next.sessions};return;
  }
  data=next;
  if(!rejected&&view==='sell'&&!busy&&!root.querySelector('.sale-payment[open]')){
   const grid=root.querySelector('#shop-product-results');
   if(grid&&!grid.contains(document.activeElement)){
    const top=grid.scrollTop;
    updateSaleResults();
    grid.scrollTop=top;
   }
  }
 };
 const saleConfirmed=async(request,result,receiptProducts)=>{
  const {business_id:business,branch_id:branch}=request,user=account.userId;
  if(signal.aborted||accessBlocked||grant.id!==business||branchId!==branch)return;
  const revision=++checkoutRevision;
  const isCurrent=()=>revision===checkoutRevision&&currentSaleScope(business,branch,user);
  const wasRepeated=result.duplicate===true;
  const cashDue=request.allocations?.find(payment=>payment.method==='cash')?.amount_cents;
  const cashReceived=cashDue?request.cash_received_cents:null;
  const cashChange=cashReceived==null?null:Math.max(0,cashReceived-cashDue);
  const printOptions={branding,logoUrl:brandLogoUrl,receiptPreferences};
  const shop=grant.name,branchName=branches.find(b=>b.id===branch)?.name||'',seller=account.email;
  // Commit the local checkout once, only after the server returned a sale ID.
  review=null;pending=null;pendingUncertain=false;cart=[];discount='0';method='cash';query='';creditDue='';
  selectedCustomerId='';valueModeProducts.clear();notice='';
  if(!wasRepeated){
   data={...data,products:productsAfterSale(data.products,request,result)};
   if(isCurrent())confirmCustomer({total:result.total_cents,credit:Boolean(request.due_on),received:cashReceived,change:cashChange});
  }
  for(const key of ['history','cash','inventory','products','alerts','returns','transfers','settings'])staleSaleViews.add(key);
  if(request.customer_id){staleSaleViews.add('customers');staleSaleViews.add('debts');}
  if(resumedHoldId&&typeof client.holdAction==='function'){
   const holdId=resumedHoldId;resumedHoldId=null;
   heldSales=heldSales.filter(hold=>hold.id!==holdId);
   void client.holdAction('hold_delete',cashData({hold_id:holdId})).catch(()=>{
    if(isCurrent())showMessage('Venda registada. Verifique o carrinho em Vendas em espera antes de o retomar.',true);
   });
  }
  render();
  if(!isCurrent())return;
  // Only the affected point-of-sale data is reconciled here. Other screens
  // load their fresh data on first use instead of delaying every payment.
  void reconcileCheckout(request,revision).catch(()=>{
   if(isCurrent()&&!busy&&view==='sell'&&!cart.length)showMessage('Venda registada. Actualize a loja para confirmar o stock e o caixa.',true);
  });
  let receipt,prepareReceipt=null;
  try{
   if(wasRepeated){
    // A replay can return just an ID. Read the recorded amounts, never
    // reconstruct them from a catalogue that may already have changed.
    showProntoFeedback('A confirmar os valores da venda…',{kind:'loading'});
    receipt=await loadSavedReceipt(result.sale_id,{duplicate:true,cashReceived,change:cashChange});
    if(!isCurrent())return;
    confirmCustomer({total:receipt.total,credit:receipt.credit,received:cashReceived,change:cashChange});
   }else{
    const build=storedSale=>{
     const at=storedSale?new Date(storedSale.created_at):null;
     return confirmedSaleReceipt({request,result,products:receiptProducts,storedSale,
      shop,branch:branchName,seller,at:at||undefined,referenceDate:at});
    };
    receipt=build(null);
    prepareReceipt=async()=>{
     if(!isCurrent())throw Error('sale_receipt_scope');
     const retail=printOptions.receiptPreferences?.layout==='retail';
     const stored=typeof client.saleReceiptInfo==='function'?
      await client.saleReceiptInfo(business,branch,result.sale_id,{retail,signal:AbortSignal.timeout?.(6000)||signal}):
      {id:result.sale_id,created_at:await client.saleCreatedAt?.(business,branch,result.sale_id)};
     if(!isCurrent()||stored?.id!==result.sale_id||!Number.isFinite(Date.parse(stored.created_at))||
      (stored.total_cents!=null&&Number(stored.total_cents)!==receipt.total))throw Error('sale_receipt_unavailable');
     return build(stored);
    };
   }
  }catch{
   if(isCurrent())showMessage('Venda confirmada. Consulte Vendas recentes para imprimir o recibo.');
   return;
  }
  // The success dialog already announces the outcome. Do not cover it with
  // a second toast, and do not rebuild the catalogue on "Nova venda".
  clearProntoFeedback();
  const status=root.querySelector('#shop-message');
  if(status)status.textContent=wasRepeated?'Venda anteriormente registada, sem duplicação.':receipt.credit?'Venda a crédito registada.':'Venda concluída.';
  void showSaleCompleteModal(receipt,{receiptPreferences,prepareReceipt,isCurrent,
   onPrint:(paperFormat,ready)=>printConfirmedReceipt(ready,printOptions,paperFormat)}).then(action=>{
   if(!isCurrent())return;
   if(status?.isConnected&&!notice)status.textContent='';
   if(action==='new'&&view==='sell')root.querySelector('#shop-search')?.focus({preventScroll:true});
  }).catch(()=>{if(isCurrent())showMessage('Venda confirmada. Consulte o histórico para imprimir o comprovativo.',true);});
 };
 const findConfirmedSale=async request=>{
  try{return await client.saleForRequest?.(request)||null;}
  catch{return null;}
 };
 const showPendingSale=message=>{
  render();
  showMessage(message,true);
  root.querySelector('[data-shop-check-sale]')?.focus();
 };
 const checkPendingSale=async({quiet=false}={})=>{
  if(!pending||busy||!authorizedView('sell')||client.isScreenLocked?.())return;
  if(disconnected())return showMessage('Sem internet. Volte a ligar-se para verificar o estado desta venda.',true);
  busy=true;
  if(!quiet)showMessage('A verificar venda…');
  const request=pending;
  try{
   const saleId=await findConfirmedSale(request);
   if(pending!==request||signal.aborted||client.isScreenLocked?.())return;
   if(saleId)await saleConfirmed(request,{sale_id:saleId,duplicate:true});
   else if(!quiet)showPendingSale('Ainda não foi possível confirmar o registo. Pode reenviar este mesmo pedido sem duplicar a venda.');
  }finally{finishBusy();}
 };
 const checkoutProgress=()=>{
  const form=root.querySelector('#shop-sale-form');
  const button=root.querySelector('[data-shop-retry]')||form?.querySelector('[type=submit]');
  if(!button)return ()=>{};
  const dialog=form?.closest('dialog[open]');
  const label=button.textContent;
  const note=document.createElement('p');
  note.className='sale-wait-note';note.setAttribute('role','status');
  (button.closest('.sale-dialog-actions')||button).before(note);
  const preventCancel=event=>event.preventDefault();
  dialog?.addEventListener('cancel',preventCancel);
  const controls=[...(dialog||form||root).querySelectorAll('button:enabled,input:enabled,select:enabled')];
  if(!controls.includes(button))controls.push(button);
  for(const control of controls)control.disabled=true;
  button.setAttribute('aria-busy','true');
  button.textContent=pending.due_on?'A registar a dívida…':'A confirmar a venda…';
  const timer=setTimeout(()=>{note.textContent='A aguardar confirmação. Não volte a cobrar ao cliente.';},4000);
  return ()=>{
   clearTimeout(timer);note.remove();
   dialog?.removeEventListener('cancel',preventCancel);
   for(const control of controls)if(control.isConnected)control.disabled=false;
   button.removeAttribute('aria-busy');button.textContent=label;
  };
 };
 const processSale=async()=>{
  if(!pending||busy||!authorizedView('sell')||client.isScreenLocked?.())return;
  if(disconnected())return showMessage('Sem internet. Quando a ligação voltar, verifique o estado desta venda.',true);
  showMessage('');busy=true;
  const request=pending;
  const receiptProducts=data.products;
  const stopProgress=checkoutProgress();
  const paymentValues=new Map([...root.querySelectorAll('#shop-sale-form input[name]:not([type="checkbox"])')]
   .map(input=>[input.name,input.value]));
  try{
   let result;
   try{
    result=await client.merchantAction(request.due_on?'credit_sale':'sale_complete',request);
    if(typeof result?.sale_id!=='string'||!result.sale_id)throw Error('sale_not_confirmed');
   }catch(error){
    if(pending!==request||signal.aborted)return;
    const rejection=checkoutRejection(error);
    if(rejection&&!pendingUncertain){
     pending=null;
     try{await reconcileCheckout(request,++checkoutRevision,{rejected:true});}catch{/* Keep the editable cart and explain the rejection. */}
     if(signal.aborted||accessBlocked||grant.id!==request.business_id||branchId!==request.branch_id)return;
     render();
     for(const input of root.querySelectorAll('#shop-sale-form input[name]')){
      if(paymentValues.has(input.name))input.value=paymentValues.get(input.name);
     }
     updateCashChangePreview();
     showMessage(rejection,true);
     return;
    }
    pendingUncertain=true;
    const saleId=await findConfirmedSale(request);
    if(pending!==request||signal.aborted)return;
    if(!saleId){
     showPendingSale(error.message==='supabase_unauthorized'?
      'A sessão expirou e a venda ainda está por confirmar. Confira o registo em Vendas recentes após voltar a entrar.':
      'A confirmação da venda não chegou. Verifique o estado antes de avançar com outra venda.');
     return;
    }
    result={sale_id:saleId,duplicate:true};
   }
   if(pending===request&&!signal.aborted)await saleConfirmed(request,result,receiptProducts);
  }finally{stopProgress();finishBusy();}
 };
 const execute=async(action,payload,productPhoto=null,medicine=null)=>{
  if(busy)return;
  if(disconnected())return showMessage('Sem ligação à internet. A operação não foi enviada.',true);
  busy=true;showMessage('');
  try{
   const result=action==='product_create'?
     await client.createProductWithPhoto(cashData(payload),productPhoto,medicine):
     ['cash_open','cash_close'].includes(action)&&typeof client.cashControl==='function'?
    await client.cashControl(action==='cash_open'?'open':'close',cashData(payload)):
    await client.merchantAction(action,cashData(payload));
   if(action==='cash_close')await loadBranchNotices('cash',{interactive:true,focusHeading:true,
    focusId:branchNotices.cash.selected?.id||null});
   if(action==='product_create'&&payload.allow_fractional===true){
    try{await client.productFractionUpdate({businessId:grant.id,branchId,productId:result.product_id,
     allowFractional:true,expectedRevision:result.revision});}
    catch(error){await refresh();render();showMessage('Produto criado, mas a venda fraccionada não foi activada. Abra Inventário e tente novamente. ('+error.message+')',true);return;}
   }
   await refresh();
   if(action==='product_create')view='products';
   if(action==='customer_save')view='customers';
   if(action==='debt_payment')view='debts';
   render();
   const summary=action==='product_create'?'Produto criado com código '+result.code:
    action==='stock_receive'?'Stock recebido e registado por lote.':
    action==='cash_open'?'Sessão de caixa aberta.':
    action==='cash_close'?'Caixa encerrado. Esperado: '+(Number(result.expected_cents)/100).toFixed(2)+' MT; diferença: '+(Number(result.difference_cents)/100).toFixed(2)+' MT.':
    action==='customer_save'?'Cliente guardado com sucesso.':
    action==='credit_policy'?'Limite de crédito actualizado com auditoria.':
    action==='debt_payment'?'Pagamento da dívida confirmado.':
    'Operação realizada.';
   showMessage(summary);
   // Report success only after the server confirms the mutation and refresh completes.
   // Do not repeat the existing, richer post-sale receipt dialog.
   void showSuccessModal({
    title:action==='product_create'?'Produto cadastrado!':
     action==='stock_receive'?'Recebimento confirmado!':
     action==='cash_open'?'Caixa aberto!':
     action==='cash_close'?'Caixa fechado!':
     action==='customer_save'?'Cliente guardado!':
     action==='debt_payment'?'Pagamento confirmado!':'Operação concluída!',
    message:summary,confirmText:'OK'
   });
  }catch(e){
   if(['supabase_unauthorized','shop_access_required'].includes(e.message)){await leave();return;}
   if(action==='product_create'&&String(e.message||'').startsWith('medicine_details_pending:')){
    await refresh();view='inventory';render();
    showMessage('O artigo foi criado mas ficou INACTIVO: a ficha do medicamento não foi guardada. Abra Inventário, seleccione o artigo e complete a ficha antes de enviar a fotografia. Código: '+e.message.split(':').slice(1).join(':'),true);
    return;
   }
   if(action==='product_create'&&String(e.message||'').startsWith('product_photo_pending:')){
    await refresh();
    view='inventory';render();
    showMessage('O artigo foi criado, mas permanece INACTIVO porque a fotografia não foi guardada. Abra Inventário, escolha o produto e envie a foto. NÃO volte a cadastrá-lo. Código: '+e.message.split(':').slice(1).join(':'),true);
    return;
   }
   if(terminalMessage(e)){
    showMessage(terminalMessage(e),true);
    void showInfoModal({title:'Terminal indisponível',message:terminalMessage(e),confirmText:'OK'});
    return;
   }
   const duplicate=action==='product_create'&&['23505','duplicate_key','unique_violation'].some(key=>String(e.message||'').includes(key));
   const detail=duplicate?'Já existe um produto com este código nesta filial. Introduza outro código.':
    'Operação rejeitada ou sem confirmação. Verifique os dados antes de tentar novamente. ('+String(e.message||'erro')+')';
   showMessage(detail,true);
   void showInfoModal({title:'Operação não concluída',message:detail,confirmText:'OK'});
  }finally{finishBusy();}
 };
 // Close the notification popover without re-rendering a merchant's input form.
 root.addEventListener('pointerdown',event=>{
  for(const menu of root.querySelectorAll('.shop-selling .shop-header details[open]')){
   if(!menu.contains(event.target))menu.open=false;
  }
  if(!notificationsOpen||event.target.closest('.shop-notification-area'))return;
  notificationsOpen=false;root.querySelector('.shop-notification-popover')?.remove();
  root.querySelector('[data-shop-notifications]')?.setAttribute('aria-expanded','false');
 },{signal});
 root.addEventListener('wheel',event=>{
  const bar=event.target.closest('.sale-categories');
  if(!bar||event.ctrlKey||event.shiftKey||event.deltaX||bar.scrollWidth<=bar.clientWidth)return;
  bar.scrollLeft+=event.deltaY;event.preventDefault();
 },{passive:false,signal});
 let menuReturnFocus=null;
 const setShopMenuOpen=(open,trigger)=>{
  const shell=root.querySelector('.shop-layout');
  if(!shell)return;
  if(open)menuReturnFocus=trigger?.matches('[aria-controls="shop-sidebar"]')?trigger:null;
  menuOpen=open;
  shell.classList.toggle('shop-menu-open',open);
  shell.querySelectorAll('[data-shop-menu-toggle][aria-expanded]').forEach(button=>button.setAttribute('aria-expanded',String(open)));
  const headerTrigger=shell.querySelector('.shop-mobile-menu-trigger');
  headerTrigger?.setAttribute('aria-label',open?'Fechar menu':'Abrir menu');
  if(open)shell.querySelector('.shop-sidebar-close')?.focus({preventScroll:true});
  else {
   const target=menuReturnFocus?.isConnected?menuReturnFocus:headerTrigger;
   target?.focus({preventScroll:true});menuReturnFocus=null;
  }
 };
 root.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&view==='sell'&&!notificationsOpen&&!event.defaultPrevented&&!event.target.closest('dialog')){
   const menu=root.querySelector('.shop-selling .shop-header details[open]');
   if(menu){menu.open=false;menu.querySelector('summary').focus();return;}
   const step=root.querySelector('.shop-selling')?.dataset.saleStage;
   if(step==='pay'||step==='cart'){showSaleStage(root,step==='pay'?'cart':'catalog');return;}
  }
  if(event.key==='Escape'&&menuOpen&&window.matchMedia('(max-width:830px)').matches){
   event.preventDefault();setShopMenuOpen(false);return;
  }
  if(event.key==='Tab'&&menuOpen&&window.matchMedia('(max-width:830px)').matches){
   const buttons=[...root.querySelectorAll('.shop-sidebar button:not([disabled])')].filter(button=>button.getClientRects().length);
   const first=buttons[0],last=buttons.at(-1);
   if(first&&last&&(!root.querySelector('.shop-sidebar')?.contains(document.activeElement)||
     (event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last))){
    event.preventDefault();(event.shiftKey?last:first).focus();
   }
  }
  if(event.key!=='Escape'||!notificationsOpen)return;
  notificationsOpen=false;root.querySelector('.shop-notification-popover')?.remove();
  const trigger=root.querySelector('[data-shop-notifications]');
  trigger?.setAttribute('aria-expanded','false');trigger?.focus({preventScroll:true});
 },{signal});
 root.addEventListener('click',event=>{
  const suggestion=event.target.closest('[data-pronto-ai-suggestion]');
  if(!suggestion||view!=='assistant')return;
  const input=root.querySelector('#pronto-ai-question');
  if(input){input.value=suggestion.dataset.prontoAiSuggestion||'';input.focus();}
 },{signal});
 root.addEventListener('submit',async event=>{
  const form=event.target.closest('#pronto-ai-form');
  if(!form)return;
  event.preventDefault();
  if(busy)return;
  if(view!=='assistant'||prontoAIBusy||!authorizedView('assistant')||accessBlocked)return;
  const question=String(new FormData(form).get('question')||'').trim();
  if(question.length<2)return;
  const userId=account.userId,businessId=grant.id,selectedBranch=branchId;
  const scopeKey=businessId+':'+selectedBranch;
  if(prontoAIScopeKey!==scopeKey){prontoAIHistory=[];prontoAIScopeKey=scopeKey;}
  const previous=prontoAIHistory.slice(-6);
  prontoAIHistory.push({role:'user',content:question});
  prontoAIBusy=true;prontoAIError='';render();
  try{
   if(disconnected())throw Error('ai_offline');
   const to=maputoDate(),from=maputoDate(new Date(Date.now()-29*86400000));
   const result=await client.prontoAI({business_id:businessId,branch_id:selectedBranch,from,to,question,history:previous});
   if(signal.aborted||account.userId!==userId||grant.id!==businessId||branchId!==selectedBranch)return;
   if(typeof result?.answer!=='string'||!result.answer.trim())throw Error('ai_empty');
   prontoAIHistory.push({role:'assistant',content:result.answer.trim()});
   prontoAIHistory=prontoAIHistory.slice(-12);
  }catch(error){
   if(!signal.aborted&&account.userId===userId&&grant.id===businessId&&branchId===selectedBranch){
    const code=error?.detail||error?.message||'';
    prontoAIError=({
     ai_not_configured:'O assistente ainda não está configurado. É necessário adicionar a chave da IA nas configurações seguras do servidor.',
     ai_offline:'Ligue-se à Internet para utilizar o Pronto AI.',
     reports_unavailable:'Não foi possível consultar os relatórios autorizados. Tente novamente.',
     role_not_allowed:'Este perfil não tem permissão para consultar o Pronto AI.',
     branch_access_denied:'Não tem acesso à filial seleccionada.',
     ai_rate_limited:'Aguarde um minuto antes de fazer outra pergunta.',
     ai_provider_unavailable:'O serviço de IA está temporariamente indisponível.',
     ai_provider_error:'O serviço de IA não conseguiu responder. Tente novamente.',
     ai_empty:'A IA não devolveu uma resposta. Tente reformular a pergunta.',
     business_access_denied:'Não foi possível confirmar o acesso a este negócio.'
    })[code]||'Não foi possível obter uma resposta. Verifique a ligação e tente novamente.';
    prontoAIHistory.pop();
   }
  }finally{
   if(!signal.aborted&&account.userId===userId&&grant.id===businessId&&branchId===selectedBranch){
    prontoAIBusy=false;if(view==='assistant'){render();root.querySelector('#pronto-ai-question')?.focus({preventScroll:true});}
   }
  }
 },{signal});
 const openOpening=continueSale=>{
  const dialog=root.querySelector('.sale-opening');
  if(!dialog)return;
  dialog.dataset.continueSale=String(continueSale);
  const submit=dialog.querySelector('.shop-submit');
  if(submit)submit.textContent=continueSale?'Abrir e continuar':'Confirmar abertura';
  openSaleDialog(dialog,()=>root.querySelector(continueSale?'.sale-pay':'[data-sale-open-cash]')?.focus({preventScroll:true}));
 };
 // A prescription is requested before collecting money. Reuse its sale key
 // for the exact cart only. The server independently checks it on completion.
 const beginPayment=async()=>{
  if(view!=='sell'||!authorizedView('sell')||busy||!cart.length||pending||accessBlocked||client.isScreenLocked?.())return;
  if(!session()&&cashState?.policy.openingRequired!==false)return openOpening(true);
  const items=grant.businessType==='pharmacy'?rxItems(cart,data.products):[];
  if(items.length){
   if(disconnected())return showMessage('Ligue-se à Internet para validar a receita.',true);
   const signature=reviewSignature();
   if(!currentReview()||review.expiry<=Date.now())review={signature,key:crypto.randomUUID(),expiry:Infinity,approved:false};
   const check=review;
   busy=true;
   try{
    check.approved=false;
    for(const item of items){
     const result=await client.pharmacyAction('request',cashData({sale_key:check.key,product_id:item.productId,quantity:item.quantity}));
     if(!result?.requested||result.sale_key!==check.key||!Number.isFinite(Date.parse(result.expires_at)))throw Error('review_invalid');
     check.expiry=Math.min(check.expiry,Date.parse(result.expires_at));
    }
    const snapshot=await client.pharmacySnapshot(grant.id,branchId);
    if(signal.aborted||client.isScreenLocked?.()||accessBlocked||currentReview()!==check||view!=='sell')return;
    check.approved=check.expiry>Date.now()&&items.every(item=>snapshot.requests.some(r=>r.sale_key===check.key&&
     r.product_id===item.productId&&Number(r.quantity)===item.quantity&&r.approved===true&&!r.used));
    if(!check.approved){
     render();showMessage('Pedido enviado. Após a aprovação em Receitas médicas, escolha Verificar validação.');return;
    }
   }catch{showMessage('Não foi possível confirmar a validação. Verifique a ligação antes de tentar novamente.',true);return;}
   finally{finishBusy();}
  }
  showMessage('');showSaleStage(root,'pay');
 };
 const openShopView=(target,section=null)=>{
  const requested=target;
  target=shopDestination(target,grant,enabledModules);
  if(!target||accessBlocked||client.isScreenLocked?.())return;
  if(target==='training'){
   if(menuOpen)setShopMenuOpen(false);
   void openTraining(root.ownerDocument);
   return;
  }
  if(requested==='sell'&&target==='restaurant'){
   serviceMode=branches.find(b=>b.id===branchId)?.service||'tables';
   restaurantSelection='';
  }
  if(view==='operations'||target==='operations'){operationsSequence++;operations.loading=false;}
  for(const [key,state] of Object.entries(branchNotices)){
   if(target!==key){state.page=null;state.selected=null;}
  }
  if(target==='sell'&&view!=='sell')cashierMode=false;
  closeScanner?.();view=target;menuOpen=false;notificationsOpen=false;notice='';
  if(section!==null&&settingsSection!==section){
   settingsSection=section;catalogDraft=undefined;favoriteSearch='';
  }
  if(view==='audit')audit=null;
  if(view==='shift_handover')shiftHandover=null;
  if(view==='restock')restock=null;
  if(view==='stock_usage')stockUsage=null;
  if(['restaurant','kitchen','counter'].includes(view))restaurant=null;
  render();
  if(staleSaleViews.has(view))return safeLoad(false,true);
  if(view==='reports')void loadReports();
  if(view==='counter_summary')void loadCounterSummary();
  if(view==='audit')void loadAudit();
  if(view==='stock_check')void loadStockConference();
  if(view==='operations')void loadOperations({page:operations.page});
  if(['shift_handover','restock','stock_usage','restaurant','kitchen','counter','pharmacy','trace'].includes(view))return safeLoad();
 };
 const selectInventoryProduct=id=>{
  const previous=selectedProductId;
  selectedProductId=id;render();
  const target=id?root.querySelector('.pronto-stock-profile'):
   Array.from(root.querySelectorAll('.ui-product')).find(btn=>btn.dataset.inventorySelect===previous);
  (target||root.querySelector('#shop-inventory-search'))?.focus();
 };
 const updateInventoryResults=()=>{
  const results=root.querySelector('#shop-inventory-results');
  if(results)results.innerHTML=renderInventoryResults(inventory,inventoryQuery,selectedProductId,inventoryFilters);
 };
 const searchable=()=>data&&!busy&&!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.();
 bindSearch(root,()=>{
  if(!searchable())return [];
  const activeGrant=grant.id,activeBranch=branchId;
  const action=(key,fn)=>()=>{
   if(searchable()&&grant.id===activeGrant&&branchId===activeBranch&&authorizedView(key))fn();
  };
  const items=shopNavigation(grant.role,grant.businessType,enabledModules).map(([key,name])=>({
   name,hint:'Área',open:action(key,()=>{if(key==='inventory')selectedProductId='';openShopView(key);})
  }));
  const stock=authorizedView('inventory')&&inventory;
  const products=stock?inventory.products:authorizedView('sell')&&grant.businessType!=='restaurant'?data.products:[];
  for(const p of products||[])items.push({name:p.name,hint:'Produto · '+p.code,keywords:[p.category,p.medicine?.active_ingredient].join(' '),
   open:action(stock?'inventory':'sell',()=>{
    if(stock){selectedProductId=p.id;openShopView('inventory');root.querySelector('.pronto-stock-profile')?.focus();}
    else{query=p.code||p.name;saleFilter='';openShopView('sell');root.querySelector('#shop-search')?.focus();}
   })});
  if(authorizedView('customers'))for(const c of credit?.customers||[])items.push({name:c.name,hint:'Cliente',keywords:c.phone,
   open:action('customers',()=>{customerQuery=c.name;openShopView('customers');root.querySelector('#shop-customer-search')?.focus();})});
  return items;
 },signal);
 root.addEventListener('click',async event=>{
  const el=event.target.closest('button');
  if(!el||busy||signal.aborted)return;
  if(el.hasAttribute('data-reload-shop')&&!accessBlocked&&!client.isScreenLocked?.())return safeLoad(el.dataset.reloadShop==='business',false,true);
  if((accessBlocked||client.isScreenLocked?.())&&!el.hasAttribute('data-shop-logout'))return;
  if(el.hasAttribute('data-sale-cancel')){
   el.closest('dialog')?.close();return;
  }
  if(el.hasAttribute('data-sale-open-cash')&&['sell','restaurant'].includes(view)&&authorizedView('cash')){
   if(!el.disabled&&!session()&&!pending)openOpening(el.hasAttribute('data-sale-pay'));
   return;
  }
   if(el.hasAttribute('data-sale-pin')){
    el.closest('details').open=false;
    const action=el.dataset.salePin==='change'?'[data-pin-change]':'[data-pin-lock]';
    document.querySelector('.pronto-pin-controls '+action)?.click();return;
   }
  if(view==='sell'&&!accessBlocked&&!client.isScreenLocked?.()&&authorizedView('sell')){
   if(el.hasAttribute('data-sale-filter')){
    saleFilter=el.dataset.saleFilter;
    for(const chip of root.querySelectorAll('[data-sale-filter]'))chip.setAttribute('aria-pressed',String(chip===el));
    el.scrollIntoView({inline:'nearest',block:'nearest'});updateSaleResults();return;
   }
   if(el.hasAttribute('data-sale-cart')||el.hasAttribute('data-sale-back')){
    showSaleStage(root,'cart');return;
   }
   if(el.hasAttribute('data-sale-products')){showSaleStage(root,'catalog');return;}
   if(el.hasAttribute('data-sale-pay')){
    if(!cart.length||el.disabled||lockPending())return;
    return beginPayment();
   }
   if(el.hasAttribute('data-sale-quotation')){
    if(!cart.length||pending||!data||restaurantEnabled())return;
    let html;
    try{
     const customer=authorizedView('customers')?credit?.customers.find(c=>c.active&&c.id===selectedCustomerId):null;
     html=cartQuotationHTML({cart,products:data.products,discount,fiscal,branding,logoUrl:brandLogoUrl,shop:grant.name,
      branch:branches.find(b=>b.id===branchId)?.name,customer});
    }catch{return showMessage('Confira os artigos, o desconto e as regras de IVA antes de criar a cotação.',true);}
    const win=window.open('','_blank');
    if(!win)return showMessage('Permita a abertura de janelas para imprimir ou guardar a cotação.',true);
    try{win.opener=null;win.document.open();win.document.write(html);win.document.close();}
    catch{win.close();showMessage('Não foi possível abrir a cotação. Tente novamente.',true);}
    return;
   }
   if(el.hasAttribute('data-sale-clear')){
    if(!cart.length||lockPending())return;
    if(!await confirmShop('Eliminar todos os artigos desta venda?')||busy||pending||!el.isConnected||client.isScreenLocked?.())return;
    cart=[];discount='0';method='cash';selectedCustomerId='';creditDue='';valueModeProducts.clear();
    resumedHoldId=null;holdIdToSave=null;notice='';render();return;
   }
   if(el.hasAttribute('data-sale-extras')){
    el.closest('details').open=false;
    const dialog=root.querySelector('.sale-extras');
    dialog.querySelector('[data-sale-extra-feedback]').hidden=true;
    dialog.showModal();return;
   }
   if(el.hasAttribute('data-sale-close')){el.closest('dialog').close();return;}
  }
  if(el.hasAttribute('data-service-notice')){
   const business=grant.id,branch=branchId,id=el.getAttribute('data-service-notice');
   notificationsOpen=false;updateNoticePopover();await openShopView('counter');
   if(!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.()&&grant.id===business&&branchId===branch&&view==='counter')serviceAdmin?.openRequest(id);return;
  }
  if(el.hasAttribute('data-guest-notice')||el.hasAttribute('data-order-notice')){
   notificationsOpen=false;updateNoticePopover();openShopView('counter');return;
  }
  if(el.hasAttribute('data-shop-reprint-sale')){
   const saleId=el.dataset.shopReprintSale;
   if(view!=='history'||!authorizedView('history')||!authorizedView('sell')||!data?.sales.some(sale=>sale.id===saleId))return;
   if(disconnected())return showMessage('Ligue-se à internet para consultar o recibo.',true);
   busy=true;
   try{await showSavedReceipt(saleId,'reprint');}
   catch{showMessage('Não foi possível abrir o recibo. Actualize as vendas e tente novamente.',true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-shop-receipt-test')){
   const form=el.closest('#shop-receipt-settings-form');
   if(!form||!receiptSettingsOpen())return;
   const {receipt,...options}=makeReceiptPreview(form);
   const paperFormat=options.paperFormat||options.receiptPreferences.paperFormat;
   const desktop=windowsReceiptPrinter();
   if(desktop&&!options.printer)return showMessage('Seleccione e guarde a impressora neste computador antes de imprimir o teste.',true);
   busy=true;
   try{
    if(desktop){
     await queueWindowsSaleReceipt(receipt,{...options,paperFormat,example:true,
      calibrationTest:el.dataset.shopReceiptTest==='calibration'},desktop);
     showMessage('Teste enviado para a fila de impressão.');
    }else printSaleReceipt(receipt,{...options,paperFormat,example:true});
   }catch(error){showMessage(desktop?error.message:'Não foi possível abrir a impressão de teste neste dispositivo.',true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-document-preview')){
   if(grant.role!=='owner')return;
   const form=root.querySelector('#shop-document-settings-form');
   if(!form)return;
   const draft=readBrandingForm(form);
   const win=window.open('','_blank');
   if(!win)return showMessage('Autorize a janela de pré-visualização.',true);
   win.opener=null;win.document.write(brandedDocumentHTML({
    branding:draft,logoUrl:selectedAppearanceLogo.get(form)||brandLogoUrl,title:'Pré-visualização de documento',
    subtitle:'Exemplo da identidade visual. Nenhum dado comercial é utilizado.',
    meta:[['Período','A definir'],['Filial','A definir']],
    sections:[{title:'Exemplo de tabela',columns:['Descrição','Quantidade','Valor (MT)'],rows:[]}],
    summary:[['Total ilustrativo','—']],scopeNote:'Documento de pré-visualização, sem validade fiscal.'
   }));
   win.document.close();return;
  }
  if(el.hasAttribute('data-shop-cashier-toggle')){
    if(!authorizedView('sell')||restaurantEnabled()||grant.businessType==='pharmacy')return;
    cashierMode=!(cashierMode&&view==='sell');closeScanner?.();
    notificationsOpen=false;menuOpen=false;
    // Only presentation changes. The current cart and payment survive.
    view='sell';render();return;
   }
   if(el.hasAttribute('data-shop-notifications')){
   notificationsOpen=!notificationsOpen;updateNoticePopover();
   if(notificationsOpen)refreshBranchNotices();
   root.querySelector('[data-shop-notifications]')?.focus({preventScroll:true});return;
  }
  const noticeTarget=Object.keys(noticeViews).find(target=>{
   const config=noticeViews[target];
   return el.hasAttribute(config.item)||el.hasAttribute(config.all)||el.hasAttribute(config.page);
  });
  if(noticeTarget){
   if(!canViewBranchNotices(noticeTarget))return;
   const config=noticeViews[noticeTarget],state=branchNotices[noticeTarget];
   if(el.hasAttribute(config.page)){
    const page=Number(el.getAttribute(config.page));
    if(view===noticeTarget&&Number.isSafeInteger(page)&&page>=0)
     void loadBranchNotices(noticeTarget,{interactive:true,page,focusId:state.selected?.id||null,focusHeading:true});
    return;
   }
   const id=el.getAttribute(config.item)||null;
   state.page=null;
   state.selected=id?{id}:null;
   if(view===noticeTarget)updateNoticeSection(noticeTarget);
   else openShopView(noticeTarget);
   notificationsOpen=false;updateNoticePopover();
   window.scrollTo({top:0});
   if(disconnected()&&state.selected){
    state.selected.error='Ligue-se à Internet para abrir este registo.';
    updateNoticeSection(noticeTarget,config.detailHeading);
   }else void loadBranchNotices(noticeTarget,{interactive:true,focusId:id,focusHeading:true});
   return;
  }
  if(el.hasAttribute('data-shop-notifications-all')){
   if(!authorizedView('alerts'))return;
   return openShopView('alerts');
  }
  if(el.hasAttribute('data-shop-menu-toggle')){setShopMenuOpen(!menuOpen,el);return;}
  if(el.hasAttribute('data-shop-sidebar-collapse')){
   sidebarCollapsed=!sidebarCollapsed;
   root.querySelector('.shop-layout')?.classList.toggle('shop-menu-collapsed',sidebarCollapsed);
   const label=sidebarCollapsed?'Expandir menu':'Recolher menu';
   el.setAttribute('aria-expanded',String(!sidebarCollapsed));el.setAttribute('aria-label',label);
   el.title=label;el.textContent=sidebarCollapsed?'→':'←';return;
  }
  if(el.hasAttribute('data-staff-personal-profile')){
   if(view!=='team'||grant.role!=='owner'||accessBlocked||client.isScreenLocked?.()||disconnected()||root.querySelector('[data-personal-profile-dialog]'))return;
   const employee=staffManagement?.staff.find(p=>p.id===el.dataset.staffPersonalProfile&&p.active);
   if(!employee)return;
   const businessId=grant.id;busy=true;
   try{
    const profile=await client.staffPersonalProfile(businessId,employee.id);
    if(signal.aborted||accessBlocked||client.isScreenLocked?.()||grant.id!==businessId||grant.role!=='owner'||view!=='team')return;
    openStaffPersonalProfile(root,{employee,profile,signal});
   }catch{showMessage('Não foi possível consultar o perfil do colaborador.',true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-shop-announcement')){
   if(grant.role!=='owner'||accessBlocked||client.isScreenLocked?.()||disconnected()||root.querySelector('[data-personal-profile-dialog]'))return;
   const business=grant.id;busy=true;
   if(el.closest('details'))el.closest('details').open=false;
   try{
    const rows=await client.headerAnnouncements(business);
    if(signal.aborted||grant.id!==business||accessBlocked||client.isScreenLocked?.())return;
    const dialog=document.createElement('dialog');dialog.className='personal-profile-dialog';dialog.dataset.personalProfileDialog='';dialog.setAttribute('aria-label','Comunicado da empresa');
    dialog.innerHTML='<form class="personal-profile-form"><header><h2>Comunicado da empresa</h2><button type="button" data-close aria-label="Fechar">×</button></header><div class="personal-profile-body"><p>Visível apenas aos colaboradores desta empresa. Deixe vazio para retirar o comunicado.</p><label>Mensagem (até 240 caracteres)<textarea name="message" rows="4" maxlength="240"></textarea></label><p role="status"></p></div><footer><button type="button" data-close>Cancelar</button><button type="submit">Guardar</button></footer></form>';
    const form=dialog.querySelector('form'),button=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]');
    form.elements.message.value=rows.find(r=>r.scope_key===business)?.message||'';
    const close=()=>{if(dialog.open)dialog.close();dialog.remove();signal.removeEventListener('abort',close);};
    dialog.addEventListener('close',close,{once:true});signal.addEventListener('abort',close,{once:true});dialog.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',close));
    form.addEventListener('submit',async event=>{
     event.preventDefault();event.stopPropagation();
     if(button.disabled||signal.aborted||grant.id!==business||accessBlocked||client.isScreenLocked?.())return;
     button.disabled=true;status.textContent='A guardar…';
     try{await client.saveHeaderAnnouncement(business,form.elements.message.value);if(dialog.isConnected){close();void refreshHeaderAnnouncements();showMessage('Comunicado actualizado.');}}
     catch{status.textContent='Não foi possível guardar o comunicado.';}finally{button.disabled=false;}
    });
    root.append(dialog);dialog.showModal();
   }catch{showMessage('Não foi possível consultar o comunicado.',true);}finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-shop-hr')){
   if(accessBlocked||client.isScreenLocked?.()||disconnected()||root.querySelector('[data-personal-profile-dialog]')||(!(hrBusinessId===grant.id&&hrEnabled)&&grant.role!=='owner'))return;
   const businessId=grant.id,owner=grant.role==='owner',userId=account.userId;
   const allowed=()=>!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.()&&grant.id===businessId&&account.userId===userId&&(grant.role==='owner')===owner;
   if(el.closest('details'))el.closest('details').open=false;
   const dialog=openHumanResources(root,{owner,businessName:grant.name,today:maputoDate(),signal,allowed,onEnabled:enabled=>{if(allowed()){hrEnabled=enabled;hrBusinessId=businessId;}},api:{
    snapshot:async({from,to})=>{
     const [enabled,requests,staff]=await Promise.all([client.hrEnabled(businessId),client.hrRequests(businessId,from,to),owner?client.ownerStaffSnapshot(businessId):null]);
     let salaryBalances=[],salaryUnavailable=false;
     if(enabled&&allowed())try{salaryBalances=await client.hrSalaryBalances(businessId,from,!owner);}catch{salaryUnavailable=true;}
     return {enabled,...requests,salaryBalances,salaryUnavailable,names:Object.fromEntries((staff?.staff||[]).map(p=>[p.user_id||p.id,p.name]))};
    },
    submit:value=>client.submitHrRequest(businessId,value),
    decide:(requestId,value)=>client.decideHrRequest(businessId,requestId,value)
   }});
   dialog.addEventListener('close',()=>{if(allowed())render();},{once:true});
   return;
  }
  if(el.hasAttribute('data-shop-profile')){
   if(accessBlocked||client.isScreenLocked?.()||root.querySelector('[data-personal-profile-dialog]'))return;
   if(disconnected())return showMessage('Ligue-se à Internet para consultar o seu perfil.',true);
   if(el.closest('details'))el.closest('details').open=false;
   busy=true;
   try{
    const profile=await client.personalProfile();
    const allowed=()=>!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.();
    if(!allowed())return;
    openPersonalProfile(root,{account,profile,save:value=>client.savePersonalProfile(value),allowed,signal,onSaved:result=>{
     account.personalProfile=result;render();showMessage('Perfil actualizado.');
    }});
   }catch{showMessage('Não foi possível consultar o perfil.',true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-shop-logout')){
   if(busy)return showMessage('Conclua a operação em curso antes de sair.',true);
   if(await confirmShop('Pretende terminar a sessão do Pronto POS?'))await leave();
   return;
  }
  if(el.hasAttribute('data-cash-export')){
   if(!['owner','manager'].includes(grant.role)||!cashState)return;
   const blob=new Blob([cashSessionsCSV(cashState)],{type:'text/csv;charset=utf-8'});
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='sessoes-caixa-pronto-pos.csv';document.body.appendChild(link);link.click();link.remove();
   URL.revokeObjectURL(url);return;
  }
  if(el.hasAttribute('data-staff-access-mode')){
   if(grant.role!=='owner'||disconnected())return showMessage('Apenas o proprietário pode alterar o acesso online.',true);
   const mode=el.dataset.staffAccessMode,target=el.dataset.staffUser;
   const employee=staffManagement?.staff.find(p=>p.id===target);
   if(!employee||!['auto','allow','block'].includes(mode))return;
   const confirmation={block:'Bloquear imediatamente',allow:'Autorizar imediatamente',auto:'Retomar o horário automático'}[mode];
   if(!await confirmShop(confirmation+' para '+employee.name+'?'))return;
   busy=true;showMessage('A actualizar acesso remoto no servidor…');
   void(async()=>{
    try{
     await client.ownerStaffAccessAction('mode',{business_id:grant.id,user_id:target,manual_mode:mode});
     await refresh();
     showMessage('Controlo remoto actualizado. O servidor já aplica o novo acesso.');
    }catch(error){showMessage('Não foi possível alterar o acesso. ('+error.message+')',true);}
    finally{finishBusy();}
   })();return;
  }
  if(el.hasAttribute('data-staff-suspend')||el.hasAttribute('data-staff-reactivate')){
   if(grant.role!=='owner'||disconnected())return showMessage('A alteração exige permissão de proprietário e ligação activa.',true);
   const mode=el.hasAttribute('data-staff-suspend')?'suspend':'reactivate';
   const target=mode==='suspend'?el.dataset.staffSuspend:el.dataset.staffReactivate;
   const user=staffManagement?.staff.find(p=>p.id===target);
   if(!user||!await confirmShop((mode==='suspend'?'Suspender':'Reactivar')+' a conta de '+user.name+
     '? As permissões no servidor mudam imediatamente.'))return;
   busy=true;showMessage('A actualizar permissões do colaborador…');
   void(async()=>{
    try{
     await client.ownerStaffAction(mode,{business_id:grant.id,user_id:target});
     await refresh();
     showMessage(mode==='suspend'?'Acesso ao negócio suspenso no servidor.':
      'Acesso reactivado. O colaborador deverá voltar a entrar para actualizar a interface.');
    }catch(error){showMessage('Não foi possível alterar o acesso. ('+error.message+')',true);}
    finally{finishBusy();}
   })();return;
  }
  if(el.hasAttribute('data-transfer-add')){
   const form=root.querySelector('[data-shop-form="transfer_send"]');
   const values=form?Array.from(form.elements).filter(x=>x.name).map(x=>[x.name,x.value]):[];
   transferLineCount=Math.min(10,transferLineCount+1);render();
   const next=root.querySelector('[data-shop-form="transfer_send"]');
   for(const [name,value] of values){
    const field=Array.from(next?.elements||[]).find(x=>x.name===name);
    if(field)field.value=value;
   }
   return;
  }
  if(el.hasAttribute('data-transfer-clear')){
   if(await confirmShop('Já verificou no histórico se esta expedição foi registada?')){
    pendingTransfer=null;render();
    showMessage('Referência local descartada. A operação já registada no servidor permanece.');
   }
   return;
  }
  if(el.hasAttribute('data-transfer-receive')||el.hasAttribute('data-transfer-cancel')){
   if(!['owner','manager','stock'].includes(grant.role)||disconnected())return showMessage('Esta acção exige ligação e permissão de gestão de stock.',true);
   const mode=el.hasAttribute('data-transfer-receive')?'receive':'cancel';
   const transferId=mode==='receive'?el.dataset.transferReceive:el.dataset.transferCancel;
   if(!await confirmShop(mode==='receive'?'Confirma a recepção física dos artigos nesta filial?':'Confirma o cancelamento antes da recepção e a reposição dos lotes na origem?'))return;
   busy=true;showMessage('A actualizar o movimento no servidor…');
   void(async()=>{
    try{
     const result=await client.transferAction(mode,{business_id:grant.id,transfer_id:transferId});
     await loadBranchNotices('transfers',{interactive:true,focusId:branchNotices.transfers.selected?.id||null,focusHeading:true});
     await refresh();
     showMessage((result.duplicate?'Operação já confirmada. ':mode==='receive'?'Stock recebido na filial de destino. ':'Stock devolvido à filial de origem. ')+
      'Ref. '+String(transferId).slice(0,8)+'.');
    }catch(error){showMessage('O movimento não foi confirmado. Actualize a lista e verifique o estado antes de repetir. ('+error.message+')',true);}
    finally{finishBusy();}
   })();return;
  }
  if(el.hasAttribute('data-catalog-action')){
   const kind=el.dataset.catalogKind,action=el.dataset.catalogAction,id=el.dataset.catalogId;
   if(!['owner','manager'].includes(grant.role))return showMessage('Apenas o proprietário ou gerente pode gerir estes registos.',true);
   if(lockPending()||disconnected())return showMessage('É necessário estar online e concluir as operações pendentes.',true);
   if(!['product','supplier','customer'].includes(kind)||!['archive','restore','delete'].includes(action))return;
   const selected=kind==='product'?inventory?.products.find(x=>x.id===id&&x.id===selectedProductId):
    kind==='supplier'?finance?.suppliers.find(x=>x.id===id&&x.id===supplierId):
    credit?.customers.find(x=>x.id===id&&x.id===selectedCustomerId);
   if(!selected)return showMessage('Seleccione novamente o registo antes de continuar.',true);
   const label={product:'produto',supplier:'fornecedor',customer:'cliente'}[kind];
   const question=action==='delete'?'Eliminar o '+label+' «'+selected.name+'»? Se existir histórico, será apenas desactivado.':
    action==='archive'?'Desactivar o '+label+' «'+selected.name+'»?':'Reactivar o '+label+' «'+selected.name+'»?';
   if(!await confirmShop(question))return;
   busy=true;showMessage('A confirmar alteração do registo…');
   try{
    const result=await client.catalogLifecycle({businessId:grant.id,branchId,kind,action,
     recordId:id,expectedRevision:kind==='product'?selected.revision:null});
    if(result?.record_id!==id||!['deleted','archived','restored'].includes(result?.outcome))
     throw Error('catalog_unconfirmed');
    if(result.outcome==='deleted'){
     if(kind==='product')selectedProductId='';
     else if(kind==='supplier')supplierId='';
     else selectedCustomerId='';
    }
    await refresh();
    const feedback=catalogFeedback(kind,action,result.outcome);
    showMessage(feedback.message);
    void showSuccessModal({...feedback,confirmText:'OK'});
   }catch(error){
    const known={
     product_revision_conflict:'O produto foi alterado por outro utilizador. Actualize a lista e tente novamente.',
     product_photo_required:'Este produto precisa de fotografia para ser reactivado.',
     catalog_permission_denied:'Não tem autorização para gerir este registo.',
     catalog_not_found:'O registo já não está disponível. Actualize os dados.',
     catalog_branch_unavailable:'A filial não está disponível.',
     catalog_unconfirmed:'A alteração não foi confirmada. Actualize os dados antes de repetir.'
    };
    showMessage(known[error.message]||'Não foi possível confirmar a operação. Actualize a lista antes de repetir.',true);
   }finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-finance-supplier')){supplierId=el.dataset.financeSupplier;render();return;}
  if(el.hasAttribute('data-finance-add-line')){
   const form=root.querySelector('[data-shop-form="purchase_receive"]');
   const values=form?Array.from(form.elements).filter(e=>e.name).map(e=>[e.name,e.value]):[];
   purchaseLines=Math.min(15,purchaseLines+1);render();
   const replacement=root.querySelector('[data-shop-form="purchase_receive"]');
   for(const [name,value] of values){const field=Array.from(replacement?.elements||[]).find(e=>e.name===name);if(field)field.value=value;}
   return;
  }
  if(el.hasAttribute('data-finance-discard')){
   if(await confirmShop('Já confirmou no histórico se a operação foi registada? Descartar uma tentativa NÃO reverte lançamentos existentes.')){pendingFinance=null;showMessage('Referência local descartada. Confirme o histórico antes de repetir.');}
   return;
  }
  if(el.hasAttribute('data-credit-customer')){selectedCustomerId=el.dataset.creditCustomer;render();return;}
  if(el.hasAttribute('data-credit-receipt')||el.hasAttribute('data-credit-statement')){
   if(!credit)return;
   const win=window.open('','_blank');
   if(!win)return showMessage('Autorize a janela de impressão.',true);
   win.opener=null;
   try{
    const debtId=el.dataset.creditReceipt;
    const customerId=debtId?credit.debts.find(d=>d.id===debtId)?.customerId:el.dataset.creditStatement;
    const logoUrl=branding?.logoPath?await client.documentLogoUrl(branding.logoPath):'';
    win.document.write(creditStatementHTML(credit,customerId,{debtId,branding,logoUrl}));
    win.document.close();
    win.addEventListener('load',()=>{win.focus();win.print();},{once:true});
   }catch{win.close();showMessage('Não foi possível gerar o extracto.',true);}return;
  }
  if(el.hasAttribute('data-credit-whatsapp')){
   try{window.open(creditWhatsAppURL(credit,el.dataset.creditWhatsapp),'_blank','noopener,noreferrer');}
   catch{showMessage('Verifique o telefone do cliente.',true);}return;
  }
  if(el.hasAttribute('data-shop-credit')){
   if(lockPending()||!authorizedView('customers')||rxItems(cart,data.products).length)return;method=method==='credit'?'cash':'credit';updatePanel();return;}
  if(el.hasAttribute('data-shop-refresh'))return void safeLoad(false,true);
  if(el.hasAttribute('data-branch-toggle')){
   if(grant.role!=='owner'||disconnected()||pending)return;
   const mode=el.dataset.branchActive==='true'?'deactivate':'reactivate';
   if(!await confirmShop('Confirmar '+(mode==='deactivate'?'desactivação':'reactivação')+' desta filial?'))return;
   busy=true;void(async()=>{try{
    await client.manageBranch(mode,{business_id:grant.id,branch_id:el.dataset.branchToggle});
    branches=await client.merchantBranches(grant.id,grant.businessType);
    await refresh();showMessage('Estado da filial actualizado.');
   }catch(e){showMessage(e.detail==='warehouse_has_counters'?
    'Este armazém abastece balcões. Altere primeiro o armazém principal desses balcões.':
    'Operação não realizada: '+e.message,true);}
   finally{finishBusy();}})();return;
  }
  if(el.hasAttribute('data-journal-load')||el.hasAttribute('data-journal-next')||el.hasAttribute('data-journal-export')){
   if(grant.role!=='owner'||view!=='audit'||!audit||accessBlocked||client.isScreenLocked?.())return;
   const b=grant.id,snapshot=audit;
   if(el.hasAttribute('data-journal-export')){
    if(snapshot.journal?.business_id!==b)return;
    const proof=journalExport(snapshot.journal);
    const url=URL.createObjectURL(new Blob([JSON.stringify(proof,null,2)],{type:'application/json;charset=utf-8'})),a=document.createElement('a');
    a.href=url;a.download='pronto-diario-electronico-'+(proof.rows[0]?.sequence_no||0)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);return;
   }
   if(disconnected())return showMessage('Ligue-se à Internet para consultar o diário.',true);
   const before=el.hasAttribute('data-journal-next')?snapshot.journal?.next_before:null;
   if(el.hasAttribute('data-journal-next')&&!before)return;
   busy=true;
   try{
    const journal=normalizeFiscalJournal(await client.ownerFiscalJournal(b,before),b,before);
    if(signal.aborted||accessBlocked||client.isScreenLocked?.()||grant.id!==b||view!=='audit'||audit!==snapshot)return;
    audit={...snapshot,journal};render();
   }catch(e){showMessage('Não foi possível consultar o diário electrónico. Actualize a auditoria.',true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-audit-chain-check')||el.hasAttribute('data-audit-chain-proof')){
   if(grant.role!=='owner'||view!=='audit'||!audit||busy||accessBlocked||client.isScreenLocked?.())return;
   const b=grant.id;
   if(el.hasAttribute('data-audit-chain-proof')){
    const check=audit.integrity;if(check?.business_id!==b)return;
    const proof={format:'pronto-audit-chain-checkpoint-v1',...check,official_signature:false};
    const url=URL.createObjectURL(new Blob([JSON.stringify(proof,null,2)],{type:'application/json;charset=utf-8'})),a=document.createElement('a');
    a.href=url;a.download='pronto-auditoria-integridade-'+check.last_sequence+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);return;
   }
   if(disconnected())return showMessage('Ligue-se à Internet para verificar a integridade.',true);
   busy=true;showMessage('A verificar toda a cadeia de auditoria…');
   const snapshot=audit;
   try{const check=await client.ownerAuditChainCheck(b);
    if(grant.id!==b||view!=='audit'||signal.aborted||accessBlocked||client.isScreenLocked?.()||audit!==snapshot)return;
    audit={...snapshot,integrity:check};render();showMessage(check.valid?'Integridade confirmada.':'Divergência detectada na auditoria.',!check.valid);
   }catch(e){if(grant.id===b&&audit===snapshot){audit={...snapshot,integrity:null};render();}showMessage('Verificação não concluída: '+String(e.message||e),true);}
   finally{finishBusy();}return;
  }
  if(el.hasAttribute('data-audit-prev')||el.hasAttribute('data-audit-next')){
   if(grant.role!=='owner')return;
   auditPage=Math.max(0,auditPage+(el.hasAttribute('data-audit-next')?1:-1));
   audit=null;render();void loadAudit();return;
  }
  if(el.hasAttribute('data-audit-export')){
   if(grant.role!=='owner'||!audit)return;
   const blob=new Blob([auditCSV(audit)],{type:'text/csv;charset=utf-8'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='auditoria-pronto-pos-pagina-'+(audit.page+1)+'.csv';
   document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);return;
  }
  if(el.hasAttribute('data-stock-conference-open')){
    if(!authorizedView('stock_check'))return;
    view='stock_check';menuOpen=false;stockConference=null;render();
    void loadStockConference();return;
   }
   if(el.hasAttribute('data-stock-conference-xlsx')){
    if(!authorizedView('stock_check')||!stockConference||
       stockConference.branchId!==branchId||stockConference.businessId!==grant.id)return;
    busy=true;showMessage('A preparar Excel com fórmula de diferença…');
    try{
     await downloadBrandedExcel({
      ...stockConferenceWorkbook(stockConference,branches.find(b=>b.id===branchId)?.name||'Filial'),
      filename:'conferencia-inventario-'+stockConference.from+'-'+stockConference.to+'.xlsx'
     });
     showMessage('Excel descarregado. Preencha a coluna «Contagem física»: a diferença será calculada automaticamente.');
    }catch(error){showMessage('Falhou a exportação Excel: '+String(error.message||'erro'),true);}
    finally{finishBusy();}
    return;
   }
   if(el.hasAttribute('data-stock-conference-pdf')){
    if(!authorizedView('stock_check')||!stockConference||
       stockConference.branchId!==branchId||stockConference.businessId!==grant.id)return;
    const win=window.open('','_blank');
    if(!win)return showMessage('Autorize a janela de impressão para guardar o PDF.',true);
    win.opener=null;
    try{
     const content=stockConferencePrintData(stockConference,branches.find(b=>b.id===branchId)?.name||'Filial');
     const logoUrl=branding?.logoPath?await client.documentLogoUrl(branding.logoPath):'';
     const html=brandedDocumentHTML({...content,landscape:true,branding,logoUrl,title:'Conferência física de inventário'});
     win.document.write(html);win.document.close();
     win.addEventListener('load',()=>{win.focus();win.print();},{once:true});
    }catch(error){win.close();showMessage('Falhou a preparação do PDF: '+String(error.message||'erro'),true);}
    return;
   }
   if(el.hasAttribute('data-report-print')){
   if(!report)return;
   const win=window.open('','_blank');
   if(!win)return showMessage('Autorize a janela de impressão.',true);
   win.opener=null;
   try{
    const payload=reportDocumentData(report);
    const logoUrl=branding?.logoPath?await client.documentLogoUrl(branding.logoPath):'';
    win.document.write(brandedDocumentHTML({
     ...payload,branding,logoUrl,title:'Relatório financeiro e operacional',
     subtitle:'Relatório interno do Pronto POS · valores expressos em meticais',
     scopeNote:'Lucro estimado depende dos custos de compra disponíveis. Documento não fiscal.'
    }));
    win.document.close();
    win.addEventListener('load',()=>{win.focus();win.print();},{once:true});
   }catch{win.close();showMessage('Não foi possível gerar o relatório para impressão.',true);}
   return;
  }
  if(el.hasAttribute('data-report-xlsx')){
   if(!report)return;
   busy=true;showMessage('A preparar a folha Excel...');
   try{
    const payload=reportDocumentData(report);
    await downloadBrandedExcel({
     ...payload,title:'Relatório financeiro e operacional',
     period:report.start+' a '+report.end,
     filename:'relatorio-pronto-pos-'+report.start+'-'+report.end+'.xlsx'
    });
    showMessage('Relatório Excel preparado.');
   }catch(e){showMessage('Não foi possível exportar o Excel: '+String(e.message||'erro'),true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-report-export')){
   if(!report)return;
   const blob=new Blob([reportsCSV(report)],{type:'text/csv;charset=utf-8'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='relatorio-pronto-pos.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);return;
  }
  if(el.hasAttribute('data-finance-jump')){
   const id=el.dataset.financeJump;
   const panel=[...root.querySelectorAll('.fiscal-workspace-panel')].find(node=>node.id===id);
   if(panel){panel.scrollIntoView({block:'start',behavior:'auto'});panel.querySelector('h3')?.focus({preventScroll:true});}
   return;
  }
  if(el.hasAttribute('data-shop-open-inventory')){if(authorizedView('inventory')){selectedProductId='';return openShopView('inventory');}return;}
  if(el.hasAttribute('data-inventory-select'))return selectInventoryProduct(el.dataset.inventorySelect);
  if(el.hasAttribute('data-inventory-back'))return selectInventoryProduct('');
  if(el.hasAttribute('data-inventory-clear')){
   inventoryQuery='';inventoryFilters={};render();root.querySelector('#shop-inventory-search')?.focus();return;
  }
  if(el.hasAttribute('data-inventory-page')){
   inventoryFilters.page=Number(el.dataset.inventoryPage);updateInventoryResults();
   root.querySelector('.ui-product')?.focus();return;
  }
  if(el.hasAttribute('data-inventory-xlsx')){
   if(!inventory||!authorizedView('shopping_list'))return;
   busy=true;showMessage('A preparar a lista Excel...');
   try{
    const suggestions=inventoryAlerts(inventory,alertDays).suggestions;
    await downloadBrandedExcel({
     title:'Lista automática de compras',period:'Gerado em '+maputoDate(),
     summary:[['Artigos sugeridos',suggestions.length],['Filial',branches.find(b=>b.id===branchId)?.name||'Filial']],
     sections:[{title:'Sugestões de compra · estimativa',columns:['Produto','Disponível','Vendido em 30 dias','Comprar'],
      rows:suggestions.map(x=>[x.name,x.available,x.sold30,x.suggested])}],
     filename:'lista-compras-pronto-pos-'+maputoDate()+'.xlsx'
    });
    showMessage('Lista de compras Excel preparada. Confirme as quantidades antes de encomendar.');
   }catch(e){showMessage('Não foi possível exportar a lista Excel: '+String(e.message||'erro'),true);}
   finally{finishBusy();}
   return;
  }
  if(el.hasAttribute('data-inventory-export')){
   if(!inventory)return;
   const csv=shoppingListCSV(inventory);
   const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
   const url=URL.createObjectURL(blob);
   const link=document.createElement('a');link.href=url;link.download='lista-compras-pronto-pos.csv';
   document.body.appendChild(link);link.click();link.remove();
   URL.revokeObjectURL(url);return;
  }

  if(el.hasAttribute('data-shop-hold')){
   if(lockPending()||!cart.length||disconnected())return showMessage('A venda em espera exige ligação; não foi guardada.',true);
   busy=true;const holdId=holdIdToSave||crypto.randomUUID();holdIdToSave=holdId;
   void(async()=>{
    try{
     await client.holdAction('hold_save',cashData({hold_id:holdId,cart,customer_id:selectedCustomerId||null}));
     holdIdToSave=null;cart=[];selectedCustomerId='';discount='0';method='cash';view='held';
     await refresh();showMessage('Venda suspensa na filial. O stock não foi reservado.');
    }catch(error){showMessage('Sem confirmação do servidor. Verifique a lista antes de repetir com a mesma referência.',true);}
    finally{finishBusy();}
   })();return;
  }
  if(el.hasAttribute('data-shop-hold-resume')){
   if(pending)return void lockPending();
   const held=heldSales.find(x=>x.id===el.dataset.shopHoldResume);if(!held)return;
   if(cart.length&&!await confirmShop('Substituir o carrinho actual por esta venda em espera?'))return;
   cart=held.cart.map(x=>({productId:x.productId,quantity:x.quantity}));
   selectedCustomerId=held.customerId||'';resumedHoldId=held.id;method='cash';discount='0';view='sell';render();
   showMessage('Venda retomada. O stock e os preços serão verificados novamente ao concluir.');return;
  }
  if(el.hasAttribute('data-shop-hold-delete')){
   if(!await confirmShop('Eliminar este carrinho em espera? Não existe venda concluída a cancelar.'))return;
   busy=true;void(async()=>{
    try{await client.holdAction('hold_delete',cashData({hold_id:el.dataset.shopHoldDelete}));
     await refresh();showMessage('Carrinho em espera eliminado.');}
    catch{showMessage('Não foi possível remover o carrinho.',true);}
    finally{finishBusy();}
   })();return;
  }

  if(el.hasAttribute('data-shop-draft-clear')){
   if(await confirmShop('Apagar o rascunho encriptado deste dispositivo? Isto não cancela vendas já registadas na loja.')){
    clearShopDraft(localStorage,scope());render();showMessage('Rascunho local apagado.');
   }return;
  }
  if(el.hasAttribute('data-shop-product-scan')){
    if(view!=='products'||!authorizedView('products')||client.isScreenLocked?.())return;
    closeScanner?.();
    closeScanner=openShopCodeScanner({onCode:code=>{
      const form=root.querySelector('[data-shop-form="product_create"]');
      const input=form?.elements.namedItem('code');
      if(!input)return 'Formulário de cadastro indisponível.';
      input.value=code;
      const generated=form.elements.namedItem('generate_code');
      if(generated)generated.checked=false;
      return true;
    },onClose:()=>{closeScanner=null;}});
    return;
   }
   if(el.hasAttribute('data-shop-scan')){
   if(!authorizedView('sell')||view!=='sell'||accessBlocked||client.isScreenLocked?.())return;
   closeScanner?.();
   closeScanner=openShopCodeScanner({onCode:scanCode,continuous:cashierMode,
    items:scannerCartSnapshot(cart,data?.products),
    onDone:()=>root.querySelector('#shop-checkout-panel')?.scrollIntoView({block:'start',behavior:'smooth'}),
    onClose:()=>{closeScanner=null;}});
   return;
  }
  if(el.hasAttribute('data-shop-add'))return void add(el.dataset.shopAdd);
  if(el.hasAttribute('data-shop-fast-minus'))return void add(el.dataset.shopFastMinus,-1);
  if(el.hasAttribute('data-shop-value-toggle')){
   if(lockPending())return;
   const id=el.dataset.shopValueToggle;
   if(valueModeProducts.has(id))valueModeProducts.delete(id);else valueModeProducts.add(id);
   render();return;
  }
  if(el.hasAttribute('data-remove')){
   if(lockPending())return;
   cart=cart.filter(x=>x.productId!==el.dataset.remove);
   valueModeProducts.delete(el.dataset.remove);
   if(!cart.length)discount='0';
   render();return;
  }
  if(el.hasAttribute('data-qty'))return void add(el.dataset.id,Number(el.dataset.qty));
  if(el.hasAttribute('data-shop-held-tab')){if(!authorizedView('held'))return;view='held';render();return;}
  if(el.hasAttribute('data-shop-sell-tab'))return openShopView('sell');
  if(el.hasAttribute('data-fiscal-step')){
   const step=el.dataset.fiscalStep;
   if(grant.role==='owner'&&['personalizacao','fiscal'].includes(step))openShopView('settings',step);
   return;
  }
  if(el.hasAttribute('data-shop-settings-section')){
   if(grant.role!=='owner'||view!=='settings')return;
   settingsSection=el.dataset.shopSettingsSection;catalogDraft=undefined;favoriteSearch='';render();
   root.querySelector('.owner-settings-heading')?.scrollIntoView({block:'start',behavior:'smooth'});
   return;
  }
  if(el.matches('[data-catalog-favorite],[data-catalog-move],[data-catalog-order-reset]')){
   if(!catalogSettingsOpen())return;
   catalogDraft??=saleCatalogDraft(catalogPreferences,data.products);
   const id=el.dataset.catalogFavorite;
   if(id!==undefined){
    if(!data.products.some(product=>product.id===id))return;
    const favorites=catalogDraft.favoriteProductIds;
    if(favorites.includes(id))catalogDraft.favoriteProductIds=favorites.filter(value=>value!==id);
    else if(favorites.length<FAVORITE_PRODUCT_LIMIT)favorites.push(id);
    else return showMessage('Pode guardar até '+FAVORITE_PRODUCT_LIMIT+' favoritos por filial.',true);
   }else if(el.hasAttribute('data-catalog-order-reset')){
    catalogDraft.categoryOrder=[];
   }else{
    const categories=saleCatalogCategories(data.products,catalogDraft.categoryOrder);
    const index=categories.indexOf(el.dataset.catalogCategory);
    const next=index+(el.dataset.catalogMove==='up'?-1:1);
    if(index<0||next<0||next>=categories.length)return;
    [categories[index],categories[next]]=[categories[next],categories[index]];
    catalogDraft.categoryOrder=categories;
   }
   render();
   if(id!==undefined)root.querySelector('#shop-catalog-favorite-search')?.focus({preventScroll:true});
   else if(el.dataset.catalogMove){
    const buttons=[...root.querySelectorAll('[data-catalog-move]:not(:disabled)')]
     .filter(button=>button.dataset.catalogCategory===el.dataset.catalogCategory);
    (buttons.find(button=>button.dataset.catalogMove===el.dataset.catalogMove)||buttons[0])?.focus({preventScroll:true});
   }
   return;
  }
  if(el.hasAttribute('data-shop-pin-change')||el.hasAttribute('data-shop-pin-lock')){
   if(grant.role!=='owner')return;
   const action=el.hasAttribute('data-shop-pin-change')?'data-pin-change':'data-pin-lock';
   const control=document.querySelector('.pronto-pin-controls ['+action+']');
   if(!control)return showMessage('O controlo de PIN está indisponível nesta sessão.',true);
   control.click();return;
  }
  if(el.hasAttribute('data-shop-route')){
   if(lockPending())return;
   const direction=el.dataset.shopRoute;
   const destination=routeHistory.move(direction==='back'?-1:1,accessibleRoute);
   if(destination){
    openShopView(destination.view,destination.section);
    const arrows=root.querySelectorAll('[data-shop-route]:not(:disabled)');
    ([...arrows].find(button=>button.dataset.shopRoute===direction)||arrows[0])?.focus({preventScroll:true});
    window.scrollTo({top:0});
   }
   return;
  }
  if(el.hasAttribute('data-shop-view')){if(el.dataset.shopView==='inventory')selectedProductId='';openShopView(el.dataset.shopView);return;}
  if(el.hasAttribute('data-operations-period')){
   if(view!=='operations'||!authorizedView('operations')||accessBlocked)return;
   const range=operationsPeriod(el.dataset.operationsPeriod,maputoDate());
   const form=root.querySelector('#shop-operations-form');
   if(!range||!form)return;
   form.elements.namedItem('from').value=range.from;
   form.elements.namedItem('to').value=range.to;
   form.requestSubmit();
   return;
  }
  if(el.hasAttribute('data-operations-page')){
   const page=operations.page+(el.dataset.operationsPage==='next'?1:-1);
   if(view==='operations'&&!operations.loading&&page>=0&&page<operations.cursors.length)void loadOperations({page});
   return;
  }
  if(el.hasAttribute('data-counter-summary-page')){
   const page=Number(el.dataset.counterSummaryPage);
   if(view==='counter_summary'&&Number.isInteger(page)&&page>=0)void loadCounterSummary(page);
   return;
  }
  if(el.hasAttribute('data-restock-pick')){
   if(view!=='restock'||busy||!authorizedView('restock'))return;
   const product=restock?.low_stock?.find(item=>item.id===el.dataset.restockPick);
   if(!product||product.request_status)return;
   const form=root.querySelector('[data-shop-form="restock_request"]');
   if(!form)return;
   form.elements.namedItem('product_id').value=product.id;
   const quantity=form.elements.namedItem('quantity');
   quantity.value='';
   quantity.focus();
   return;
  }
  if(view==='restaurant'&&authorizedView('restaurant')){
   if(el.hasAttribute('data-serve')){
    serviceMode=el.dataset.serve==='counter'?'counter':'tables';restaurantSelection='';render();
    root.querySelector('[data-serve][aria-pressed="true"]')?.focus({preventScroll:true});
    if(el.classList.contains('service-new'))root.querySelector('[name=customer_label]')?.focus();
    return;
   }
   if(el.hasAttribute('data-serve-default')&&grant.role==='owner'){
    const branch=branches.find(b=>b.id===branchId);
    if(!branch)return;
    busy=true;
    try{
     const saved=await client.saveRestaurantService(grant.id,branchId,serviceMode);
     if(saved!==serviceMode||signal.aborted||accessBlocked||client.isScreenLocked?.())throw Error('unconfirmed');
     branch.service=saved;render();showMessage('Modo de atendimento guardado para esta filial.');
    }catch{showMessage('Não foi possível guardar a preferência da filial.',true);}
    finally{finishBusy();}
    return;
   }
   if(el.hasAttribute('data-service-method')){
    const form=el.form;
    form.elements.method.value=el.dataset.serviceMethod;
    form.elements.confirmed.checked=false;
    form.elements.method.dispatchEvent(new Event('input',{bubbles:true}));
    form.querySelector('[data-service-feedback]').hidden=true;
    return;
   }
  }
  if(el.hasAttribute('data-restaurant-select')){
   if(view!=='restaurant'||!authorizedView('restaurant')||!restaurant||accessBlocked||client.isScreenLocked?.())return;
   const key=el.dataset.restaurantSelect;
   if(!restaurant.tables.some(t=>'table:'+t.id===key)&&!restaurant.tabs.some(t=>t.state==='open'&&'tab:'+t.id===key))return;
   restaurantSelection=key;render();
   root.querySelector('[data-restaurant-select="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
   if(window.matchMedia('(max-width:900px)').matches)root.querySelector('.restaurant-detail-panel')?.scrollIntoView({block:'start',behavior:'instant'});
   return;
  }
  if(el.hasAttribute('data-restaurant-refresh')){
   if(['restaurant','kitchen','counter'].includes(view))void safeLoad();
   return;
  }
  if(el.hasAttribute('data-shop-pharmacy-refresh')){if(view==='pharmacy')void safeLoad();return;}
  if(el.hasAttribute('data-pharmacy-trace-csv')){
   if(!authorizedView('trace')||!pharmacyTrace)return;
   const csv=pharmacyTraceCSV(pharmacyTrace);
   const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;
   link.download='rastreabilidade-farmacia-'+traceFrom+'-'+traceTo+'.csv';
   document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);return;
  }
  if(el.hasAttribute('data-shop-go-checkout')){root.querySelector('#shop-checkout-panel')?.scrollIntoView({block:'start',behavior:'smooth'});return;}
  if(el.hasAttribute('data-shop-method')){if(lockPending()||![...PAYMENT_METHODS,'mixed'].includes(el.dataset.shopMethod))return;method=el.dataset.shopMethod;updatePanel();return;}
  if(el.hasAttribute('data-shop-check-sale'))return void checkPendingSale();
  if(el.hasAttribute('data-shop-retry'))return void processSale();
  if(el.hasAttribute('data-shop-discard')){
   const request=pending;
   if(request&&await confirmShop('Verificou no histórico e no caixa se esta venda foi ou não concluída? Descartar o pedido pendente não anula uma venda já gravada.')&&pending===request&&!busy){
    pending=null;pendingUncertain=false;showMessage('Pedido pendente descartado. Confira o histórico antes de uma nova venda.');render();
   }
  }
 },{signal});
 // A signed logo can expire while the seller keeps the workspace open.
 root.addEventListener('error',event=>{
  const image=event.target;
  if(image.matches?.('.sale-picture img[data-shop-product-photo]')){
   image.removeAttribute('src');return;
  }
  if(!image.matches?.('[data-shop-appearance-logo]')||image.getAttribute('src')==='/icon.svg')return;
  image.src='/icon.svg';
  const path=branding?.logoPath,businessId=grant.id;
  if(!image.closest('.shop-header')||!path||typeof client.documentLogoUrl!=='function'||Date.now()-lastLogoRetry<30000)return;
  lastLogoRetry=Date.now();
  void client.documentLogoUrl(path).then(url=>{
   if(signal.aborted||accessBlocked||client.isScreenLocked?.()||grant.id!==businessId||branding?.logoPath!==path)return;
   brandLogoUrl=url;
   const current=root.querySelector('.shop-header [data-shop-appearance-logo]');
   if(current)current.src=url;
  }).catch(()=>{});
 },{capture:true,signal});
 root.addEventListener('input',event=>{
  const el=event.target;
  if(el.form?.dataset.shopForm==='restaurant_tab_pay'&&['method','cash_received'].includes(el.name)){
   updateTablePayment(el.form);syncCustomer(el.form);return;
  }
  if(el.form?.id==='shop-receipt-settings-form'&&receiptSettingsOpen()){
   updateReceiptPreview();
   return;
  }
  if(el.form?.id==='shop-document-settings-form'&&
    ['display_name','primary_color','secondary_color','app_branding_enabled'].includes(el.name)){
   updateAppearancePreview(el.form);return;
  }
  if(el.id==='shop-search'){
   query=el.value;
   updateSaleResults();
  }else if(el.id==='shop-catalog-favorite-search'&&catalogSettingsOpen()){
   favoriteSearch=el.value;
   const container=root.querySelector('#shop-catalog-favorite-candidates');
   if(container)container.innerHTML=renderFavoriteCandidates(data.products,catalogDraft||saleCatalogDraft(catalogPreferences,data.products),favoriteSearch);
  }else if(el.id==='shop-inventory-search'){
   inventoryQuery=el.value;inventoryFilters.page=0;updateInventoryResults();
  }else if(el.id==='shop-customer-search'){
   customerQuery=el.value;
   const visible=new Set(searchCustomers(credit?.customers||[],customerQuery).map(c=>c.id));
   root.querySelectorAll('.pronto-credit-customer-list [data-credit-customer]').forEach(btn=>{btn.hidden=!visible.has(btn.dataset.creditCustomer);});
   const empty=root.querySelector('[data-credit-empty]');
   if(empty)empty.hidden=visible.size>0;
  }else if(el.name==='discount'){
   if(pending||grant.role==='cashier')return;
   discount=el.value;
   if(!cashierMode&&view==='sell')updatePanel(true);
   else syncCustomer();
  }else if(el.name==='cash_received'||(el.name==='pay_cash'&&method==='mixed')){
   updateCashChangePreview();
  }
 },{signal});
 root.addEventListener('change',event=>{
   if(event.target?.dataset?.inventoryFilter){
    inventoryFilters[event.target.dataset.inventoryFilter]=event.target.value;
    inventoryFilters.page=0;updateInventoryResults();return;
   }
   if(event.target?.name==='location_type'){
    const control=event.target.form?.querySelector('[data-branch-warehouse]');
    if(control){
     const warehouse=control.querySelector('select');
     warehouse.disabled=control.hidden=event.target.value!=='counter';
    }
    return;
   }
   if(event.target?.name==='staff_branch_id'&&event.target.checked){
    event.target.form.querySelector('[name="branch_scope"][value="selected"]').checked=true;
    return;
   }
   if(['product_photo','product_camera'].includes(event.target?.name)){
    const form=event.target.closest('[data-shop-form="product_create"]');
    if(!form)return;
    const other=form.elements.namedItem(event.target.name==='product_camera'?'product_photo':'product_camera');
    if(other)other.value='';
    const img=form.querySelector('[data-shop-create-photo-preview]');
    const status=form.querySelector('[data-shop-create-photo-status]');
    clearProductPhotoPreview();
    const file=event.target.files?.[0];
    if(img){img.removeAttribute('src');img.hidden=true;}
    if(file){
     if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>3145728){
      if(status)status.textContent='Imagem inválida. Utilize JPEG, PNG ou WebP até 3 MB.';return;
     }
     productPhotoPreviewURL=URL.createObjectURL(file);
     if(img){img.src=productPhotoPreviewURL;img.hidden=false;}
     if(status)status.textContent='Foto seleccionada: '+file.name+'. Pronta para guardar.';
    }else if(status)status.textContent='Seleccione uma fotografia antes de guardar.';
    return;
   }
  const el=event.target;
  if(el.name==='pharmacy_kind'){
   const simple=el.value==='hygiene';
   const fields=el.form.querySelector('.pharmacy-details');
   fields.disabled=fields.hidden=simple;
   el.form.elements.category.value=simple?'Produtos de higiene':'Medicamentos';
   el.form.elements.category.dispatchEvent(new Event('change',{bubbles:true}));
   return;
  }
  if(el.matches?.('[data-pharmacy-choice]')){
   const holder=el.closest('[data-pharmacy-suggested-field]');
   const custom=holder?.querySelector('[data-pharmacy-other]');
   if(custom){
    const useCustom=el.value===PHARMACY_OTHER;
    custom.closest('label').hidden=!useCustom;
    custom.disabled=!useCustom;
    custom.required=useCustom;
    if(useCustom)custom.focus();
   }
   return;
  }
  if(el.name==='document_logo'&&el.form?.id==='shop-document-settings-form'){
   const form=el.form,file=el.files[0];
   const preview=form.querySelector('[data-document-logo-preview]');
   const current=form.querySelector('[data-document-logo-current]');
   const status=form.querySelector('#shop-document-logo-status');
   const report=message=>{el.setCustomValidity(message);status.textContent=message;};
   report('');
   selectedAppearanceLogo.delete(form);
   preview.hidden=true;preview.removeAttribute('src');current.hidden=false;
   updateAppearancePreview(form);
   if(!file)return;
   const issue=documentLogoIssue(file);
   if(issue){report(issue);return;}
   const stillSelected=()=>form.isConnected&&el.files[0]===file;
   const unreadable=()=>{if(stillSelected())report('Não foi possível abrir a imagem. Escolha outro ficheiro.');};
   const reader=new FileReader();
   reader.addEventListener('error',unreadable,{once:true});
   reader.addEventListener('load',()=>{
    if(!stillSelected())return;
    const image=new Image();
    image.src=reader.result;
    void image.decode().then(()=>{
     if(!stillSelected())return;
     selectedAppearanceLogo.set(form,reader.result);
     preview.src=reader.result;preview.hidden=false;current.hidden=true;
     status.textContent='Logótipo seleccionado e pronto para guardar.';
     updateAppearancePreview(form);
    }).catch(unreadable);
   },{once:true});
   reader.readAsDataURL(file);
   return;
  }
  if(el.id==='shop-sale-catalog-filter'&&view==='sell'){
   saleFilter=el.value;updateSaleResults();return;
  }
  if(el.id==='shop-navigation-role'){
   if(!busy&&grant.role==='owner'&&view==='settings'&&settingsSection==='navegacao'&&
     SHOP_NAVIGATION_ROLES.some(([role])=>role===el.value)){
    navigationRole=el.value;render();
    root.querySelector('#shop-navigation-role')?.focus({preventScroll:true});
   }
   return;
  }
  if(el.id==='shop-business-module-preset'){
   const preset=BUSINESS_MODULE_PRESETS.find(option=>option.id===el.value);
   if(preset)el.form.querySelectorAll('input[name="enabled_module"]').forEach(input=>{
    input.checked=preset.modules.includes(input.value);
   });
   return;
  }
  if(el.name==='enabled_module'){
   el.form.querySelector('#shop-business-module-preset').value='';
   return;
  }
  if(el.name==='unit'){
   const box=el.closest('form')?.querySelector('input[name="allow_fractional"]');
   if(box){box.disabled=!allowsFractionalSale({unit:el.value,allowFractional:true});if(box.disabled)box.checked=false;}
   return;
  }
  if(el.id==='shop-business-select'){
   const next=account.grants.find(x=>x.id===el.value);
   if(!next||busy){el.value=grant.id;return;}
   if(pending){el.value=grant.id;return showMessage('Resolva a venda pendente antes de mudar de empresa.',true);}
   resetCustomer();closeScanner?.();lastLogoRetry=0;grant=next;alertDays=readAlertDays();settingsSection='personalizacao';prontoAIHistory=[];prontoAIError='';prontoAIScopeKey='';void safeLoad(true,false,true);return;
  }
  if(el.id==='shop-branch-select'){
   if(busy){el.value=branchId;return;}
   if(pending){el.value=branchId;return showMessage('Resolva a venda pendente antes de mudar de filial.',true);}
   if(!branches.some(b=>b.id===el.value))return;
   resetCustomer();routeHistory.clear();resetCatalogScope();resetBranchNotices();notificationsOpen=false;updateNoticePopover();refreshAlertBadges();closeScanner?.();branchId=el.value;serviceMode=branches.find(b=>b.id===branchId)?.service||'tables';
   review=null;valueModeProducts.clear();resumedHoldId=null;holdIdToSave=null;creditDue='';selectedCustomerId='';guestAdmin?.reset();serviceAdmin?.reset();prontoAIHistory=[];prontoAIError='';prontoAIScopeKey='';resetRestaurantEta();restaurant=null;restaurantSelection='';shiftHandover=null;restock=null;stockUsage=null;stockUsageShift='';cart=[];method='cash';discount='0';query='';report=null;stockConference=null;void safeLoad(false,false,true);return;
  }
  if(el.id==='shop-stock-usage-shift'){stockUsageShift=el.value;render();return;}
  if(el.id==='shop-audit-search'){auditSearch=el.value;render();return;}
  if(el.id==='shop-sale-customer'||el.id==='shop-credit-customer'){if(lockPending())return;selectedCustomerId=el.value;updatePanel();return;}
  if(el.id==='shop-credit-due'){creditDue=el.value;return;}
  if(el.id==='shop-debt-filter'){debtFilter=el.value;render();return;}
  if(el.id==='shop-return-sale'){selectedReturnSaleId=el.value;render();return;}
  if(el.id==='shop-stock-conference-period'){
   stockConferencePeriod=['1','3','6','custom'].includes(el.value)?el.value:'1';
   stockConference=null;render();return;
  }
  if(el.id==='shop-alert-days'){alertDays=[7,15,30,60,90,180,365].includes(Number(el.value))?Number(el.value):30;try{localStorage.setItem(alertDaysKey(),String(alertDays));}catch{/* The current session still uses the selected threshold. */}render();return;}
  if(el.name==='discount'){if(!lockPending()&&cashierMode)updatePanel();return;}
  if(el.hasAttribute('data-cart-qty')){
   if(lockPending())return;
   const p=data.products.find(x=>x.id===el.dataset.cartQty),line=cart.find(x=>x.productId===el.dataset.cartQty);
   if(!p||!line)return;
   try{
    const next=toQuantity(el.value,p.unit);
    validateSaleQuantity(p,next);
    if(next>p.availableStock)throw Error('lot_unavailable');
    line.quantity=next;render();
   }catch{showMessage('Quantidade inválida ou superior ao stock.',true);el.value=String(line.quantity);}
  }
  if(el.hasAttribute('data-shop-cart-value')){
   if(lockPending())return;
   const p=data.products.find(x=>x.id===el.dataset.shopCartValue),line=cart.find(x=>x.productId===el.dataset.shopCartValue);
   if(!p||!line)return;
   try{
    line.quantity=quantityFromValueCents({priceCents:p.priceCents,amountCents:toCents(el.value),product:p});
    render();
   }catch(error){showMessage(error.message==='amount_unrepresentable'? 'Este valor não corresponde a uma quantidade exacta permitida. Escolha outro montante ou venda por quantidade.':'Valor inválido ou stock insuficiente.',true);el.value=(Math.round(p.priceCents*line.quantity)/100).toFixed(2);}
  }
 },{signal});
 root.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target.id==='shop-catalog-favorite-search'){event.preventDefault();return;}
  if(event.key!=='Enter'||event.target.id!=='shop-search')return;
  event.preventDefault();
  if(lockPending())return;
  const exact=data.products.find(p=>p.code.toLocaleLowerCase()===event.target.value.trim().toLocaleLowerCase());
  if(exact){
   query='';add(exact.id);
   if(!cashierMode&&!window.prontoWindowsPrint&&!window.prontoCustomerDisplay)root.querySelector('#shop-search')?.focus({preventScroll:true});
  }
  else showMessage('Código não encontrado.',true);
 },{signal});
 root.addEventListener('submit',async event=>{
  const form=event.target;
  if(!(form instanceof HTMLFormElement))return;
  // Prevent browser navigation on every submit, including duplicate taps during an async save.
  event.preventDefault();
  if(busy)return;
  if(form.hasAttribute('data-sale-opening')){
   const dialog=form.closest('dialog[open]');
   if(!dialog||!['sell','restaurant'].includes(view)||!authorizedView('cash')||accessBlocked||client.isScreenLocked?.()||pending||session())return;
   if(disconnected())return showMessage('Ligue-se à Internet para abrir o caixa.',true);
   const goPay=dialog.dataset.continueSale==='true';
   const fields=new FormData(form),terminal=String(fields.get('device_id')||'').trim();
   if(terminal.length<2)return showMessage('Indique o terminal físico.',true);
   let amount;
   try{amount=toCents(fields.get('opening_cash'));}catch{return showMessage('Verifique o fundo inicial.',true);}
   const scopeId=branchId,business=grant.id;
   let cancelled=false;
   const cancel=()=>{cancelled=true;};
   dialog.addEventListener('cancel',cancel);
   busy=true;form.querySelector('[type=submit]').disabled=true;
   try{
    const payload=cashData({device_id:terminal,opening_cash_cents:amount});
    if(typeof client.cashControl==='function')await client.cashControl('open',payload);
    else await client.merchantAction('cash_open',payload);
    if(signal.aborted||client.isScreenLocked?.()||accessBlocked||scopeId!==branchId||business!==grant.id)return;
    await refresh();
    if(!session())return showMessage('A abertura ainda não foi confirmada. Actualize o caixa antes de voltar a tentar.',true);
    showMessage('Caixa aberto. A venda foi mantida.');
   }catch(error){
    if(!signal.aborted&&!accessBlocked)showMessage(terminalMessage(error)||'Abertura não confirmada. Verifique a ligação e se o terminal está disponível. O carrinho foi mantido.',true);
    return;
   }finally{dialog.removeEventListener('cancel',cancel);finishBusy();form.querySelector('[type=submit]').disabled=false;}
   if(goPay&&!cancelled&&view==='sell'&&cart.length)await beginPayment();
   return;
  }
  if(form.dataset.shopForm==='restaurant_loyalty'){
   if(view!=='restaurant'||grant.businessType!=='restaurant'||!['owner','manager','cashier'].includes(grant.role)||
    !loyaltyScope||loyaltyScope.business!==grant.id||loyaltyScope.branch!==branchId||
    disconnected()||accessBlocked||client.isScreenLocked?.())return showMessage('Actualize a fidelização antes de continuar.',true);
   const action=form.dataset.loyaltyAction,business=grant.id,branch=branchId;
   let payload;try{payload=loyaltyFormData(form,action);}catch(e){return showMessage(e.message,true);}
   const campaignCommand=action==='campaign_create'?'create':action==='campaign_toggle'?'toggle':null;
   const reviewCommand=action==='review_accept'?'accept_exception':action==='review_refresh'?'queue':null;
   if((campaignCommand||reviewCommand)&&!['owner','manager'].includes(grant.role))return showMessage('Apenas proprietário ou gerente.',true);
   if(action==='review_accept'&&!await confirmShop('Aceitar esta excepção sem débito retroactivo de pontos? A decisão será auditada.'))return;
   if(action==='campaign_toggle'&&!await confirmShop('Confirmar activação ou desactivação desta campanha personalizada?'))return;
   if(action==='configure'&&!await confirmShop('Confirmar alteração do programa de pontos da empresa?'))return;
   if(action==='verify'&&!await confirmShop('Confirmou presencialmente a referência e o contacto deste cliente?'))return;
   if(action==='pause'&&!await confirmShop('Suspender esta campanha a partir de agora? Os pontos já atribuídos serão preservados.'))return;
   if(action==='reward_toggle'&&!await confirmShop('Confirmar a alteração da disponibilidade deste benefício não monetário?'))return;
   if(action==='reward_approve'&&!await confirmShop('Confirma presencialmente este pedido de benefício? Os pontos serão reservados até à cobrança.'))return;
   if(action==='reward_reject'&&!await confirmShop('Recusar o pedido de benefício do cliente?'))return;
   if(action==='reward_fulfill'&&!await confirmShop('Já entregou efectivamente este benefício ao cliente? Esta confirmação será auditada.'))return;
   const same=()=>!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.()&&grant.id===business&&branchId===branch&&view==='restaurant';
   if(!same()||busy)return;
   busy=true;
   try{
    if(['reward_approve','reward_reject','reward_fulfill'].includes(action))
     await client.restaurantLoyaltyDecision(business,branch,action==='reward_approve'?'approve':action==='reward_fulfill'?'fulfill':'reject',payload);
    else if(reviewCommand){if(reviewCommand==='accept_exception')await client.restaurantLoyaltyReview(business,branch,reviewCommand,payload);}
    else if(campaignCommand)await client.restaurantLoyaltyCampaigns(business,branch,campaignCommand,payload);
    else if(action!=='reward_refresh')await client.restaurantLoyalty(business,branch,action,payload);
    if(!same())return;
    const [snapshot,decisions,campaigns,reviewQueue]=await Promise.all([
     client.restaurantLoyalty(business,branch,'snapshot'),
     client.restaurantLoyaltyDecision(business,branch,'queue'),
     client.restaurantLoyaltyCampaigns(business,branch,'list'),readLoyaltyReview(business,branch)]);
    if(!same())return;
    loyaltyScope={business,branch,snapshot:{...snapshot,pendingRewards:decisions.pending,awaitingDelivery:decisions.to_fulfill,campaigns:campaigns.campaigns,reviewQueue}};render();showMessage(action==='review_accept'?'Excepção aceite e registada na auditoria.':action==='review_refresh'?(reviewQueue===null?'Consulta de incidentes indisponível.':'Incidentes actualizados.'):action==='verify'?'Cliente verificado. Os pontos contam apenas após pagamento elegível.':action==='pause'?'Campanha suspensa. Pontos anteriores preservados.':'Fidelização actualizada.');
   }catch{
    if(!same())return;
    try{const snapshot=await client.restaurantLoyalty(business,branch,'snapshot');
     const decisions=await client.restaurantLoyaltyDecision(business,branch,'queue');
     const campaigns=await client.restaurantLoyaltyCampaigns(business,branch,'list');
     const reviewQueue=await readLoyaltyReview(business,branch);
     if(same())loyaltyScope={business,branch,snapshot:{...snapshot,pendingRewards:decisions.pending,awaitingDelivery:decisions.to_fulfill,campaigns:campaigns.campaigns,reviewQueue}};}catch{loyaltyScope=null;}
    if(same()){render();showMessage('Não foi possível confirmar a alteração. Consulte o estado antes de repetir.',true);}
   }finally{finishBusy();}
   return;
  }
  if(['restaurant_eta_configure','restaurant_eta_priority'].includes(form.dataset.shopForm)){
   if(!['owner','manager'].includes(grant.role)||grant.businessType!=='restaurant'||accessBlocked||disconnected()||
    client.isScreenLocked?.()||!['restaurant','kitchen','counter'].includes(view)||!etaContext())
    return showMessage('Ligue-se à internet e actualize os dados antes de alterar a previsão.',true);
   const command=form.dataset.shopForm,business=grant.id,branch=branchId;
   let input;
   try{input=command==='restaurant_eta_configure'?etaSettingsInput(form,etaContext()):etaPriorityInput(form,etaContext());}
   catch(error){return showMessage(error.message,true);}
   const epoch=++etaSequence;
   const current=()=>epoch===etaSequence&&grant.id===business&&branchId===branch&&!signal.aborted&&!accessBlocked&&!client.isScreenLocked?.();
   busy=true;
   const submit=event.submitter;if(submit)submit.disabled=true;
   try{
    const next=await (command==='restaurant_eta_configure'?client.configureRestaurantEta(business,branch,input):client.prioritizeRestaurantEta(business,branch,input));
    if(!current())return;
    etaScope={business,branch,snapshot:next};restaurant=mergeRestaurantEtaSnapshot(restaurant,next);
    render();showMessage(command==='restaurant_eta_configure'?'Capacidade guardada e previsões recalculadas.':'Prioridade guardada e fila recalculada.');
   }catch(error){
    if(!current())return;
    // Configuration and priority use expected revisions. After a lost response,
    // read back before another save; never repeat a mutation automatically.
    const next=await readRestaurantEta(business,branch);
    if(!current())return;
    etaScope={business,branch,snapshot:next};restaurant=mergeRestaurantEtaSnapshot(restaurant,next);render();
    const conflict=/revision|conflict/.test(error?.detail||error?.message||'');
    showMessage(conflict?'A configuração ou prioridade mudou. Confira os valores actualizados antes de guardar.':
     'Não foi possível confirmar a alteração. Confira os valores apresentados antes de tentar novamente.',true);
   }finally{
    finishBusy();
    if(submit?.isConnected)submit.disabled=false;
   }
   return;
  }
  if(form.id==='restaurant-menu-form'){
   if(disconnected()||client.isScreenLocked?.()||view!=='restaurant'||menuScope?.business!==grant.id||menuScope?.branch!==branchId)return showMessage('Ementa indisponível. Actualize os dados.',true);
   const action=event.submitter?.value||'save',current=menuScope,business=grant.id,branch=branchId;
   if(!['save','publish','unpublish'].includes(action))return;
   let content;try{content=menuInput(form,action,current.snapshot.content);}catch{return showMessage('Verifique os links YouTube e os preços dos extras.',true);}
   busy=true;
   try{
    if(action!=='save'&&!await confirmShop(action==='publish'?'Publicar esta versão da ementa?':'Retirar a ementa publicada?'))return;
    const snapshot=await client.saveRestaurantMenu(business,branch,current.snapshot.revision,action,content);
    if(grant.id===business&&branchId===branch){menuScope={...current,snapshot};render();showMessage('Ementa actualizada.');}
   }catch{showMessage('Não foi possível guardar. Verifique a licença, os produtos e actualize os dados.',true);}
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-receipt-settings-form'){
   if(!receiptSettingsOpen())return;
   if(disconnected())return showMessage('Ligue-se à internet para guardar as preferências de impressão.',true);
   busy=true;showMessage('A guardar os talões...');
   try{
    receiptPreferences=await client.saveSaleReceiptPreferences(grant.id,receiptSettingsFromForm(form));
    render();showMessage('Preferências de impressão guardadas para o negócio.');
   }catch{showMessage('Não foi possível guardar os talões. Tente novamente.',true);}
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-catalog-settings-form'){
   if(!catalogSettingsOpen())return;
   if(disconnected())return showMessage('Ligue-se à internet para guardar o catálogo.',true);
   const settings=saleCatalogDraft(catalogDraft||catalogPreferences,data.products);
   busy=true;showMessage('A guardar o catálogo de venda...');
   try{
    catalogPreferences=await client.saveSaleCatalogPreferences(grant.id,branchId,settings);
    catalogDraft=undefined;favoriteSearch='';saleFilter='';
    render();showMessage('Catálogo guardado para esta filial.');
   }catch{showMessage('Não foi possível guardar o catálogo. Sincronize os dados e tente novamente.',true);}
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-navigation-form'){
   if(grant.role!=='owner'||view!=='settings'||settingsSection!=='navegacao'||!navigationPreferences)return;
   if(disconnected())return showMessage('Ligue-se à internet para guardar as preferências.',true);
   const fields=new FormData(form);
   const start=fields.get('start_view')||null;
   const shortcuts=fields.getAll('shortcut_view').filter(Boolean);
   const startChoices=shopNavigationChoices(navigationRole,grant.businessType);
   const shortcutChoices=shopNavigationChoices(navigationRole,grant.businessType,{shortcuts:true});
   if((start&&!startChoices.some(([key])=>key===start))||
     shortcuts.some(shortcut=>!shortcutChoices.some(([key])=>key===shortcut))){
    return showMessage('Escolha opções disponíveis para este perfil.',true);
   }
   if(new Set(shortcuts).size!==shortcuts.length)return showMessage('Escolha atalhos diferentes.',true);
   busy=true;showMessage('A guardar preferências de navegação...');
   try{
    const saved=await client.saveShopNavigation(grant.id,navigationRole,start,shortcuts);
    navigationPreferences=[...navigationPreferences.filter(row=>row.role!==saved.role),saved];
    render();showMessage('Preferências guardadas. O ecrã inicial aplica-se na próxima entrada no negócio.');
   }catch{showMessage('Não foi possível guardar as preferências. Tente novamente.',true);}
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-business-modules-form'){
   if(grant.role!=='owner'||view!=='settings'||settingsSection!=='modulos'||enabledModules===undefined)return;
   if(disconnected())return showMessage('Ligue-se à internet para guardar os módulos.',true);
   busy=true;showMessage('A guardar os módulos do negócio...');
   try{
    enabledModules=await client.saveBusinessModules(grant.id,new FormData(form).getAll('enabled_module'));
    render();showMessage('Módulos guardados para todas as filiais.');
   }catch(error){
    showMessage(error.detail==='restaurant_open_tabs'?
     'Feche as comandas em curso antes de desactivar a restauração. Os módulos foram mantidos.':
     'Não foi possível guardar os módulos. Tente novamente.',true);
   }
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-document-settings-form'){
   if(grant.role!=='owner'||disconnected())return showMessage('Apenas o proprietário online pode guardar a personalização.',true);
   const raw=readBrandingForm(form);
   try{serializeDocumentBranding(raw);}
   catch(error){return showMessage(error.message==='document_nuit_invalid'
    ?'Introduza os 9 dígitos do NUIT da empresa.':'Confirme o nome comercial e o e-mail.',true);}
   const file=form.elements.namedItem('document_logo').files[0];
   if(file){
    const issue=documentLogoIssue(file);
    if(issue)return showMessage(issue,true);
    if(!selectedAppearanceLogo.has(form))return showMessage('Aguarde pela pré-visualização do logótipo antes de guardar.',true);
   }
   busy=true;showMessage('A guardar personalização na nuvem...');
   try{
    if(file&&file.size>0)raw.logoPath=await client.uploadDocumentLogo(grant.id,file);
    branding=await client.saveDocumentSettings(grant.id,raw);
    brandLogoUrl='';
    if(branding.logoPath){
     try{brandLogoUrl=await client.documentLogoUrl(branding.logoPath);}
     catch{/* The saved settings can be shown with the default logo. */}
    }
    render();showMessage('Personalização guardada.');
   }catch(error){
    const message={
     document_logo_access_denied:'O envio do logótipo foi recusado. Actualize a página e confirme que entrou como proprietário.',
     document_logo_upload_failed:'Não foi possível enviar o logótipo. Verifique a ligação e tente novamente.'
    }[error.message];
    showMessage(message||'Não foi possível guardar a personalização. Actualize a página e tente novamente.',true);
   }
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-stock-conference-form'){
    if(!authorizedView('stock_check')||view!=='stock_check')return;
    const f=new FormData(form);
    try{
     stockConferencePeriod=String(f.get('period')||'1');
     if(stockConferencePeriod==='custom'){
      stockConferenceFrom=String(f.get('from')||'');
      stockConferenceTo=String(f.get('to')||'');
     }
     stockConferenceRange(maputoDate(),stockConferencePeriod,stockConferenceFrom,stockConferenceTo);
     stockConference=null;void loadStockConference();
    }catch{showMessage('Indique um período válido até à data de hoje.',true);}
    return;
   }
   if(form.id==='shop-operations-form'){
    if(view!=='operations'||!authorizedView('operations'))return;
    const fields=new FormData(form);
    const from=String(fields.get('from')||''),to=String(fields.get('to')||'');
    const days=(Date.parse(to)-Date.parse(from))/86400000;
    if(!Number.isInteger(days)||days<0||days>30||to>maputoDate()){
     operations.error='Escolha um período de até 31 dias, com datas até hoje.';
     updateOperationsResults();return;
    }
    operations.filters={from,to,branchId:String(fields.get('branch_id')||'')||null,
     category:String(fields.get('category')||'all')};
    operations.snapshot=null;operations.page=0;operations.cursors=[null];operations.financialReport=null;operations.financialError='';
    operations.trend=[];operations.trendError='';operations.trendFetchedAt=null;
    root.querySelectorAll('[data-operations-period]').forEach(button=>{
     const range=operationsPeriod(button.dataset.operationsPeriod,maputoDate());
     button.setAttribute('aria-pressed',String(Boolean(range&&range.from===from&&range.to===to)));
    });
    void loadOperations();return;
   }
   if(form.id==='shop-counter-summary-form'){
    if(view!=='counter_summary'||grant.role!=='owner')return;
    const filters=new FormData(form);
    counterSummaryFilters={from:String(filters.get('from')||''),to:String(filters.get('to')||''),
     branchId:String(filters.get('branch_id')||'')||null};
    void loadCounterSummary();
    return;
   }
   if(form.id==='shop-fiscal-export-history'||form.id.startsWith('shop-fiscal-export-history-page-')||form.id.startsWith('shop-fiscal-export-proof-')){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id;
    if(form.id.startsWith('shop-fiscal-export-proof-')){
     const row=fiscal?.exportHistory?.rows?.find(x=>x.id===form.dataset.exportId&&x.business_id===b&&x.hash_scope==='file_bytes');
     if(!row)return;
     const m={format:'pronto-fiscal-integrity',version:1,algorithm:'SHA-256',business_id:b,kind:row.report_kind,from:row.period_from,to:row.period_to,filename:row.filename,byte_length:Number(row.byte_length),sha256:row.sha256,created_at:row.recorded_at,official_signature:false,export_id:row.id,recorded_at:row.recorded_at};
     const url=URL.createObjectURL(new Blob([JSON.stringify(m,null,2)],{type:'application/json;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=row.filename+'.integridade.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para consultar o histórico.',true);
    busy=true;showMessage('A consultar exportações fiscais…');
    try{const h=await client.fiscalExportHistory(b,Number(new FormData(form).get('page')||0));if(grant.id!==b||signal.aborted||accessBlocked||client.isScreenLocked?.())return;fiscal={...fiscal,exportHistory:h};render();showMessage('Histórico actualizado.');}
    catch(e){showMessage(String(e.message||e),true);}finally{finishBusy();}return;
   }
   if(['shop-fiscal-integrity-manifest','shop-fiscal-integrity-verify'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id;
    if(form.id==='shop-fiscal-integrity-manifest'){
     const m=fiscal?.integrityManifest;if(m?.business_id!==b)return;
     const url=URL.createObjectURL(new Blob([JSON.stringify(m,null,2)],{type:'application/json;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=m.filename+'.integridade.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);return;
    }
    const f=new FormData(form),file=f.get('file'),proof=f.get('manifest');
    if(!file?.size||!proof?.size||proof.size>65536||file.size>100*1024*1024)return showMessage('Seleccione um ficheiro até 100 MB e o comprovativo original.',true);
    busy=true;
    try{const m=JSON.parse(await proof.text());if(m.business_id!==b)throw Error('Comprovativo de outra empresa.');
     const v=await verifyFiscalFile(file,m);if(grant.id!==b||signal.aborted||accessBlocked||client.isScreenLocked?.())return;
     fiscal={...fiscal,integrityResult:v.matches?'Integridade confirmada: ficheiro idêntico ao comprovativo fornecido.':'Divergência: ficheiro alterado, danificado ou comprovativo incorrecto.'};render();showMessage(fiscal.integrityResult,!v.matches);
    }catch(e){if(grant.id===b){fiscal={...fiscal,integrityResult:''};render();}showMessage(String(e.message||e),true);}
    finally{finishBusy();}return;
   }
   if(['shop-fiscal-interchange','shop-fiscal-interchange-download','shop-fiscal-interchange-xml'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id;
    if(form.id==='shop-fiscal-interchange-xml'){
     const source=fiscal?.interchangeSource;
     if(source?.business_id!==b)return;
     if(disconnected())return showMessage('Ligue-se à Internet para gerar o XML.',true);
     busy=true;showMessage('A gerar e validar XML de referência…');
     try{
      const r=await client.fiscalReferenceXML(b,source.from);
      if(grant.id!==b)return;
      if(r.to!==source.to||/<!DOCTYPE|<!ENTITY/i.test(r.xml_text))throw Error('fiscal_xml_invalid');
      const parsed=new DOMParser().parseFromString(r.xml_text,'application/xml'),rootNode=parsed.documentElement;
      const field=k=>rootNode.getElementsByTagNameNS(r.namespace,k)[0]?.textContent;
      if(parsed.getElementsByTagName('parsererror').length||rootNode.localName!=='AuditFile'||rootNode.namespaceURI!==r.namespace||rootNode.getAttribute('experimental')!=='true'||rootNode.getAttribute('submissionAllowed')!=='false'||field('InternalCompanyID')!==b||field('StartDate')!==r.from||field('EndDate')!==r.to)throw Error('fiscal_xml_invalid');
      await fiscalDownloadBlob(new Blob([r.xml_text],{type:'application/xml;charset=utf-8'}),'pronto-saft-referencia-pt-mz-'+r.from.slice(0,7)+'.xml',r);
      showMessage('XML de referência preparado para conferência interna.');
     }catch(e){showMessage('Não foi possível gerar XML: '+String(e.message||e),true);}
     finally{finishBusy();}return;
    }
    if(form.id==='shop-fiscal-interchange-download'){
     const r=fiscal?.interchangeSource;if(r?.business_id!==b)return;
     try{const raw=validateFiscalInterchangeSource(r);await fiscalDownloadBlob(new Blob([raw],{type:'application/json;charset=utf-8'}),'pronto-dados-internos-nao-saft-'+r.from.slice(0,7)+'.json',r);}catch(e){showMessage(String(e.message||e),true);}return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para preparar a extracção.',true);
    const month=String(new FormData(form).get('month')||'');
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return showMessage('Seleccione um mês válido.',true);
    busy=true;showMessage('A preparar dados de origem…');
    try{const r=await client.fiscalInterchangeSource(b,month+'-01');validateFiscalInterchangeSource(r);if(grant.id!==b)return;fiscal={...fiscal,interchangeSource:r};render();showMessage('Dados internos preparados. Não são SAF-T oficial.');}
    catch(e){if(grant.id===b){fiscal={...fiscal,interchangeSource:null};render();}showMessage(String(e.message||e),true);}
    finally{finishBusy();}return;
   }
   if(['shop-fiscal-maps','shop-fiscal-maps-pdf','shop-fiscal-maps-xlsx','shop-fiscal-maps-csv'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id,r=fiscal?.monthlyMaps;
    if(form.id==='shop-fiscal-maps-pdf'){
     if(r?.business_id!==b)return;
     const win=window.open('','_blank');if(!win)return showMessage('Autorize a janela de impressão.',true);
     try{await printFiscalReport(win,r,b);}catch(e){win.close();showMessage(String(e.message||e),true);}return;
    }
    if(form.id==='shop-fiscal-maps-csv'){
     if(r?.business_id!==b)return;
     try{const index=Number(new FormData(form).get('section'));await fiscalDownloadBlob(new Blob([monthlyFiscalMapCSV(r,index)],{type:'text/csv;charset=utf-8'}),'pronto-mapa-'+r.from.slice(0,7)+'-'+index+'.csv',r);}catch(e){showMessage(String(e.message||e),true);}return;
    }
    if(form.id==='shop-fiscal-maps-xlsx'){
     if(r?.business_id!==b)return;
     busy=true;try{await downloadBrandedExcel({...monthlyFiscalMapData(r),fiscalSource:r,filename:'pronto-mapas-'+r.from.slice(0,7)+'.xlsx'});showMessage('Excel preparado.');}catch(e){showMessage(String(e.message||e),true);}finally{finishBusy();}return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para gerar os mapas.',true);
    const month=String(new FormData(form).get('month')||'');
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return showMessage('Seleccione um mês válido.',true);
    busy=true;showMessage('A gerar mapas fiscais…');
    try{const result=await client.fiscalMonthlyMaps(b,month+'-01');if(grant.id!==b)return;fiscal={...fiscal,monthlyMaps:result};render();showMessage('Mapas consultados.');}
    catch(e){if(grant.id===b){fiscal={...fiscal,monthlyMaps:null};render();}showMessage(String(e.message||e),true);}
    finally{finishBusy();}return;
   }
   if(['shop-invoice-options','shop-invoice-register','shop-invoice-page','shop-invoice-pdf','shop-invoice-xlsx','shop-invoice-csv'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id,r=fiscal?.invoiceRegister;
    if(form.id==='shop-invoice-page'){
     if(r?.business_id!==b)return;
     fiscal={...fiscal,invoicePage:Math.max(0,Math.floor(Number(new FormData(form).get('page'))||1)-1)};render();return;
    }
    if(form.id==='shop-invoice-pdf'){
     if(r?.business_id!==b)return;
     const win=window.open('','_blank');if(!win)return showMessage('Autorize a janela de impressão.',true);
     try{await printFiscalReport(win,r,b);}catch(e){win.close();showMessage(String(e.message||e),true);}return;
    }
    if(form.id==='shop-invoice-csv'){
     if(r?.business_id!==b)return;
     try{await fiscalDownloadBlob(new Blob([invoiceRegisterCSV(r)],{type:'text/csv;charset=utf-8'}),'pronto-'+(r.kind==='correction_register'?'notas-recibos':'facturas')+'-'+r.from+'-'+r.to+'.csv',r);}
     catch(e){showMessage(String(e.message||e),true);}return;
    }
    if(form.id==='shop-invoice-xlsx'){
     if(r?.business_id!==b)return;
     busy=true;showMessage('A preparar Excel de facturas…');
     try{await downloadBrandedExcel({...invoiceRegisterDocumentData(r),fiscalSource:r,filename:'pronto-'+(r.kind==='correction_register'?'notas-recibos':'facturas')+'-'+r.from+'-'+r.to+'.xlsx'});showMessage('Excel preparado.');}
     catch(e){showMessage(String(e.message||e),true);}finally{finishBusy();}return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para consultar as facturas.',true);
    busy=true;showMessage('A consultar registo fiscal…');
    try{
     const filter=form.id==='shop-invoice-register'?parseInvoiceRegister(new FormData(form).entries()):null;
     const [branches,series,result]=await Promise.all([client.merchantBranches(b),client.fiscalSeriesSnapshot(b),filter?client.fiscalInvoiceRegister(b,filter):Promise.resolve(null)]);
     if(grant.id!==b)return;
     fiscal={...fiscal,invoiceOptions:{branches,series},...(filter?{invoiceRegister:result,invoiceFilter:filter,invoicePage:0}:{})};render();showMessage('Registo fiscal actualizado.');
    }catch(e){if(grant.id===b&&form.id==='shop-invoice-register'){fiscal={...fiscal,invoiceRegister:null};render();}showMessage(String(e.message||e),true);}
    finally{finishBusy();}return;
   }
   if(['shop-vat-assessment','shop-vat-pdf','shop-vat-xlsx','shop-vat-close'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id;
    if(form.id==='shop-vat-pdf'){
     const r=fiscal?.vatAssessment;
     if(r?.business_id!==b)return showMessage('Calcule primeiro o IVA.',true);
     const win=window.open('','_blank');
     if(!win)return showMessage('Autorize a janela de impressão.',true);
     try{await printFiscalReport(win,r,b);}
     catch(e){win.close();showMessage(String(e.message||e),true);}
     return;
    }
    if(form.id==='shop-vat-xlsx'){
     const r=fiscal?.vatAssessment;
     if(r?.business_id!==b)return showMessage('Calcule primeiro o IVA.',true);
     busy=true;showMessage('A preparar Excel do IVA…');
     try{await downloadBrandedExcel({...vatDocumentData(r),fiscalSource:r,filename:'pronto-iva-'+r.from.slice(0,7)+'.xlsx'});showMessage('Excel preparado.');}
     catch(e){showMessage(String(e.message||e),true);}
     finally{finishBusy();}
     return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para calcular o IVA.',true);
    if(form.id==='shop-vat-close'){
     const r=fiscal?.vatAssessment,f=new FormData(form);
     if(r?.business_id!==b||r.adjustment_preview||f.get('confirm_close')!=='on')return showMessage('Confirme o apuramento e a revisão documental.',true);
     if(!await confirmFiscal(form,'Encerrar este mês e bloquear novos lançamentos retroactivos?'))return;
     busy=true;showMessage('A encerrar período contabilístico…');
     try{await client.closeVATPeriod(b,r.from,String(f.get('prior_reference')||'').trim());const periods=await client.vatPeriods(b);if(grant.id!==b)return;fiscal={...fiscal,vatPeriods:periods};render();showMessage('Período encerrado.');}
     catch(e){showMessage('Encerramento não efectuado: '+String(e.message||e),true);}
     finally{finishBusy();}
     return;
    }
    busy=true;showMessage('A calcular IVA…');
    try{
     const filter=parseVATAssessment(new FormData(form).entries());
     const [result,periods]=await Promise.all([client.vatAssessment(b,filter),client.vatPeriods(b)]);
     vatDocumentData(result);
     if(grant.id!==b)return;
     fiscal={...fiscal,vatAssessment:result,vatFilter:filter,vatPeriods:periods};render();showMessage('Apuramento preliminar actualizado.');
    }catch(e){if(grant.id===b){fiscal={...fiscal,vatAssessment:null};render();}showMessage('Não foi possível apurar o IVA: '+String(e.message||e),true);}
    finally{finishBusy();}
    return;
   }
   if(['shop-gl-report','shop-gl-report-page','shop-gl-report-pdf','shop-gl-report-xlsx'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id,f=new FormData(form);
    if(form.id==='shop-gl-report-page'){
     if(fiscal?.glReport?.business_id!==b)return;
     fiscal={...fiscal,glReportPage:Math.max(0,Math.floor(Number(f.get('page'))||1)-1)};render();return;
    }
    if(form.id==='shop-gl-report-pdf'){
     const r=fiscal?.glReport;
     if(r?.business_id!==b||r.complete!==true)return showMessage('Gere um relatório completo primeiro.',true);
     const win=window.open('','_blank');
     if(!win)return showMessage('Autorize a janela de impressão.',true);
     try{await printFiscalReport(win,r,b);}
     catch(error){win.close();showMessage(String(error.message||error),true);}
     return;
    }
    if(form.id==='shop-gl-report-xlsx'){
     const r=fiscal?.glReport;
     if(r?.business_id!==b||r.complete!==true)return showMessage('Gere um relatório completo primeiro.',true);
     busy=true;showMessage('A preparar Excel contabilístico…');
     try{await downloadBrandedExcel({...glReportDocumentData(r),fiscalSource:r,filename:'pronto-'+r.kind+'-'+r.from+'-'+r.to+'.xlsx'});showMessage('Excel contabilístico preparado.');}
     catch(error){showMessage(String(error.message||error),true);}
     finally{finishBusy();}
     return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para gerar o relatório.',true);
    busy=true;showMessage('A gerar relatório contabilístico…');
    try{
     const filter=parseGLReport(f.entries());
     const result=await client.glReport(b,filter);
     if(grant.id!==b)return;
     fiscal={...fiscal,glReport:result,glReportFilter:filter,glReportPage:0};render();showMessage('Relatório contabilístico actualizado.');
    }catch(error){if(grant.id===b){fiscal={...fiscal,glReport:null};render();}showMessage('Não foi possível gerar o relatório: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(['shop-gl-refresh','shop-gl-config','shop-gl-post'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    if(disconnected())return showMessage('Ligue-se à Internet para gerir a contabilidade.',true);
    const b=grant.id,f=new FormData(form);
    busy=true;showMessage('A consultar contabilidade…');
    try{
     if(form.id==='shop-gl-config'){
      if(fiscal?.pgc?.businessId!==b||!fiscal.pgc.plan)throw Error('Inicialize o PGC primeiro.');
      const config=parseGLConfig(f.entries());
      if(config.enabled&&!await confirmFiscal(form,'Activar o motor contabilístico desta empresa? Confirme a classificação com o contabilista.',{alreadyBusy:true}))return;
      await client.saveGLConfig(b,config);
     }else if(form.id==='shop-gl-post'){
      if(fiscal?.gl?.businessId!==b||!fiscal.gl.config?.enabled||f.get('confirmed')!=='on')throw Error('Confirme o documento e a configuração.');
      const raw=String(f.get('cost')||''),kind=String(f.get('kind')||'');
      let cost=null;
      if(raw){if(!/^\d{1,10}(\.\d{1,2})?$/.test(raw))throw Error('Custo inválido.');const [w,d='']=raw.split('.');cost=Number(w)*100+Number(d.padEnd(2,'0'));}
      await client.postGLSource(b,kind,String(f.get('source')||'').trim(),String(f.get('account')||''),cost,String(f.get('evidence')||'').trim());
     }
     const [pgc,gl,reportBranches]=await Promise.all([client.pgcSnapshot(b),client.glSnapshot(b),client.merchantBranches(b)]);gl.branches=reportBranches;
     if(grant.id!==b)return;
     fiscal={...fiscal,pgc,gl,glReport:null,glReportFilter:null,glReportPage:0,vatAssessment:null,vatFilter:null};render();showMessage('Contabilidade actualizada.');
    }catch(error){showMessage('Operação contabilística não concluída: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(['shop-pgc-refresh','shop-pgc-init','shop-pgc-subaccount','shop-pgc-filter','shop-pgc-page'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    const b=grant.id,f=new FormData(form);
    if(form.id==='shop-pgc-filter'||form.id==='shop-pgc-page'){
     if(fiscal?.pgc?.businessId!==b)return;
     const previous=fiscal.pgcFilter||{};
     const next=form.id==='shop-pgc-filter'?{query:String(f.get('query')||'').slice(0,100),accountClass:String(f.get('account_class')||'all'),page:0}:{...previous,page:Math.max(0,Math.floor(Number(f.get('page'))||1)-1)};
     fiscal={...fiscal,pgcFilter:next};render();return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para gerir o plano de contas.',true);
    busy=true;showMessage('A consultar plano contabilístico…');
    try{
     if(form.id==='shop-pgc-init'){
      if(fiscal?.pgc?.businessId!==b||f.get('confirmed')!=='on'||f.get('regime')!=='PGC-PE')throw Error('Confirme o regime contabilístico.');
      await client.initializePGC(b,'PGC-PE');
     }
     if(form.id==='shop-pgc-subaccount'){
      if(fiscal?.pgc?.businessId!==b||!fiscal.pgc.plan)throw Error('Carregue o plano primeiro.');
      await client.addPGCSubaccount(b,String(f.get('parent')||''),String(f.get('name')||'').trim());
     }
     const pgc=await client.pgcSnapshot(b);
     if(grant.id!==b)return;
     fiscal={...fiscal,pgc,pgcFilter:{query:'',accountClass:'all',page:0}};render();showMessage('Plano contabilístico actualizado.');
    }catch(error){showMessage('Não foi possível concluir a operação: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(form.classList.contains('shop-fiscal-identity-open')||form.id==='shop-fiscal-sale-identity'||form.id==='shop-fiscal-identity-cancel'){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    if(form.id==='shop-fiscal-identity-cancel'){fiscal={...fiscal,identityDraft:null};render();return;}
    if(disconnected())return showMessage('Ligue-se à Internet para preparar os dados fiscais.',true);
    const b=grant.id,f=new FormData(form),opening=form.classList.contains('shop-fiscal-identity-open');
    let draft;
    try{
     if(opening){
      const saleId=String(f.get('source_id')||''),type=String(f.get('document_type')||'');
      const sale=(fiscal?.workbench?.sales||[]).find(s=>s.id===saleId&&s.document_type===type);
      if(!sale||!['FT','FR'].includes(type))throw Error('Venda fiscal indisponível.');
      draft={saleId,type,customer:sale.customer==='Consumidor final'?'':sale.customer};
     }else{
      draft=fiscal?.identityDraft;
      if(!draft)throw Error('Seleccione a venda.');
      draft={...draft,data:parseFiscalSaleIdentity(f.entries())};
     }
    }catch(error){return showMessage(String(error.message||error),true);}
    busy=true;showMessage('A preparar identificação fiscal…');
    try{
     if(opening){
      draft.identity=await client.fiscalSaleIdentity(b,draft.saleId);
      if(grant.id!==b)return;
      fiscal={...fiscal,preview:null,noteDraft:null,identityDraft:draft};render();
     }else{
      await client.saveFiscalSaleIdentity(b,draft.saleId,draft.data);
      const doc=await client.fiscalDocumentPreview(b,draft.type,draft.saleId);
      if(grant.id!==b)return;
      fiscal={...fiscal,identityDraft:null,preview:doc,noteDraft:null};render();showMessage('Dados fiscais guardados. Confira o documento.');
     }
    }catch(error){showMessage('Dados fiscais não concluídos: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(form.id==='shop-fiscal-note-preview'||form.id==='shop-fiscal-note-issue'){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    if(disconnected())return showMessage('Ligue-se à Internet para rectificar documentos.',true);
    const b=grant.id,f=new FormData(form),issuing=form.id==='shop-fiscal-note-issue';
    let draft;
    try{
     if(issuing){
      draft=fiscal?.noteDraft;
      if(!draft||fiscal?.preview?.business_id!==b||!fiscal?.workbench?.issuance_enabled)return;
      if(!await confirmFiscal(form,'Emitir nota rectificativa definitiva? Esta operação não pode ser eliminada.'))return;
     }else{
      const originalId=String(f.get('original_id')||''),type=String(f.get('document_type')||''),reason=String(f.get('reason')||'').trim();
      if(fiscal?.preview?.id!==originalId||fiscal?.preview?.business_id!==b||!['NC','ND'].includes(type)||reason.length<5||reason.length>500)throw Error('Indique o documento original e o motivo.');
      const adjustments=parseFiscalNoteAdjustments(f.entries());
      draft={originalId,type,reason,adjustments,key:globalThis.crypto.randomUUID()};
     }
    }catch(error){return showMessage(String(error.message||error),true);}
    busy=true;showMessage(issuing?'A emitir nota rectificativa…':'A preparar nota rectificativa…');
    try{
     let next={...fiscal};
     if(issuing){
      const seriesId=String(f.get('series_id')||'');
      if(draft.seriesId&&draft.seriesId!==seriesId)throw Error('Repita a tentativa com a mesma série.');
      draft.seriesId=seriesId;
      const docId=await client.fiscalNoteIssue(b,draft.type,draft.originalId,draft.reason,draft.adjustments,seriesId,draft.key);
      next.preview=await client.fiscalIssuedDocument(b,docId);
      next.noteDraft=null;
      next.series=await client.fiscalSeriesSnapshot(b);next.workbench=await client.fiscalWorkbench(b);
     }else{
      next.preview=await client.fiscalNotePreview(b,draft.type,draft.originalId,draft.reason,draft.adjustments);
      next.noteDraft=draft;
     }
     if(grant.id!==b)return;
     fiscal=next;render();showMessage(issuing?'Nota rectificativa emitida.':'Nota preparada. Confirme os valores.');
    }catch(error){showMessage('Não foi possível concluir a nota: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(form.id==='shop-fiscal-refresh'||form.id==='shop-fiscal-print'||['shop-fiscal-preview','shop-fiscal-issue','shop-fiscal-history'].some(c=>form.classList.contains(c))){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    if(form.id==='shop-fiscal-print'){
     if(!fiscal?.preview||fiscal.preview.business_id!==grant.id)return;
     const win=window.open('','_blank');
     if(!win)return showMessage('Autorize a janela de impressão.',true);
     try{win.opener=null;win.document.write(fiscalDocumentPrintHTML(fiscal.preview));win.document.close();}
     catch(error){win.close();showMessage('Não foi possível preparar a impressão.',true);}
     return;
    }
    if(disconnected())return showMessage('Ligue-se à Internet para consultar documentos fiscais.',true);
    const f=new FormData(form),type=String(f.get('document_type')||''),sourceId=String(f.get('source_id')||'');
    const b=grant.id,issuing=form.classList.contains('shop-fiscal-issue');
    if(issuing&&(!fiscal?.workbench?.issuance_enabled||!await confirmFiscal(form,'Emitir documento fiscal definitivo? A emissão não pode ser anulada por eliminação.')))return;
    busy=true;showMessage('A consultar documentos fiscais…');
    try{
     let next={...fiscal,noteDraft:null,identityDraft:null};
     if(form.id==='shop-fiscal-refresh'){
      next.preview=null;
      next.series=await client.fiscalSeriesSnapshot(b);next.seriesError=false;next.workbench=await client.fiscalWorkbench(b);
     }else if(form.classList.contains('shop-fiscal-history')){
      next.preview=await client.fiscalIssuedDocument(b,String(f.get('document_id')||''));
     }else if(issuing){
      const docId=await client.issueFiscalDocument(b,type,sourceId,String(f.get('series_id')||''));
      next.preview=await client.fiscalIssuedDocument(b,docId);
      next.series=await client.fiscalSeriesSnapshot(b);next.workbench=await client.fiscalWorkbench(b);
     }else next.preview=await client.fiscalDocumentPreview(b,type,sourceId);
     if(grant.id!==b)return;
     fiscal=next;render();showMessage(issuing?'Documento emitido.':'Documentos actualizados.');
    }catch(error){showMessage('Operação fiscal não concluída: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(form.id==='shop-fiscal-series-create'||form.classList.contains('shop-fiscal-series-close')){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    if(disconnected())return showMessage('Ligue-se à Internet para gerir as séries fiscais.',true);
    const fields=new FormData(form);
    const closing=form.classList.contains('shop-fiscal-series-close');
    const payload=closing?{action:'close',series_id:String(fields.get('series_id')||'')}:
     {action:'create',document_type:String(fields.get('document_type')||''),series_code:String(fields.get('series_code')||'').trim().toUpperCase(),fiscal_year:Number(fields.get('fiscal_year')),branch_id:null};
    if(closing&&!await confirmFiscal(form,'Encerrar esta série definitivamente? Não poderá ser reaberta.'))return;
    if(!closing&&(!['FT','FR','RC','NC','ND'].includes(payload.document_type)||!/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(payload.series_code)||!Number.isInteger(payload.fiscal_year)))return showMessage('Dados da série inválidos.',true);
    busy=true;showMessage('A guardar a série fiscal…');
    try{await client.manageFiscalSeries(grant.id,payload);fiscal={...fiscal,series:await client.fiscalSeriesSnapshot(grant.id),seriesError:false};render();showMessage(closing?'Série encerrada.':'Série criada em preparação.');}
    catch(error){showMessage('Não foi possível concluir a operação da série: '+String(error.message||error),true);}
    finally{finishBusy();}
    return;
   }
   if(['shop-fiscal-history','shop-fiscal-history-prev','shop-fiscal-history-next'].includes(form.id)){
    if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal'||busy)return;
    if(disconnected())return showMessage('Ligue-se à Internet para consultar o histórico.',true);
    const b=grant.id,page=Number(new FormData(form).get('page')||0);
    busy=true;showMessage('A consultar histórico fiscal…');
    try{const ruleHistory=await client.fiscalRuleHistory(b,page);if(grant.id!==b)return;fiscal={...fiscal,ruleHistory};render();showMessage('Histórico actualizado.');}
    catch(e){showMessage('Não foi possível consultar o histórico: '+String(e.message||e),true);}
    finally{finishBusy();}
    return;
   }
   if(form.id==='shop-fiscal-settings-form'){
   if(grant.role!=='owner'||view!=='settings'||settingsSection!=='fiscal')return;
   if(disconnected())return showMessage('Ligue-se à Internet para guardar a configuração fiscal.',true);
   let payload;try{payload=parseFiscalSettingsForm(form,fiscal?.catalog);}catch(error){return showMessage(error.message,true);}
   busy=true;showMessage('A guardar a configuração fiscal…');
   try{await client.saveFiscalSettings(grant.id,payload);fiscal={...fiscal,...await client.fiscalSnapshot(grant.id)};render();showMessage('Configuração fiscal guardada. As novas vendas utilizarão estas regras.');}
   catch(error){showMessage('Não foi possível guardar a configuração fiscal: '+String(error.message||error),true);}
   finally{finishBusy();}
   return;
  }
  if(form.id==='shop-reports-form'){
   const fields=new FormData(form);
   const from=String(fields.get('from')||''),to=String(fields.get('to')||'');
   const scope=String(fields.get('scope')||'branch');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||
    from>to||scope==='all'&&(data?.branchScopeLimited||!['owner','manager','finance'].includes(grant.role)))
     return showMessage('Datas ou abrangência inválidas.',true);
   reportFrom=from;reportTo=to;reportScope=scope==='all'?'all':'branch';
   void loadReports();return;
  }
  if(form.id==='shop-sale-form'){
   if(lockPending()||view!=='sell'||!authorizedView('sell')||accessBlocked||client.isScreenLocked?.())return;
   if(!cashierMode&&!form.closest('.sale-payment[open]'))return;
   if(disconnected())return showMessage('Sem internet. O carrinho pode ser guardado como rascunho e concluído quando voltar a ter ligação.',true);
   pendingUncertain=false;
   const shift=session();
   if(!shift&&cashState?.policy.openingRequired!==false)return showMessage('Abra a sua sessão de caixa para vender.',true);
   try{
    const f=new FormData(form);
    const disc=grant.role==='cashier'?'0':root.querySelector('[name="discount"]')?.value||'0';
    const tempTotal=(()=>{const byId=new Map(data.products.map(p=>[p.id,p]));
      return cart.reduce((s,l)=>s+Math.round(byId.get(l.productId).priceCents*l.quantity),0)-toCents(disc);})();
    const totalText=(tempTotal/100).toFixed(2);
    const rx=grant.businessType==='pharmacy'?rxItems(cart,data.products):[];
    const verified=currentReview();
    if(rx.length&&(!verified?.approved||verified.expiry<=Date.now()))throw Error('review_required');
    if(cart.some(i=>data.products.find(p=>p.id===i.productId)?.availableStock<i.quantity))throw Error('stock_unavailable');
    const idem=rx.length?verified.key:crypto.randomUUID();
    if(method==='credit'){
     if(!authorizedView('customers'))throw Error('debt_customer_required');
     if(grant.businessType==='pharmacy'&&rxItems(cart,data.products).length)throw Error('pharmacy_credit_not_enabled');
     const customer=credit?.customers.find(c=>c.id===selectedCustomerId&&c.active);
     if(!customer)throw Error('debt_customer_required');
     const outstanding=credit.debts.filter(d=>d.customerId===customer.id&&d.balance>0).reduce((n,d)=>n+d.balance,0);
     creditDue=String(f.get('credit_due')||creditDue);
     pending=makeCreditSaleRequest({businessId:grant.id,branchId,sessionId:shift?.id||null,
      cart,customer,dueOn:creditDue,today:credit.today,outstanding,total:tempTotal,
      discount:disc,idempotencyKey:idem});
     await processSale();return;
    }
    const allocations=method==='mixed'?PAYMENT_METHODS.map(m=>({
     method:m,amount:String(f.get('pay_'+m)||'0')
    })).filter(p=>toCents(p.amount)>0):[{method,amount:totalText}];
    if(allocations.some(x=>x.method!=='cash')&&f.get('confirmed')!=='yes')throw Error('digital_unconfirmed');
    const givenCash=String(f.get('cash_received')??'').trim();
    const hasCash=allocations.some(x=>x.method==='cash'&&toCents(x.amount)>0);
    if(hasCash&&!givenCash)throw Error('cash_required');
    pending=makeSaleRequest({businessId:grant.id,branchId,sessionId:shift?.id||null,
     cart,products:data.products,discount:disc,allocations,idempotencyKey:idem,
     cashReceived:givenCash||'0'});
    if(selectedCustomerId)pending.customer_id=selectedCustomerId;
    await processSale();
   }catch(e){
    pending=null;
    showMessage({
     review_required:'Volte à venda e verifique a validação profissional antes de cobrar.',
     digital_unconfirmed:'Confirme o recebimento digital antes de concluir.',
     payment_mismatch:'Os pagamentos devem somar exactamente o valor total.',
     stock_unavailable:'O stock já não é suficiente.',
     cash_short:'O dinheiro recebido é inferior ao montante devido.',
     cash_required:'Introduza o valor de dinheiro efectivamente entregue pelo cliente.',
     debt_customer_required:'Seleccione o cliente antes de registar uma dívida.',
     debt_due_date:'Seleccione um prazo de pagamento válido.',
     debt_blocked:'Este cliente está bloqueado para novas dívidas. Contacte o gerente.',
     debt_limit:'Limite de crédito insuficiente. Solicite ao proprietário ou gerente para actualizar o limite na opção Clientes.',
     pharmacy_credit_not_enabled:'Vendas a crédito de medicamentos sujeitos a receita ainda não estão disponíveis. Utilize o caixa normal após validação profissional.'
    }[e.message]||'Corrija os valores e as quantidades antes de concluir. ('+e.message+')',true);
   }
   return;
  }
  const action=form.dataset.shopForm;
  if(!action)return;
  if(action==='pharmacy_trace_filter'){
   if(!authorizedView('trace')||disconnected())return showMessage('Relatórios farmacêuticos exigem ligação e permissão.',true);
   const f=new FormData(form),from=String(f.get('from')||''),to=String(f.get('to')||'');
   const days=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||
      !Number.isFinite(days)||days<0||days>366)return showMessage('Escolha um período válido de até 366 dias.',true);
   traceFrom=from;traceTo=to;pharmacyTrace=null;void safeLoad();return;
  }
  if(action==='pharmacy_lot_action'){
   if(!authorizedView('trace')||!['owner','manager'].includes(grant.role)||disconnected())
    return showMessage('Bloqueio de lotes exige proprietário ou gerente autenticado e ligação.',true);
   const f=new FormData(form),batch=String(f.get('batch_id')||''),operation=String(f.get('operation')||''),
     reason=String(f.get('reason')||'').trim();
   if(!['hold','release'].includes(operation)||reason.length<12||reason.length>500||
     !pharmacyTrace?.lots?.some(x=>x.batch_id===batch))
    return showMessage('Selecção do lote ou justificação inválida.',true);
   if(!await confirmShop(operation==='hold'?
     'Bloquear imediatamente este lote para vendas e transferências? Separe também o stock físico.':
     'Confirma a autorização para retirar este bloqueio preventivo? A decisão será auditada.'))return;
   busy=true;showMessage('A validar o lote no servidor…');
   try{
    const outcome=await client.pharmacyLotAction(operation,{business_id:grant.id,batch_id:batch,reason});
    await refresh();
    showMessage((outcome?.duplicate?'Este lote já estava bloqueado. ':
     operation==='hold'?'Lote bloqueado no servidor. Separe os produtos fisicamente.':
     'Bloqueio retirado e decisão registada na auditoria.'));
   }catch(e){showMessage('Operação não confirmada. Consulte novamente o estado do lote. ('+String(e.message||'erro')+')',true);}
   finally{finishBusy();}return;
  }
  if(action==='pharmacy_approve'){
   if(grant.businessType!=='pharmacy'||view!=='pharmacy'||disconnected())return showMessage('A validação exige acesso online à farmácia.',true);
   const fields=new FormData(form),reference=String(fields.get('prescription_reference')||'').trim();
   if(!fields.has('checked')||reference.length<4||reference.length>100)return showMessage('Confirme a conferência da receita e introduza uma referência válida.',true);
   busy=true;showMessage('A registar autorização profissional…');
   try{await client.pharmacyAction('approve',{business_id:grant.id,branch_id:branchId,
     sale_key:String(fields.get('sale_key')||''),product_id:String(fields.get('product_id')||''),
     prescription_reference:reference,checked:true});
    await refresh();showMessage('Receita validada e registada. O vendedor pode concluir a venda com a mesma referência.');}
   catch(error){showMessage('Não foi possível autorizar a receita. Verifique a sua habilitação, a validade do pedido e a ligação. ('+error.message+')',true);}
   finally{finishBusy();}return;
  }
  if(action.startsWith('restaurant_')){
   if(!['restaurant','kitchen','counter'].includes(view)||!authorizedView(view)||!restaurant)return;
   if(disconnected())return showMessage('Ligue-se à Internet para tratar as comandas.',true);
   const fields=new FormData(form);
   const command=action.slice('restaurant_'.length);
   const tabId=String(fields.get('tab_id')||'');
   const tab=restaurant.tabs.find(t=>t.id===tabId);
   const value=name=>String(fields.get(name)||'').trim();
   let payload;
   if(command==='table_create')payload={name:value('name')};
   else if(command==='guest_item_deliver'){
    if(!tab||tab.state!=='open')return;
    const item=tab.items.find(row=>row.id===value('item_id'));
    if(!item?.guest_order_id||item.kitchen_status!=='ready'||item.counter_status!=='pending')
     return showMessage('Actualize a comanda e confirme que o artigo está pronto para entregar.',true);
    payload={tab_id:tabId,item_id:item.id};
   }
   else if(command==='kitchen_cancel'){
    if(!tab||tab.state!=='open')return;
    const reason=value('reason');
    if(reason.length<3||reason.length>180)return showMessage('Indique o motivo do cancelamento.',true);
    payload={tab_id:tabId,item_id:value('item_id'),reason};
   }else if(command==='kitchen_update'){
    if(!tab||tab.state!=='open')return;
    const item=tab.items.find(row=>row.id===value('item_id'));
    if(!item||!['queued','preparing'].includes(item.kitchen_status)||
     value('status')!==(item.kitchen_status==='queued'?'preparing':'ready')||
     (view==='kitchen'&&item.service_sector==='bar'))return showMessage('O estado da preparação mudou. Actualize a fila.',true);
    payload={tab_id:tabId,item_id:value('item_id'),status:value('status')};
   }else if(command==='tab_pay'){
    // Only createRestaurantCheckout may charge a tab, after a fresh server quote.
    return;
   }else{
    try{payload=restaurantServicePayload(command,fields,restaurant,data.products);}
    catch(error){return showMessage(error.message,true);}
    if(!payload)return;
   }
   const scope=cashData(payload),key=JSON.stringify([command,scope]);
   if(pendingRestaurant?.key!==key)pendingRestaurant={key,id:crypto.randomUUID()};
   if(busy)return;
   busy=true;
   try{
    const result=await (command==='guest_item_deliver'?
     client.restaurantGuestItemDeliver(scope.business_id,scope.branch_id,payload.tab_id,payload.item_id):command==='kitchen_cancel'?
     client.kitchenCancel(scope.business_id,scope.branch_id,payload.tab_id,payload.item_id,payload.reason):
     client.restaurantAction(command,{...scope,operation_id:pendingRestaurant.id}));
    if(signal.aborted||client.isScreenLocked?.()||scope.business_id!==grant.id||scope.branch_id!==branchId)return;
    pendingRestaurant=null;
    if(command==='tab_open'&&view==='restaurant'&&typeof result?.id==='string')restaurantSelection='tab:'+result.id;
    if(command==='tab_cancel')restaurantSelection='';
    try{await refresh();}catch{return showMessage('Operação confirmada. Actualize para ver o registo.',true);}
    showMessage({table_create:'Mesa adicionada.',tab_open:'Atendimento aberto.',item_add:'Pedido registado.',
     kitchen_update:'Estado da cozinha actualizado.',kitchen_cancel:'Pedido da cozinha cancelado.',tab_cancel:'Atendimento cancelado.',
     bill_request:'Conta pedida.',bill_resume:'Atendimento retomado.',counter_deliver:'Entrega registada.',guest_item_deliver:'Entrega registada.',
     counter_cancel:'Cancelamento registado.',counter_review:'Decisão registada.'}[command]);
   }catch(error){
    const messages={restaurant_total_changed:'O total mudou. Actualize a comanda antes de cobrar.',
     restaurant_fiscal_changed:'A configuração fiscal mudou após a confirmação. Peça ao responsável para resolver a configuração antes de cobrar esta comanda.',
     restaurant_product_changed:'A unidade de um artigo mudou após a confirmação. Peça ao responsável para resolver o catálogo antes de cobrar.',
     restaurant_delivery_not_ready:'O artigo ainda não está pronto para entrega. Actualize a comanda.',
     restaurant_cancel_requires_review:'O cancelamento deste artigo exige revisão pelo responsável.',
     restaurant_kitchen_pending:'Ainda há pedidos em preparação.',
     restaurant_invalid_kitchen_status:'O estado do pedido da cozinha mudou. Actualize a lista.',
     restaurant_counter_pending:'Ainda há entregas ou cancelamentos por resolver.',
     restaurant_bill_pending:'Retome o atendimento antes de acrescentar pedidos.',
     restaurant_counter_invalid:'O estado do pedido mudou. Actualize a lista.',
     invalid_inventory_adjustment:'Stock insuficiente para a baixa. A revisão continua pendente.',
     insufficient_stock:'Não há stock suficiente para fechar esta comanda.',
     restaurant_tab_closed:'A comanda já foi encerrada. Actualize para verificar a venda.'};
    showMessage(messages[error.detail]||'Não foi possível confirmar. Actualize e verifique a mesa ou a comanda.',true);
   }finally{finishBusy();}
   return;
  }
  if(['stock_usage_report','stock_usage_approve','stock_usage_reject'].includes(action)){
   if(view!=='stock_usage'||!authorizedView('stock_usage')||!stockUsage)return;
   if(disconnected())return showMessage('Ligue-se à Internet para tratar as ocorrências.',true);
   const fields=new FormData(form);
   const command=action.slice('stock_usage_'.length);
   const note=String(fields.get('note')||'').trim();
   let payload;
   if(command==='report'){
    const shift=session();
    const product=data.products.find(item=>item.id===fields.get('product_id'));
    const category=String(fields.get('category')||'');
    const quantity=String(fields.get('quantity')||'').trim().replace(',','.');
    if(!shift||!product||!Object.hasOwn(stockUsageCategories,category)||note.length<3||note.length>180)
     return showMessage('Confirme o turno, o produto, o tipo e o motivo.',true);
    try{toQuantity(quantity,product.unit);}
    catch{return showMessage('Indique uma quantidade válida para este produto.',true);}
    const scope=cashData({session_id:shift.id,product_id:product.id,category,quantity,note});
    const key=JSON.stringify(scope);
    if(pendingStockUsage?.key!==key)pendingStockUsage={key,id:crypto.randomUUID()};
    payload={...scope,incident_id:pendingStockUsage.id};
   }else{
    const incident=stockUsage.items.find(i=>i.id===fields.get('incident_id'));
    if(!incident?.can_review||incident.status!=='pending')return;
    if(command==='approve'&&!await confirmShop('Dar baixa de '+incident.quantity+' '+incident.unit+' de '+incident.product_name+'?'))return;
    payload=cashData({incident_id:incident.id,...(command==='reject'?{note}:{})});
   }
   busy=true;
   try{
    const result=await client.stockUsageAction(command,payload);
    if(command==='report'){pendingStockUsage=null;form.reset();}
    try{await refresh();}catch{return showMessage('Operação confirmada. Actualize para ver o registo.',true);}
    showMessage({pending:'Ocorrência enviada para aprovação.',approved:'Ocorrência aprovada e baixa de stock registada.',rejected:'Ocorrência recusada.'}[result.status]);
   }catch(error){
    const messages={stock_usage_insufficient_stock:'Stock disponível insuficiente. A ocorrência continua pendente.',
     stock_usage_open_shift_required:'Abra o seu caixa antes de registar a ocorrência.',
     stock_usage_already_reviewed:'A ocorrência já foi revista. Actualize a lista.'};
    showMessage(messages[error.detail]||'A operação não foi confirmada. Verifique a ocorrência antes de repetir.',true);
   }finally{finishBusy();}
   return;
  }
  if(['restock_request','restock_dispatch','restock_reject'].includes(action)){
   if(!authorizedView('restock')||view!=='restock')return;
   if(disconnected())return showMessage('Ligue-se à Internet para tratar o pedido de reposição.',true);
   const fields=new FormData(form);
   const command=action.slice('restock_'.length);
   let payload;
   if(command==='request'){
    if(!restock)return;
    const productId=fields.get('product_id');
    const product=data.products.find(item=>item.id===productId)||restock.low_stock?.find(item=>item.id===productId);
    const source=restock.sources.find(item=>item.id===fields.get('source_branch_id'));
    const quantity=String(fields.get('quantity')||'').trim().replace(',','.');
    if(!product||!source)return showMessage('Seleccione a origem e o produto.',true);
    try{toQuantity(quantity,product.unit);}
    catch{return showMessage('Indique uma quantidade válida para este produto.',true);}
    const scope=cashData({source_branch_id:source.id,product_id:product.id,quantity});
    const key=JSON.stringify(scope);
    if(pendingRestock?.key!==key)pendingRestock={key,id:crypto.randomUUID()};
    payload={...scope,request_id:pendingRestock.id};
   }else{
    const requestId=fields.get('request_id');
    const selected=branchNotices.restock.selected?.record;
    const request=selected?.id===requestId?selected:restock?.requests.find(item=>item.id===requestId);
    if(!request||request.status!=='pending'||!(command==='dispatch'?request.can_dispatch:request.can_reject))return;
    payload=cashData({request_id:request.id});
    if(command==='reject')payload.reason=String(fields.get('reason')||'').trim();
    if(command==='dispatch'&&!await confirmShop('Aprovar o pedido e expedir '+request.quantity+' '+request.unit+' de '+request.product_name+'?'))return;
   }
   busy=true;
   try{
    await client.restockAction(command,payload);
    if(command==='request'){pendingRestock=null;form.reset();}
    else await loadBranchNotices('restock',{interactive:true,focusId:branchNotices.restock.selected?.id||null,focusHeading:true});
    try{await refresh();}catch{return showMessage('Operação confirmada. Actualize a lista para ver o pedido.',true);}
    showMessage({request:'Pedido enviado ao armazém.',dispatch:'Pedido aprovado e stock expedido. Aguarda recepção.',reject:'Pedido recusado.'}[command]);
   }catch(error){
    const messages={restock_primary_warehouse_required:'O armazém principal mudou. Actualize a lista e reveja o pedido.',
     restock_product_unavailable:'Confirme se o mesmo produto está activo no armazém com o mesmo código, nome, unidade e categoria.',
     restock_rejection_reason:'Indique o motivo da recusa.',restock_destination_denied:'O seu perfil precisa de acesso ao balcão de destino.',
     transfer_insufficient_valid_stock:'O armazém não tem stock suficiente para expedir a quantidade pedida.',
     restock_closed:'Este pedido já foi tratado. Actualize a lista.'};
    showMessage(messages[error.detail]||'A operação não foi confirmada. Verifique o estado do pedido antes de repetir.',true);
   }finally{finishBusy();}
   return;
  }
  if(['shift_settings','shift_submit','shift_receive'].includes(action)){
   if(!authorizedView('shift_handover')||view!=='shift_handover'||disconnected())return;
   const fields=new FormData(form);
   let payload={session_id:String(fields.get('session_id')||'')};
   const command=action.slice('shift_'.length);
   if(command==='settings'){
    if(grant.role!=='owner')return;
    const productIds=fields.getAll('shift_product_ids');
    if(productIds.length>30)return showMessage('Seleccione até 30 produtos para contar.',true);
    payload={product_ids:productIds};
   }else if(command==='submit'){
    if(!shiftHandover)return;
    try{payload.counts=readShiftCounts(fields,shiftHandover.products);}
    catch(error){return showMessage(error.message,true);}
   }else{
    payload.receipt_issue=String(fields.get('receipt_issue')||'').trim();
    if(!await confirmShop('Confirma que conferiu o stock recebido neste turno?'))return;
   }
   busy=true;
   try{
    await client.shiftHandoverAction(command,cashData(payload));
    if(command==='receive')await loadBranchNotices('shift_handover',{interactive:true,focusHeading:true,
     focusId:branchNotices.shift_handover.selected?.id||null});
    try{
     shiftHandover=await client.shiftHandoverSnapshot(grant.id,branchId);
     render();
    }catch{return showMessage('Operação confirmada. Actualize a página para ver o registo.',true);}
    showMessage({settings:'Produtos a contar actualizados.',submit:'Entrega registada. Aguarda confirmação do operador que entra.',receive:'Recepção confirmada.'}[command]);
   }catch(error){
    const details={shift_invalid_counts:'A lista de produtos a contar pode ter mudado. Actualize e confirme as quantidades.',
     shift_already_submitted:'Este caixa já tem uma entrega registada.',
     shift_already_received:'Esta passagem de turno já foi recebida.',
     shift_access_denied:'O teu acesso a este balcão já não está disponível.'};
    showMessage(details[error.detail]||'Não foi possível confirmar a passagem de turno. Actualize para verificar o estado.',true);
   }finally{finishBusy();}
   return;
  }
  if(['cash_configure','cash_request_close','cash_remote','cash_note_difference'].includes(action)){
   if(['cash_request_close','cash_remote'].includes(action)&&offlineCount()>0)
    return showMessage('Este dispositivo tem movimentos por reconciliar. Sincronize antes de fechar ou bloquear. Podem existir movimentos noutros dispositivos que não são visíveis.',true);
   if(disconnected()||typeof client.cashControl!=='function'||lockPending())
    return showMessage('A gestão do caixa exige ligação e não pode ficar pendente.',true);
   const f=new FormData(form);let command,payload;
   try{
    if(action==='cash_configure'){
     if(grant.role!=='owner')return showMessage('Apenas o proprietário altera as definições.',true);
     command='configure';payload={opening_required:f.has('opening_required'),blind_close:f.has('blind_close')};
    }else if(action==='cash_note_difference'){
     command='note_difference';payload={session_id:String(f.get('session_id')||''),reason:String(f.get('reason')||'').trim()};
     if(payload.reason.length<8||payload.reason.length>500)throw Error('reason_required');
    }else if(action==='cash_request_close'){
     if(!session())return showMessage('Sem sessão aberta para pedir fecho.',true);
     command='request_close';payload={session_id:session().id};
    }else{
     if(grant.role!=='owner')return showMessage('Apenas o proprietário pode intervir remotamente.',true);
     command=String(f.get('remote_action')||'');
     payload={session_id:String(f.get('session_id')||''),reason:String(f.get('reason')||'').trim()};
     if(!['block','unblock','admin_close'].includes(command)||payload.reason.length<12)
      return showMessage('Escolha a operação e indique um motivo detalhado.',true);
    }
    if(!await confirmShop(action==='cash_configure'?'Guardar as regras de caixa para esta filial?':
      action==='cash_request_close'?'Solicitar fecho e impedir novas vendas nesta sessão?':
      action==='cash_note_difference'?'Guardar esta justificação no histórico, sem alterar a contagem?':
      command==='admin_close'?'Fechar sem conferência? O resultado não poderá ser apresentado como dinheiro contado.':
      (command==='block'?'Bloquear':'Desbloquear')+' esta sessão de caixa?'))return;
    busy=true;showMessage('A confirmar no servidor…');
    await client.cashControl(command,cashData(payload));
    if(['request_close','admin_close','block','unblock'].includes(command))
     await loadBranchNotices('cash',{interactive:true,focusHeading:true,focusId:branchNotices.cash.selected?.id||null});
    await refresh();showMessage(command==='admin_close'?'Sessão encerrada sem conferência física, com auditoria.':
     command==='request_close'?'Pedido de fecho registado. Conte o dinheiro e confirme o valor.':
     command==='note_difference'?'Justificação adicionada ao histórico sem modificar os valores.':'Operação confirmada e auditada.');
   }catch(error){showMessage('Não foi possível confirmar a operação. Consulte o estado da sessão antes de repetir. ('+error.message+')',true);}
   finally{finishBusy();}
   return;
  }
  if(action==='suspended_cash_close'){
   if(grant.role!=='owner'||disconnected())return showMessage('A reconciliação exige proprietário autenticado e ligação ao servidor.',true);
   const fields=new FormData(form);
   if(!fields.has('confirmed'))return showMessage('Confirme a contagem física do caixa.',true);
   const target=String(fields.get('session_id')||''),reason=String(fields.get('reason')||'').trim();
   if(!staffCash?.sessions.some(x=>x.id===target)||reason.length<12||reason.length>250)
    return showMessage('Caixa ou motivo inválido.',true);
   let counted;
   try{counted=toCents(String(fields.get('counted_cash')||''));}
   catch{return showMessage('Introduza o montante contado em MT.',true);}
   if(counted<0)return showMessage('O dinheiro contado não pode ser negativo.',true);
   if(!await confirmShop('Confirma a contagem física e encerramento excepcional deste caixa? Não será possível reabrir esta sessão.'))return;
   busy=true;showMessage('');
   try{
    const result=await client.ownerCloseSuspendedCash({business_id:grant.id,session_id:target,
     counted_cash_cents:counted,reason});
    let refreshed=true;
    try{await refresh();}catch{refreshed=false;}
    showMessage((result.duplicate?'Este caixa já estava reconciliado. ':'Caixa encerrado com auditoria. ')+
     'Esperado: '+(result.expected_cents/100).toFixed(2)+' MT. Diferença: '+
     (result.difference_cents/100).toFixed(2)+' MT.'+
     (refreshed?'':' Actualização da lista indisponível; consulte o histórico antes de repetir.'),!refreshed);
   }catch(error){showMessage('Não foi possível confirmar o encerramento. Verifique o histórico antes de tentar novamente. ('+error.message+')',true);}
   finally{finishBusy();}
   return;
  }
  if(action==='branch_configure_location'){
   if(grant.role!=='owner'||disconnected()||pending)return showMessage('Não é possível alterar a filial neste momento.',true);
   const fields=new FormData(form);
   const type=String(fields.get('location_type')||'');
   const warehouse=type==='counter'?String(fields.get('primary_warehouse_id')||''):'';
   busy=true;
   try{
    await client.manageBranch('configure_location',{business_id:grant.id,
     branch_id:String(fields.get('branch_id')||''),location_type:type,primary_warehouse_id:warehouse});
    await refresh();
    showMessage('Configuração da filial guardada.');
   }catch(error){
    const messages={warehouse_has_counters:'Este armazém abastece balcões. Altere primeiro o armazém principal desses balcões.',
     warehouse_unavailable:'Seleccione um armazém activo desta empresa.'};
    showMessage(messages[error.detail]||'Não foi possível guardar a configuração da filial.',true);
   }finally{finishBusy();}
   return;
  }
  if(['branch_create','branch_rename'].includes(action)){
   if(grant.role!=='owner'||disconnected()||pending)return showMessage('Não é possível alterar a filial neste momento.',true);
   const f=new FormData(form),name=String(f.get('name')||'').trim();
   const target=String(f.get('branch_id')||'');
   if(name.length<2||name.length>120)return showMessage('Nome inválido.',true);
   busy=true;
   try{
    await client.manageBranch(action==='branch_create'?'create':'rename',
     {business_id:grant.id,name,...(target?{branch_id:target}:{})});
    branches=await client.merchantBranches(grant.id,grant.businessType);
    await refresh();showMessage('Filial actualizada com sucesso.');
   }catch(e){showMessage('Falha na gestão da filial: '+e.message,true);}
   finally{finishBusy();}
   return;
  }
  if(action==='staff_access_schedule'){
   if(grant.role!=='owner'||disconnected())return showMessage('É necessário ter permissão de proprietário e internet.',true);
   const fields=new FormData(form),id=String(fields.get('user_id')||'');
   const employee=staffManagement?.staff.find(x=>x.id===id);
   const start=String(fields.get('start_time')||''),end=String(fields.get('end_time')||'');
   const weekdays=fields.getAll('weekdays').map(Number);
   if(!employee||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(start)||
    !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(end)||start===end||
    weekdays.length===0||weekdays.length>7||new Set(weekdays).size!==weekdays.length||
    weekdays.some(day=>!Number.isInteger(day)||day<0||day>6))
    return showMessage('Revise o horário e seleccione pelo menos um dia.',true);
   const enabled=fields.has('schedule_enabled');
   if(!await confirmShop('Guardar horário para '+employee.name+'? Os horários seguem Africa/Maputo e podem bloquear uma sessão já aberta.'))return;
   busy=true;showMessage('');
   try{
    await client.ownerStaffAccessAction('schedule',{business_id:grant.id,user_id:id,
     schedule_enabled:enabled,start_time:start,end_time:end,weekdays});
    await refresh();showMessage('Horário guardado. Use «Usar horário» para activar o controlo automático.');
   }catch(error){showMessage('Não foi possível guardar o horário. ('+error.message+')',true);}
   finally{finishBusy();}
   return;
  }
  if(action==='staff_branches_change'){
   if(grant.role!=='owner'||disconnected())return showMessage('Só o proprietário pode alterar filiais permitidas online.',true);
   const fields=new FormData(form),id=String(fields.get('user_id')||'');
   if(!staffManagement?.staff.some(employee=>employee.id===id))return;
   let branchIds;
   try{branchIds=readStaffBranchChoices(fields);}catch(error){return showMessage(error.message,true);}
   busy=true;
   try{
    await client.ownerSetStaffBranches(grant.id,id,branchIds);
    await refresh();
    showMessage('Filiais permitidas actualizadas.');
   }catch(error){
    showMessage(error.detail==='staff_branch_cash_open'?
     'Feche o caixa aberto do colaborador antes de retirar o acesso à filial.':
     'Não foi possível guardar as filiais permitidas.',true);
   }finally{finishBusy();}
   return;
  }
  if(action==='staff_role_change'){
   if(grant.role!=='owner'||disconnected())return showMessage('Apenas o proprietário pode alterar funções online.',true);
   const fields=new FormData(form),id=String(fields.get('user_id')||''),role=String(fields.get('role')||'');
   const employee=staffManagement?.staff.find(x=>x.id===id);
   if(!employee||!['manager','cashier','stock','finance','kitchen','comanda'].includes(role)||(['kitchen','comanda'].includes(role)&&!restaurantEnabled()))
    return showMessage('Funcionário ou função inválidos.',true);
   if(!await confirmShop('Alterar a função de '+employee.name+' para '+role+'?'))return;
   busy=true;showMessage('');
   try{
    await client.ownerStaffAction('role_change',{business_id:grant.id,user_id:id,role});
    await refresh();showMessage('Função alterada no servidor. O colaborador deverá entrar novamente para actualizar o menu.');
   }catch(error){showMessage(error.detail==='kitchen_close_cash_first'?
    'Feche o caixa deste utilizador antes de alterar a função.':
    'Não foi possível alterar a função. ('+error.message+')',true);}
   finally{finishBusy();}
   return;
  }
  if(action==='transfer_send'){
   if(!['owner','manager','stock'].includes(grant.role)||disconnected())return showMessage('Esta operação exige ligação e autorização.',true);
   if(pending)return void lockPending();
   const fields=new FormData(form);
   if(!fields.has('confirmed'))return showMessage('Confirme as quantidades antes de expedir.',true);
   let payload;
   try{
    if(!pendingTransfer){
     const target=String(fields.get('target_branch_id')||''),reason=String(fields.get('reason')||'').trim();
     if(!branches.some(b=>b.id===target&&target!==branchId)||reason.length<3||reason.length>250)throw Error('transfer_scope');
     const items=[],seen=new Set();
     for(let i=0;i<transferLineCount;i++){
      const id=String(fields.get('product_id_'+i)||''),amount=String(fields.get('quantity_'+i)||'');
      const product=data.products.find(p=>p.id===id);
      if(!product||seen.has(id))throw Error('transfer_product_invalid');
      const quantity=toQuantity(amount,product.unit);
      if(quantity<=0)throw Error('transfer_quantity');
      items.push({product_id:id,quantity});seen.add(id);
     }
     if(!items.length)throw Error('transfer_empty');
     payload={business_id:grant.id,source_branch_id:branchId,target_branch_id:target,
      reason,items,idempotency_key:crypto.randomUUID()};
     pendingTransfer=payload;
    }else payload=pendingTransfer;
   }catch(error){return showMessage('Dados de transferência inválidos: '+error.message,true);}
   busy=true;showMessage('A confirmar expedição e debitar o stock na origem…');
   try{
    const result=await client.transferAction('send',payload);
    pendingTransfer=null;transferLineCount=1;await refresh();view='transfers';render();
    showMessage((result.duplicate?'Transferência já registada. ':'Transferência expedida. ')+
     'Aguardamos confirmação de recepção na outra filial.');
   }catch(error){
    render();showMessage('A expedição pode estar registada. Consulte o histórico antes de repetir; a mesma referência será reutilizada. ('+error.message+')',true);
   }finally{finishBusy();}
   return;
  }
  if(action==='csv_import'){
   if(!['owner','manager','stock'].includes(grant.role))return showMessage('Sem permissão para importar artigos.',true);
   if(disconnected())return showMessage('A importação exige ligação à internet.',true);
   if(pending)return void lockPending();
   const input=new FormData(form),file=input.get('csv_file');
   if(!input.has('confirm_import'))return showMessage('Confirme os dados antes da importação.',true);
   busy=true;
   try{
    let payload=pendingCSV;
    if(!payload){
     if(!file||typeof file.text!=='function'||file.size>300000)throw Error('csv_size');
     const content=await file.text();
     const parsed=parseProductCSV(content,(data?.products||[]).map(p=>p.code));
     if(parsed.errors.length)throw Error('Linhas inválidas: '+parsed.errors.slice(0,12).join(', '));
     if(parsed.products.length>100)throw Error('csv_rows_max_100');
     payload={business_id:grant.id,branch_id:branchId,idempotency_key:crypto.randomUUID(),
      items:parsed.products.map(p=>({name:p.name,category:p.category,code:p.code,unit:p.unit,
       price_cents:p.price,min_stock:p.min,stock:p.stock,
       expires_on:p.expiryDate||null,unit_cost_cents:null,lot_number:null}))};
     pendingCSV=payload;
    }
    showMessage('A importar '+payload.items.length+' artigo(s) numa única transacção…');
    const result=await client.importProductsCSV(payload);
    pendingCSV=null;await refresh();view='products';render();
    showMessage((result.duplicate?'Importação já realizada. ':'Importação concluída. ')+
     result.imported_count+' artigo(s) registados.');
   }catch(error){
    showMessage('Importação não confirmada: '+String(error.message||'erro')+
     '. Se o pedido já foi enviado, mantenha a mesma referência antes de tentar novamente.',true);
   }finally{finishBusy();}
   return;
  }

  if(action==='medicine_upsert'){
   if(disconnected()||pending||pendingFinance||pendingPayment)return showMessage('Conclua as operações pendentes e ligue-se à internet.',true);
   if(grant.businessType!=='pharmacy'||!['owner','manager'].includes(grant.role))return showMessage('Esta ficha está reservada à gestão da farmácia.',true);
   const values=new FormData(form),productId=String(values.get('product_id')||'');
   if(!inventory?.products.some(p=>p.id===productId))return showMessage('Medicamento não encontrado.',true);
   let medicine;try{medicine=readMedicineFields(values);}catch(error){return showMessage(error.message,true);}
   busy=true;showMessage('');
   try{
    await client.medicineUpsert({business_id:grant.id,product_id:productId,...medicine});
    await refresh();render();showMessage('Ficha farmacêutica guardada com sucesso.');
   }catch(error){showMessage('Não foi possível guardar a ficha. Verifique as permissões e tente novamente. ('+error.message+')',true);}
   finally{finishBusy();}return;
  }
  if(action==='photo_upload'){
   if(pending||pendingFinance||disconnected())return showMessage('Conclua operações pendentes e ligue-se à internet antes de enviar fotografias.',true);
   if(!['owner','manager','stock'].includes(grant.role))return showMessage('Sem permissão para alterar fotografias.',true);
   const f=new FormData(form),file=f.get('photo'),productId=String(f.get('product_id')||''),
    expectedRevision=Number(f.get('revision'));
   if(!inventory?.products.some(p=>p.id===productId))return showMessage('Produto não encontrado.',true);
   busy=true;showMessage('');
   try{
    await client.uploadProductPhoto({businessId:grant.id,branchId,productId,expectedRevision,file});
    photoCache.clear();await refresh();render();showMessage('Fotografia guardada. A imagem só está disponível aos utilizadores autorizados.');
   }catch(error){showMessage('Não foi possível guardar a fotografia. Verifique formato, tamanho e versão do produto. ('+error.message+')',true);}
   finally{finishBusy();}return;
  }
  if(['product_update','inventory_adjust','inventory_count'].includes(action)){
   if(disconnected()||pending||pendingFinance||pendingPayment)return showMessage('Conclua primeiro as operações pendentes e confirme a ligação.',true);
   const values=new FormData(form),get=k=>String(values.get(k)||'').trim();
   const p=inventory?.products.find(p=>p.id===get('product_id'));
   if(!p)return showMessage('Produto não encontrado.',true);
   const revision=Number(get('revision'));
   let payload;
   try{
    if(action==='product_update'){
     if(!['owner','manager'].includes(grant.role))throw Error('price_permission');
     if(values.has('allow_fractional')&&!allowsFractionalSale({unit:get('unit'),allowFractional:true}))throw Error('A unidade não permite venda fraccionada');
     payload={product_id:p.id,expected_revision:revision,name:get('name'),category:get('category'),
      unit:get('unit'),price_cents:toCents(get('price')),price_excludes_vat:values.has('price_excludes_vat'),min_stock:Number(get('min_stock')),
      active:values.has('active'),
      fiscal_treatment:get('fiscal_treatment')||null,
      fiscal_rate_bps:get('fiscal_treatment')?vatCatalogRate(fiscal?.catalog,get('fiscal_treatment'),fiscal?.settings?.effectiveFrom):null,
      fiscal_exemption_reason:['exempt','out_of_scope'].includes(get('fiscal_treatment'))?get('fiscal_exemption_reason')||null:null};
    }else if(action==='inventory_count'){
     if(grant.businessType==='pharmacy')throw Error('Na farmácia utilize recepção por lote e baixa justificada.');
     const counted=Number(get('counted_qty'));
     if(!Number.isFinite(counted)||counted<0)throw Error('invalid_count');
     payload={product_id:p.id,expected_revision:revision,counted_qty:counted,reason:get('reason')};
    }else{
     const delta=Number(get('delta'));
     if(!Number.isFinite(delta)||delta===0)throw Error('invalid_adjustment');
     if(grant.businessType==='pharmacy'&&delta>0)throw Error('Para entrada de medicamentos, use Receber stock com lote e validade.');
     payload={product_id:p.id,expected_revision:revision,delta,reason:get('reason'),
      expires_on:get('expires_on')};
    }
   }catch(error){return showMessage('Reveja o formulário: '+error.message,true);}
   busy=true;showMessage('');
   try{
    const result=await client.inventoryAction(action,cashData(payload));
    if(action==='product_update'&&values.has('allow_fractional')!==allowsFractionalSale(p)){
     try{await client.productFractionUpdate({businessId:grant.id,branchId,productId:p.id,
      allowFractional:values.has('allow_fractional'),expectedRevision:result.revision});}
     catch(error){await refresh();render();showMessage('Os dados do produto foram actualizados, mas a configuração de venda fraccionada não foi guardada. Repita na opção Inventário. ('+error.message+')',true);return;}
    }
    await refresh();render();showMessage('Inventário actualizado. Stock actual: '+String(result.stock||0));
   }catch(error){showMessage('A alteração não foi confirmada. Actualize os dados antes de repetir. ('+error.message+')',true);}
   finally{finishBusy();}return;
  }
  if(action==='return_confirm'){
   if(lockPending()||disconnected())return showMessage('A devolução exige ligação ao servidor.',true);
   if(!['owner','manager'].includes(grant.role))return showMessage('Sem permissão para devolver.',true);
   const f=new FormData(form),str=k=>String(f.get(k)||'').trim();
   let payload;
   try{
    const sale=returns?.sales.find(x=>x.id===str('sale_id')&&x.status==='completed');
    if(!sale)throw Error('sale_unavailable');
    const items=[];
    for(let i=0;i<sale.items.length;i++){
     const item=sale.items[i],val=str('qty_'+i);
     if(!val||Number(val)===0)continue;
     const qty=toQuantity(val,item.unit);
     if(qty>item.qty-item.returned)throw Error('return_exceeds_quantity');
     items.push({product_id:item.productId,quantity:qty,
      resellable:f.has('resellable_'+i),expires_on:str('expiry_'+i)});
    }
    if(!items.length)throw Error('return_empty');
    const method=str('method');
    if(!f.has('confirmed')||(method!=='cash'&&!str('reference')))throw Error('refund_not_confirmed');
    if(method==='cash'&&!session())throw Error('cash_not_open');
    payload={sale_id:sale.id,session_id:method==='cash'?session().id:null,
     method,reference:str('reference'),reason:str('reason'),
     manually_confirmed:true,items,idempotency_key:crypto.randomUUID()};
    if(pendingReturn){
     if(pendingReturn.sale_id!==payload.sale_id)throw Error('return_pending');
     payload=pendingReturn;
    }else pendingReturn=payload;
   }catch(error){return showMessage('Confira a devolução: '+String(error.message||''),true);}
   busy=true;showMessage('A confirmar devolução e registar movimentos…');
   try{
    const result=await client.returnAction('return_confirm',cashData(payload));
    pendingReturn=null;await refresh();render();
    showMessage((result.duplicate?'Devolução já registada: ':'Devolução registada: ')+
     (Number(result.amount_cents||0)/100).toFixed(2)+' MT. O reembolso digital, se aplicável, é manual.');
   }catch(error){
    showMessage('Devolução por confirmar. Verifique o histórico antes de repetir; o pedido mantém a mesma referência. ('+error.message+')',true);
   }finally{finishBusy();}
   return;
  }
  if(action==='cash_offline_sync'){
   if(disconnected())return showMessage('É necessário ter Internet para sincronizar.',true);
   if(lockPending()||busy)return;
   const pass=String(new FormData(form).get('offline_passphrase')||'');
   const keys=offlineCashKeys(localStorage,scope());
   if(!keys.length)return showMessage('Não há movimentos offline pendentes neste dispositivo.');
   if(!await confirmShop('Sincronizar '+keys.length+' movimento(s)? Cada lançamento mantém a sua referência original.'))return;
   busy=true;showMessage('');
   let done=0;
   try{
    const access=await client.myAccessStatus(grant.id);
    if(!access.allowed)throw Error('cash_access_denied');
    for(const key of keys){
     const payload=await restoreOfflineCash(localStorage,scope(),pass,key);
     // Send exactly the original idempotent request. The server either confirms
     // an already applied movement (even after a remote close), applies it only
     // to an authorised OPEN session, or safely rejects a late new movement.
     const result=await client.holdAction('cash_move',payload);
     if(result?.duplicate!==true&&typeof result?.movement_id!=='string')throw Error('cash_unconfirmed');
     clearOfflineCash(localStorage,scope(),key);done++;
    }
    await refresh();showMessage(done+' movimento(s) sincronizado(s) e confirmado(s).');
   }catch(error){
    pendingCashOffline=offlineCount();render();
    showMessage('Sincronizados '+done+' de '+keys.length+'. Os restantes continuam guardados. ('+error.message+')',true);
   }finally{finishBusy();}
   return;
  }
  if(action==='cash_move'){
   if(lockPending())return;
   if(!session())return showMessage('Abra o caixa para registar o movimento.',true);
   const fields=new FormData(form),direction=String(fields.get('direction')||''),reason=String(fields.get('reason')||'').trim();
   if(!fields.has('physical_confirmed'))return showMessage('Confirme a movimentação física do dinheiro.',true);
   const pass=String(fields.get('offline_passphrase')||'');
   let payload;
   try{
    payload=pendingCashMove||cashData({session_id:session().id,direction,reason,
     amount_cents:toCents(fields.get('amount')),idempotency_key:crypto.randomUUID()});
    if(!['in','out'].includes(payload.direction)||payload.amount_cents<=0||payload.reason.length<3||payload.reason.length>180)
     throw Error('cash_movement_invalid');
    pendingCashMove=payload;
   }catch(error){return showMessage('Verifique o valor e motivo. ('+error.message+')',true);}
   if(disconnected()){
    if(pass.length<12)return showMessage('Introduza uma frase de protecção de pelo menos 12 caracteres.',true);
    busy=true;
    try{
     await saveOfflineCash(localStorage,scope(),pass,payload);
     pendingCashMove=null;pendingCashOffline=offlineCount();render();
     showMessage('Movimento guardado encriptado. Não foi somado ao caixa. Sincronize assim que tiver Internet.');
    }catch(error){showMessage('Não foi possível guardar o movimento. ('+error.message+')',true);}
    finally{finishBusy();}return;
   }
   busy=true;showMessage('A enviar movimento…');
   try{
    const result=await client.holdAction('cash_move',payload);
    if(result?.duplicate!==true&&typeof result?.movement_id!=='string')throw Error('cash_unconfirmed');
    pendingCashMove=null;await refresh();showMessage('Movimento registado e auditado.');
   }catch(error){
    if(pass.length>=12){
     try{
      await saveOfflineCash(localStorage,scope(),pass,payload);
      pendingCashMove=null;pendingCashOffline=offlineCount();render();
      showMessage('Confirmação incerta. Pedido encriptado com a mesma referência para reenvio seguro.',true);
     }catch{showMessage('Confirmação incerta e gravação offline falhou. Não crie outro pedido.',true);}
    }else showMessage('Movimento por confirmar. Mantenha a referência e confira antes de repetir. ('+error.message+')',true);
   }finally{finishBusy();}return;
  }
  if(['supplier_save','purchase_receive','purchase_payment','expense_add','expense_schedule_save'].includes(action)){
   if(lockPending())return;
   if(disconnected())return showMessage('Esta operação exige ligação à internet. Não foi concluída.',true);
   const f=new FormData(form),str=k=>String(f.get(k)||'').trim();
   let payload;
   try{
    if(pendingFinance&&pendingFinance.action!==action)throw Error('pending_finance_operation');
    if(action==='supplier_save'){
     payload={supplier_id:str('supplier_id')||null,name:str('name'),phone:str('phone'),address:str('address')};
     if(str('supplier_id'))payload.active=f.has('active');
    }else if(action==='purchase_receive'){
     const items=[];
     for(let i=0;i<purchaseLines;i++){
      const id=str('product_id_'+i),amount=str('quantity_'+i),cost=str('cost_'+i);
      if(!id)continue;
      const product=data.products.find(p=>p.id===id);
      if(!product)throw Error('product_unavailable');
      items.push({product_id:id,quantity:toQuantity(amount,product.unit),
       unit_cost_cents:toCents(cost),lot_number:str('lot_'+i),expires_on:str('expiry_'+i)});
     }
     if(!items.length)throw Error('purchase_items_missing');
     payload={supplier_id:str('supplier_id'),items,invoice_ref:str('invoice_ref'),document_number:str('invoice_ref'),
      supplier_nuit:str('supplier_nuit'),net_amount_cents:str('net_amount')?toCents(str('net_amount')):null,
      vat_amount_cents:str('vat_amount')?toCents(str('vat_amount')):null,
      deductible_vat_cents:str('deductible_vat')?toCents(str('deductible_vat')):null,
      due_on:str('due_on'),idempotency_key:crypto.randomUUID()};
    }else if(action==='purchase_payment'){
     const p=finance?.purchases.find(x=>x.id===str('purchase_id'));
     if(!p)throw Error('purchase_missing');
     const amount=toCents(str('amount')),method=str('method'),reference=str('reference');
     if(amount<=0||amount>p.balance||!f.has('confirmed')||(method!=='cash'&&!reference))throw Error('payment_invalid');
     if(method==='cash'&&!session())throw Error('cash_not_open');
     payload={purchase_id:p.id,amount_cents:amount,method,reference,
      session_id:method==='cash'?session().id:null,manual_confirmed:true,idempotency_key:crypto.randomUUID()};
    }else if(action==='expense_add'){
     const amount=toCents(str('amount')),method=str('method'),reference=str('reference');
     if(amount<=0||!f.has('confirmed')||(method!=='cash'&&!reference))throw Error('expense_invalid');
     if(method==='cash'&&!session())throw Error('cash_not_open');
     payload={label:str('label'),category:str('category'),amount_cents:amount,
      supplier_nuit:str('supplier_nuit'),document_number:str('document_number'),
      net_amount_cents:str('net_amount')?toCents(str('net_amount')):null,
      vat_amount_cents:str('vat_amount')?toCents(str('vat_amount')):null,
      deductible_vat_cents:str('deductible_vat')?toCents(str('deductible_vat')):null,
      method,reference,session_id:method==='cash'?session().id:null,
      manual_confirmed:true,idempotency_key:crypto.randomUUID()};
    }else{
     payload={label:str('label'),category:str('category'),amount_cents:toCents(str('amount')),
      repeat_months:Number(str('repeat_months')),next_due_on:str('next_due_on')};
    }
    if(pendingFinance)payload=pendingFinance.payload;
    else if(['purchase_receive','purchase_payment','expense_add'].includes(action))
     pendingFinance={action,payload};
   }catch(error){return showMessage('Reveja o formulário ou a operação pendente: '+error.message,true);}
   busy=true;
   const submitButton=form.querySelector('button[type="submit"],input[type="submit"]');
   if(submitButton){submitButton.disabled=true;submitButton.setAttribute('aria-busy','true');}
   showMessage(action==='supplier_save'?'A guardar fornecedor…':
    action==='purchase_receive'?'A registar compra e receber stock…':
    action==='purchase_payment'?'A confirmar pagamento ao fornecedor…':
    action==='expense_add'?'A guardar despesa…':'A guardar lembrete de despesa…');
   try{
    const result=await client.financeAction(action,{business_id:grant.id,branch_id:branchId,...payload});
    if(pendingFinance?.action===action)pendingFinance=null;
    await refresh();render();
    const summary=action==='supplier_save'?(payload.supplier_id?'Fornecedor actualizado com sucesso.':'Fornecedor criado com sucesso.'):
     action==='purchase_receive'?'Compra registada e stock recebido: '+String(result.purchase_id||'').slice(0,8):
     action==='purchase_payment'?'Pagamento ao fornecedor registado com sucesso.':
     action==='expense_add'?'Despesa registada com sucesso no livro e no caixa, quando aplicável.':
     'Lembrete de despesa recorrente guardado com sucesso.';
    const titles={supplier_save:payload.supplier_id?'Fornecedor actualizado!':'Fornecedor criado!',
     purchase_receive:'Compra e stock confirmados!',purchase_payment:'Pagamento registado!',
     expense_add:'Despesa registada!',expense_schedule_save:'Lembrete guardado!'};
    showMessage(summary);
    // A single OK acknowledgement after the server confirms and the UI refreshes.
    // Never show success on a failed or uncertain server response.
    void showSuccessModal({title:titles[action],message:summary,confirmText:'OK'});
   }catch(error){
    showMessage('A operação pode estar pendente ou foi rejeitada. Confira os registos antes de repetir. '+String(error.message||''),true);
   }finally{finishBusy();
    if(submitButton?.isConnected){submitButton.disabled=false;submitButton.removeAttribute('aria-busy');}
   }
   return;
  }
  if(['customer_save','credit_policy','debt_payment'].includes(action)){
   if(lockPending())return;
   if(disconnected())return showMessage('Sem internet não é possível gerir clientes ou dívidas.',true);
   const values=new FormData(form);
   const value=k=>String(values.get(k)||'').trim();
   let payload;
   try{
    if(action==='customer_save'){
     payload={customer_id:value('customer_id')||null,name:value('name'),phone:value('phone'),note:value('note')};
     if(value('customer_id'))payload.active=values.has('active');
    }else if(action==='credit_policy'){
     payload={customer_id:value('customer_id'),credit_limit_cents:toCents(value('credit_limit')),
      credit_blocked:values.has('credit_blocked'),expected_revision:Number(value('expected_revision')),reason:value('reason')};
    }else{
     if(!session())throw Error('cash_not_open');
     const debt=credit?.debts.find(d=>d.id===value('debt_id'));
     if(!debt)throw Error('debt_not_found');
     if(pendingPayment&&pendingPayment.debt_id!==debt.id)throw Error('pending_collection');
     payload=pendingPayment||makeDebtPaymentRequest({businessId:grant.id,branchId,sessionId:session().id,
      debt,amount:value('amount'),method:value('method'),reference:value('reference'),
      confirmed:values.has('confirmed'),idempotencyKey:crypto.randomUUID()});
     pendingPayment=payload;
    }
   }catch(error){return showMessage('Verifique os dados da operação: '+error.message,true);}
   busy=true;showMessage('');
   try{
    const result=await client.merchantAction(action,{business_id:grant.id,branch_id:branchId,...payload});
    if(action==='debt_payment')pendingPayment=null;
    await refresh();if(action==='customer_save')selectedCustomerId=result.customer_id;
    render();showMessage(action==='debt_payment'?'Cobrança registada e reconciliada com o caixa.':'Dados actualizados com sucesso.');
   }catch(error){
    showMessage(action==='debt_payment'?'Cobrança por confirmar. Não altere o pedido nem o repita com outra referência; confira o histórico ou reenvie o mesmo pedido.':'O servidor rejeitou a operação: '+error.message,true);
   }finally{finishBusy();}
   return;
  }
  if(action==='team_invite'){
   if(grant.role!=='owner')return showMessage('Apenas o proprietário pode criar colaboradores.',true);
   if(disconnected())return showMessage('Precisa de ligação à internet para criar o acesso.',true);
   if(pending)return void lockPending();
   const fields=new FormData(form);
   const name=String(fields.get('name')||'').trim();
   const email=String(fields.get('email')||'').trim();
   const role=String(fields.get('role')||'');
   if(['kitchen','comanda'].includes(role)&&!restaurantEnabled())return showMessage('Esta função exige o módulo de restauração.',true);
   let branchIds;
   try{branchIds=readStaffBranchChoices(fields);}catch(error){return showMessage(error.message,true);}
   busy=true;showMessage('A criar o acesso do colaborador…');
   try{
    const result=await client.provisionShopStaff({businessId:grant.id,name,email,role,branchIds});
    showProntoCredentials(result);
    form.reset();
    try{await refresh();}catch{/* Credentials are already displayed; avoid retrying creation. */}
    showMessage('Conta criada. Copie as credenciais antes de fechar a janela.');
   }catch(error){
    const messages={account_exists:'Este email já tem uma conta. Contacte o suporte para a associar.',
     association_failed:'A conta não foi associada. Confirme o estado antes de repetir.',
     provision_partial_contact_support:'O registo ficou incompleto. Contacte o suporte antes de repetir.',
     account_unavailable:'Não foi possível criar o acesso. Verifique a ligação.',
     not_authorized:'Não tem autorização para esta operação.',
     supabase_unauthorized:'Sessão expirada. Saia e volte a entrar.'};
    showMessage(messages[error.message]||'Não foi possível criar o colaborador.',true);
   }finally{finishBusy();}
   return;
  }
  if(action==='draft_save'||action==='draft_restore'){
   const password=String(new FormData(form).get('passphrase')||'');
   if(password.length<12)return showMessage('A frase de recuperação deve ter pelo menos 12 caracteres.',true);
   busy=true;
   try{
    if(action==='draft_save'){
     if(!cart.length&&!pending)throw Error('draft_payload');
     if(hasShopDraft(localStorage,scope())&&!await confirmShop('Já existe um rascunho nesta loja e neste dispositivo. Deseja substituí-lo?'))return;
     const draft=makeShopDraft({scope:scope(),cart,method,discount,pending});
     await saveShopDraft(localStorage,scope(),password,draft);
     render();showMessage('Rascunho encriptado guardado neste dispositivo. Não foi registada nenhuma venda.');
    }else{
     if(pending)throw Error('pending_checkout');
     if(cart.length&&!await confirmShop('O carrinho actual será substituído pelo rascunho. Continuar?'))return;
     const restored=await restoreShopDraft(localStorage,scope(),password);
     cart=restored.cart.map(item=>({...item}));
     method=restored.method;discount=restored.discount;pending=restored.pending;pendingUncertain=Boolean(pending);
     view='sell';render();
     showMessage(pending?'Pedido pendente recuperado com a mesma chave. Confira no histórico e use «Repetir o mesmo pedido»; não crie outra venda.':
      'Carrinho recuperado. O stock e os preços serão novamente verificados ao concluir.');
    }
   }catch(e){showMessage(e.message==='pending_checkout'?'Resolva o pedido pendente antes de recuperar outro.':
    'Não foi possível guardar ou recuperar o rascunho. Confirme a frase, o dispositivo e a loja.',true);
   }finally{finishBusy();}
   return;
  }
  if(action==='cash_close'&&offlineCount()>0)return showMessage('Sincronize os movimentos pendentes antes do fecho definitivo.',true);
  if(pending)return void lockPending();
  if(disconnected())return showMessage('Sem ligação: não é possível abrir/fechar o caixa ou alterar stock. Guarde um rascunho e aguarde a ligação.',true);
  const f=new FormData(form);
  try{
   let payload;
   if(action==='product_create'){
    if(grant.businessType==='pharmacy')readMedicineFields(f);
    if(f.has('allow_fractional')&&!allowsFractionalSale({unit:String(f.get('unit')),allowFractional:true}))throw Error('Esta unidade não permite venda fraccionada.');
    const code=String(f.get('code')||'').trim(),autoCode=f.has('generate_code');
    if(!code&&!autoCode)throw Error('Introduza o código de barras ou escolha «Gerar código interno».');
    if(code&&autoCode)throw Error('Escolha apenas um código: fábrica ou interno.');
    if(code&&(data?.products||[]).some(p=>p.code.trim().toLowerCase()===code.toLowerCase()))
     throw Error('Já existe um produto com este código nesta filial.');
    const photo=f.get('product_photo')?.size?f.get('product_photo'):f.get('product_camera');
    if(!photo||!photo.size)throw Error('A fotografia é obrigatória. Tire uma foto ou escolha na galeria.');
    if(!['image/jpeg','image/png','image/webp'].includes(photo.type)||photo.size>3145728)
     throw Error('A fotografia deve ser JPEG, PNG ou WebP e ter até 3 MB.');
    payload={name:String(f.get('name')||'').trim(),
    category:grant.businessType==='pharmacy'?readPharmacyCategory(f):String(f.get('category')||'').trim()||'Geral',unit:String(f.get('unit')||'un'),
    price_cents:toCents(f.get('price')),code:autoCode?'':code,
    min_stock:String(f.get('min_stock')||'0'),allow_fractional:f.has('allow_fractional')};
   }
   else if(action==='stock_receive'){
    const lot=String(f.get('lot_number')||'').trim(),expiry=String(f.get('expires_on')||'');
    if(grant.businessType==='pharmacy')validatePharmacyReceipt({lot,expiry,today:maputoToday()});
    payload={product_id:String(f.get('product_id')||''),
     quantity:toQuantity(f.get('quantity'),data.products.find(p=>p.id===f.get('product_id'))?.unit),
     lot_number:lot,expires_on:expiry,
     unit_cost_cents:f.get('unit_cost')?toCents(f.get('unit_cost')):null};
   }
   else if(action==='cash_open'){
    payload={device_id:String(f.get('device_id')||'').trim(),
     opening_cash_cents:toCents(f.get('opening_cash'))};
    if(!await confirmShop('Abrir o caixa com fundo inicial de '+(payload.opening_cash_cents/100).toFixed(2)+' MT?'))return;
   }
   else if(action==='cash_close'){
    const id=String(f.get('session_id')||'');
    const selected=branchNotices.cash.selected?.record;
    const target=selected?.id===id?{id:selected.id,status:selected.status,operatorId:selected.operator_id}:
     cashState?.sessions.find(s=>s.id===id);
    if(target?.status!=='pending'||target.operatorId!==account.userId)
     return showMessage('A sessão seleccionada já não está disponível para confirmares a contagem.',true);
    payload={session_id:target.id,counted_cash_cents:toCents(f.get('counted_cash'))};
    if(!await confirmShop('Confirmar contagem de '+(payload.counted_cash_cents/100).toFixed(2)+' MT? Não poderá alterá-la depois.'))return;
   }
   else return;
   await execute(action,payload,action==='product_create'?
    (f.get('product_photo')?.size?f.get('product_photo'):f.get('product_camera')):null,
    action==='product_create'&&grant.businessType==='pharmacy'?readMedicineFields(f):null);
  }catch(e){showMessage('Confira os dados introduzidos. '+String(e.message||''),true);}
 },{signal});
 const operationsTimer=setInterval(()=>{
  if(view==='operations'&&!document.hidden&&operations.page===0)void loadOperations({quiet:true});
 },30000);
 signal.addEventListener('abort',()=>clearInterval(operationsTimer),{once:true});
 const kitchenTimer=setInterval(async()=>{
  if(!authorizedView(view)||!['kitchen','restaurant','counter'].includes(view)||accessBlocked||busy||kitchenRefreshBusy||
   disconnected()||document.hidden||client.isScreenLocked?.())return;
  const business=grant.id,branch=branchId,epoch=etaSequence;
  kitchenRefreshBusy=true;
  try{
   const [snapshot,estimate]=await Promise.all([client.restaurantSnapshot(business,branch),readRestaurantEta(business,branch)]);
   if(epoch!==etaSequence||signal.aborted)return;
   const next=mergeRestaurantEtaSnapshot(snapshot,estimate);
   if(['kitchen','restaurant','counter'].includes(view)&&!busy&&!accessBlocked&&!client.isScreenLocked?.()&&grant.id===business&&branchId===branch&&
    JSON.stringify(next)!==JSON.stringify(restaurant)){
    etaScope={business,branch,snapshot:estimate};
    const focused=document.activeElement;
    if((root.contains(focused)&&focused?.closest('form'))||root.querySelector('details[open]')){
     restaurant=next;
     refreshKitchenStatuses(root,next.tabs);
     return;
    }
    restaurant=next;
    render();
   }
  }catch{/* The manual refresh button reports connection errors. */}
  finally{kitchenRefreshBusy=false;}
 },5000);
 signal.addEventListener('abort',()=>clearInterval(kitchenTimer),{once:true});
 startPreparationTimers(root,signal);
 window.addEventListener('offline',()=>showMessage('Sem internet: as vendas não podem ser concluídas. Guarde um rascunho encriptado e recupere-o depois de entrar novamente com ligação.',true),{signal});
 window.addEventListener('online',()=>{
  if(pendingUncertain&&view==='sell'&&pending&&!client.isScreenLocked?.()){
   void checkPendingSale({quiet:true});
  }else showMessage('Ligação restabelecida. Sincronize os movimentos offline pendentes em Caixa, se existirem.');
 },{signal});
 serviceAdmin=createRestaurantServiceAdmin({root,client,signal,showMessage,
  getContext:()=>({userId:account.userId,businessId:grant.id,branchId,role:grant.role,
   enabled:grant.businessType==='restaurant'&&showBusinessMenuItem('restaurant',enabledModules)&&
    (authorizedView('restaurant')||authorizedView('counter')),
   blocked:accessBlocked||!data||client.isScreenLocked?.()===true,busy,online:!disconnected()}),
  onChange:()=>{refreshAlertBadges();updateNoticePopover();}
 });
 guestAdmin=createRestaurantGuestAdmin({root,client,signal,showMessage,confirm:confirmShop,
  getContext:()=>({userId:account.userId,businessId:grant.id,branchId,role:grant.role,
   businessName:grant.name,branchName:branches.find(branch=>branch.id===branchId)?.name||'',
   enabled:grant.businessType==='restaurant'&&showBusinessMenuItem('restaurant',enabledModules)&&
    (authorizedView('restaurant')||authorizedView('counter')),
   blocked:accessBlocked||!data||client.isScreenLocked?.()===true,busy,online:!disconnected()}),
  onChange:()=>{refreshAlertBadges();updateNoticePopover();},
  onMutation:async()=>{
   if(['restaurant','counter'].includes(view))await safeLoad();
  }
 });
 restaurantCheckout=createRestaurantCheckout({root,client,signal,showMessage,
  getContext:()=>({userId:account.userId,businessId:grant.id,branchId,role:grant.role,ownsPayment:grant.businessType==='restaurant',
   enabled:grant.businessType==='restaurant'&&view==='restaurant'&&showBusinessMenuItem('restaurant',enabledModules)&&authorizedView('restaurant'),
   blocked:accessBlocked||!data||client.isScreenLocked?.()===true,busy,online:!disconnected(),tabs:restaurant?.tabs||[],
   sessionId:session()?.id||null,openingRequired:cashState?.policy.openingRequired!==false}),
  onBusy:value=>{if(value)busy=true;else finishBusy();},
  onConfirmed:async(result,payload,isCurrent,{signal:requestSignal})=>{
   if(!isCurrent())return;
   restaurantSelection='';const business=grant.id,branch=branchId,epoch=++etaSequence;
   if(result)confirmCustomer({total:result.total_cents,received:result.method==='cash'?(payload?.cash_received_cents??result.total_cents+result.change_cents):null,
    change:result.method==='cash'?result.change_cents:null});
   try{const [snapshot,nextData,nextCash]=await Promise.all([client.restaurantSnapshot(business,branch,{signal:requestSignal}),
     client.merchantSnapshot(business,branch,'restaurant',{signal:requestSignal}),
     typeof client.cashControl==='function'?client.cashControl('snapshot',{business_id:business,branch_id:branch},{signal:requestSignal}):null]);
    if(isCurrent()&&etaSequence===epoch){restaurant=mergeRestaurantEtaSnapshot(snapshot,etaContext());data=nextData;
     if(nextCash)cashState=normalizeCashControl(nextCash);render();}}
   catch{if(isCurrent()&&etaSequence===epoch){restaurant=null;render();}}
  },
  onReceipt:async(result,initial,isCurrent,{signal:requestSignal})=>{
   const printOptions={branding,logoUrl:brandLogoUrl,receiptPreferences},shop=grant.name,
    branch=branches.find(b=>b.id===initial.branchId)?.name||'',seller=account.email;
   const stored=await client.saleReceipt(initial.businessId,initial.branchId,result.sale_id,
    {signal:requestSignal,retail:printOptions.receiptPreferences?.layout==='retail'});
   if(!isCurrent())return;
   const receipt=savedSaleReceipt({...stored,shop,branch,seller:stored.sale.seller_id===initial.userId?seller:'',
    settlement:{cashReceived:result.method==='cash'?result.total_cents+result.change_cents:null,change:result.change_cents,duplicate:result.duplicate}});
   void showSaleCompleteModal(receipt,{context:'table',receiptPreferences:printOptions.receiptPreferences,isCurrent,
    onPrint:paperFormat=>{if(isCurrent())return printConfirmedReceipt(receipt,printOptions,paperFormat);}});
  }
 });
 root.innerHTML='<main class="shop-loading" aria-hidden="true"></main>';
 if(await checkStaffAccess())await safeLoad(true);
 return ()=>aborter.abort();
}
