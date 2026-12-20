import {icon} from '../icons.js';
import {A4_MARGIN} from '../pronto-document-format.js';
import {saleReference} from '../sale-reference.js';
// Confirmed sale summary. Only successful server responses may reach this screen.
// Printable document is explicitly an operational receipt, not a fiscal invoice.
import {windowsReceiptPrinter,receiptDeviceError,savedWindowsReceiptCalibration} from './pronto-windows-print.js';
import {esc,MONEY} from '../supabase-shop-core.js';
import {normalizeDocumentBranding} from '../supabase-document-branding.js';
import {RECEIPT_PAPER_LABELS,normalizeSaleReceiptPreferences,receiptPaperFormat} from '../sale-receipt-preferences.js';
import {savedReceiptPaperOverride,saveReceiptPaperOverride,thermalReceiptGeometry,thermalGeometryStyle,thermalCalibrationMarks,thermalPageHeightMm,thermalPageRule} from './pronto-thermal-paper.js';
const quantity=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:3});
const methods={cash:'Dinheiro',mpesa:'M-Pesa',emola:'e-Mola',transfer:'Transferência',bank:'Banco'};
const integer=x=>Number.isSafeInteger(Number(x))&&Number(x)>=0;
const formatDate=stamp=>new Intl.DateTimeFormat('pt-PT',{
 timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'
}).format(stamp);
// Only use customer and tax values from the confirmed sale. Never reconstruct an old tax rate.
function receiptDetails(sale,total){
 if(!sale||Number(sale.total_cents)!==total)return {};
 const customer=String(sale.customer_name_snapshot||'').trim()||(sale.customer_id===null?'Cliente ocasional':'');
 const netCents=Number(sale.net_subtotal_cents),vatCents=Number(sale.vat_amount_cents);
 if(sale.net_subtotal_cents==null||!integer(netCents)||!integer(vatCents)||vatCents<=0||netCents+vatCents!==total)
  return {customer};
 return {customer,netCents,vatCents};
}
export function confirmedSaleReceipt({request,result,storedSale,products,shop,branch,seller,at=new Date(),referenceDate=at}){
 if(!result||typeof result.sale_id!=='string'||!result.sale_id||
  !request||!Array.isArray(request.items)||!request.items.length)throw Error('sale_not_confirmed');
 const catalog=new Map((products||[]).map(p=>[p.id,p]));
 const items=request.items.map(item=>{
  const p=catalog.get(item.product_id);
  if(!p||!Number.isFinite(item.quantity)||item.quantity<=0||!integer(p.priceCents))
   throw Error('receipt_items_unavailable');
  return {name:String(p.name),unit:String(p.unit||'un'),qty:Number(item.quantity),
   unitCents:Number(p.priceCents),lineCents:Math.round(Number(p.priceCents)*Number(item.quantity))};
 });
 const subtotal=items.reduce((s,p)=>s+p.lineCents,0);
 const discount=Number(request.discount_cents||0);
 const total=integer(result.total_cents)?Number(result.total_cents):subtotal-discount;
 if(!integer(discount)||!integer(total))throw Error('receipt_amount_invalid');
 const payments=Array.isArray(request.allocations)?request.allocations.map(p=>({
  name:methods[p.method]||String(p.method),cents:Number(p.amount_cents||0)
 })):[];
 const change=integer(result.change_cents)?Number(result.change_cents):
  Math.max(0,Number(request.cash_received_cents||0)-(payments.find(x=>x.name==='Dinheiro')?.cents||0));
 return {id:result.sale_id,reference:saleReference(result.sale_id,referenceDate),date:formatDate(at),shop:String(shop||'Loja'),
  branch:String(branch||''),seller:String(seller||''),items,subtotal,discount,total,
  ...receiptDetails(storedSale?.id===result.sale_id?storedSale:null,total),
  payments,cashReceived:Number(request.cash_received_cents||0),change,
  credit:Boolean(result.debt_id||request.due_on),duplicate:Boolean(result.duplicate)};
}
export function savedSaleReceipt({sale,items,payments,shop,branch,seller='',settlement=null}){
 const stamp=new Date(sale.created_at);
 const subtotal=Number(sale.subtotal_cents),discount=Number(sale.discount_cents),total=Number(sale.total_cents);
 if(!sale.id||!Number.isFinite(stamp.getTime())||![subtotal,discount,total].every(integer)||subtotal-discount!==total)
  throw Error('receipt_amount_invalid');
 const lines=items.map(item=>({
  name:String(item.snapshot_name),qty:Number(item.qty),
  unitCents:Number(item.unit_price_cents),lineCents:Number(item.line_total_cents)
 }));
 if(lines.some(item=>!Number.isFinite(item.qty)||item.qty<=0||![item.unitCents,item.lineCents].every(integer)))
  throw Error('receipt_items_unavailable');
 const allocations=payments.map(row=>({name:methods[row.method]||String(row.method),cents:Number(row.amount_cents)}));
 if(allocations.some(row=>!integer(row.cents)))throw Error('receipt_amount_invalid');
 return {id:sale.id,reference:saleReference(sale.id,stamp),date:formatDate(stamp),shop,branch,seller,items:lines,subtotal,discount,total,
  ...receiptDetails(sale,total),payments:allocations,cashReceived:settlement?.cashReceived??null,change:settlement?.change??null,
  duplicate:settlement?.duplicate===true,credit:sale.method==='credit',historical:!settlement,refunded:sale.status==='refunded'};
}
function retailMarkup(r,{b,logoUrl,preferences,example,scaled}){
 const pair=(key,value,cls='')=>'<div class="slip-line '+cls+'"><span>'+esc(key)+'</span><b>'+esc(value)+'</b></div>';
 const number=cents=>MONEY(cents).replace(/ MT$/,'');
 const rows=r.items.map(p=>'<tr><td>'+esc(p.name)+'<small>'+number(p.unitCents)+' MT'+(p.unit?' / '+esc(p.unit):'')+'</small></td>'+
  '<td>'+esc(quantity.format(p.qty))+(p.unit?' '+esc(p.unit):'')+'</td><td>'+number(p.lineCents)+'</td></tr>').join('');
 const tax=r.vatCents>0&&r.netCents>=0&&r.netCents+r.vatCents===r.total;
 const wide=Math.max(r.subtotal,r.cashReceived||0)>=1000000;
 const cash=r.cashReceived!=null&&r.change!=null&&r.payments.some(p=>p.name==='Dinheiro');
 return '<div class="pronto-receipt-content receipt-retail'+(wide?' slip-wide':'')+'">'+(scaled?'<div class="pronto-receipt-scale">':'')+
  '<header><div class="slip-brand">'+(preferences.showLogo&&logoUrl?'<img class="pronto-receipt-brand-logo" src="'+esc(logoUrl)+'" alt="Logótipo do negócio">':'')+
  '<strong>'+esc(b.displayName)+'</strong></div>'+
  (b.address?'<p>'+esc(b.address)+'</p>':'')+
  (b.nuit||b.phone?'<p>'+[b.nuit?'NUIT: '+esc(b.nuit):'',b.phone?'Tel. '+esc(b.phone):''].filter(Boolean).join(' · ')+'</p>':'')+
  (b.email?'<p>'+esc(b.email)+'</p>':'')+'</header>'+
  '<div class="slip-reference">'+pair(example?'Teste de impressão':'Talão de venda',r.reference||'')+
  pair(r.branch||'Data',r.date)+(r.customer?pair('Cliente',r.customer,'slip-customer'):'')+'</div>'+
  '<table><thead><tr><th scope="col">Produto</th><th scope="col">Qtd.</th><th scope="col">Total (MT)</th></tr></thead><tbody>'+rows+'</tbody></table>'+
  '<div class="slip-summary"><div class="slip-duo">'+pair('Subtotal',number(r.subtotal))+pair('Desconto',number(r.discount))+'</div>'+
  (tax?'<div class="slip-duo">'+pair('Sem IVA',number(r.netCents))+pair('IVA incl.',number(r.vatCents))+'</div>':'')+
  pair('TOTAL',MONEY(r.total),'slip-total')+
  r.payments.map(p=>pair(p.name,MONEY(p.cents))).join('')+
  (cash?'<div class="slip-duo">'+pair('Recebido',number(r.cashReceived))+pair('Troco',number(r.change))+'</div>':'')+
  (r.credit?'<p>'+(r.historical?'Venda a crédito.':'Venda a crédito — pagamento pendente.')+'</p>':'')+
  (r.refunded?'<p>Venda devolvida.</p>':'')+'</div>'+
  (r.seller?pair('Operador',r.seller,'slip-operator'):'')+
  '<footer><span class="pronto-receipt-footer-note">'+esc(preferences.footerNote||b.footerNote||'Obrigado pela preferência.')+'</span>'+
  '<p>'+(example?'Exemplo · ':'')+'Sem valor fiscal.</p></footer>'+(scaled?'</div>':'')+'</div>';
}

export function receiptMarkup(r,{branding,logoUrl='',receiptPreferences,example=false,scaled=false,a4=false}={}){
 const b=normalizeDocumentBranding(branding,r.shop);
 const preferences=normalizeSaleReceiptPreferences(receiptPreferences);
 if(!a4&&preferences.layout==='retail')return retailMarkup(r,{b,logoUrl,preferences,example,scaled});
 const rows=a4?r.items.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(quantity.format(p.qty))+(p.unit?' '+esc(p.unit):'')+'</td><td>'+MONEY(p.unitCents)+'</td><td>'+MONEY(p.lineCents)+'</td></tr>').join(''):r.items.map(p=>'<tr><td>'+esc(p.name)+'<small>'+esc(quantity.format(p.qty))+' × '+MONEY(p.unitCents)+(p.unit?' / '+esc(p.unit):'')+'</small></td>'+
  '<td>'+MONEY(p.lineCents)+'</td></tr>').join('');
 const pay=r.payments.map(p=>'<div><span>'+esc(p.name)+'</span><strong>'+MONEY(p.cents)+'</strong></div>').join('');
 return '<div class="pronto-receipt-content">'+(scaled?'<div class="pronto-receipt-scale">':'')+
  '<div class="receipt-heading" style="--doc-accent:'+b.primaryColor+'"><header>'+(preferences.showLogo&&logoUrl?'<img class="pronto-receipt-brand-logo" src="'+esc(logoUrl)+'" alt="Logótipo do negócio">':'')+
  '<div><strong>'+esc(b.displayName)+'</strong>'+
  (b.nuit?'<p>NUIT: '+esc(b.nuit)+'</p>':'')+
  (b.address?'<p>'+esc(b.address)+'</p>':'')+
  (b.phone?'<p>'+esc(b.phone)+'</p>':'')+
  (b.email?'<p>'+esc(b.email)+'</p>':'')+
  (r.branch?'<p>Filial: '+esc(r.branch)+'</p>':'')+'</div></header>'+
  '<div class="receipt-reference"><p><b>'+(example?'Teste de impressão · Exemplo':'Comprovativo de venda')+'</b></p>'+
  (r.reference?'<p>Ref.: '+esc(r.reference)+'</p>':'')+'<p>Data: '+esc(r.date)+'</p>'+
  (r.seller?'<p>Operador: '+esc(r.seller)+'</p>':'')+
  '</div></div><table><thead><tr>'+(a4?'<th>Descrição</th><th>Qtd.</th><th>P. unitário</th><th>Total</th>':'<th>Artigo</th><th>Valor</th>')+'</tr></thead><tbody>'+rows+'</tbody></table>'+
  '<div class="receipt-end"><div class="pronto-receipt-totals">'+
  '<div><span>Subtotal</span><strong>'+MONEY(r.subtotal)+'</strong></div>'+
  (r.discount?'<div><span>Desconto</span><strong>−'+MONEY(r.discount)+'</strong></div>':'')+
  '<div class="pronto-receipt-grand"><span>Total</span><strong>'+MONEY(r.total)+'</strong></div>'+
  pay+
  (r.cashReceived!=null&&r.change!=null&&r.payments.some(p=>p.name==='Dinheiro')?'<div><span>Dinheiro recebido</span><strong>'+MONEY(r.cashReceived)+'</strong></div>'+
   '<div><span>Troco</span><strong>'+MONEY(r.change)+'</strong></div>':'')+
  (r.credit?'<p>'+(r.historical?'Venda a crédito.':'Venda a crédito — pagamento pendente.')+'</p>':'')+
  (r.refunded?'<p>Venda devolvida.</p>':'')+
  '</div></div><p class="pronto-receipt-nonfiscal">'+(a4?'Comprovativo operacional — não substitui documento fiscal.':'Sem valor fiscal.')+'</p><footer><span class="pronto-receipt-footer-note">'+esc(preferences.footerNote||b.footerNote||'Obrigado pela preferência.')+'</span></footer>'+(scaled?'</div>':'')+'</div>';
}
export function showSaleCompleteModal(receipt,{doc=document,receiptPreferences,onPrint,prepareReceipt=null,context='sale',desktop=Boolean(windowsReceiptPrinter()),isCurrent=null}={}){
 if(!receipt?.id)throw Error('sale_not_confirmed');
 const current=()=>{try{return !isCurrent||isCurrent()===true;}catch{return false;}};
 if(!current())return Promise.resolve('close');
 return new Promise(resolve=>{
  const defaultPaper=normalizeSaleReceiptPreferences(receiptPreferences).paperFormat;
  const paperOverride=savedReceiptPaperOverride();
  const dialog=doc.createElement('dialog');
  dialog.className='pronto-dialog pronto-sale-success-dialog';
  dialog.setAttribute('aria-labelledby','pronto-sale-success-title');
  dialog.setAttribute('aria-modal','true');
  dialog.innerHTML='<div class="pronto-sale-success-head"><div class="pronto-sale-success-icon" aria-hidden="true">'+icon('quotation')+'</div>'+
   '<button type="button" class="pronto-dialog-x" data-sale-done="close" aria-label="Fechar janela">'+icon('close')+'</button></div>'+
   '<h2 id="pronto-sale-success-title">'+({table:'Pagamento confirmado',reprint:'Recibo da venda'}[context]||'Venda concluída')+'</h2>'+
   (receipt.credit&&context!=='reprint'?'<p class="pronto-sale-success-copy">Pagamento pendente.</p>':'')+
   '<div class="pronto-sale-success-total">'+MONEY(receipt.total)+'</div>'+
   (receipt.change!=null&&receipt.payments.some(p=>p.name==='Dinheiro')?
    '<div class="pronto-sale-success-change"><span>Troco a entregar</span><strong>'+MONEY(receipt.change)+'</strong></div>':'')+
   (receipt.reference||prepareReceipt?'<p class="pronto-sale-success-ref" role="status">'+
    (receipt.reference?'Referência: '+esc(receipt.reference):'')+'</p>':'')+
   (receipt.duplicate?'<p class="pronto-sale-success-note">Esta venda já estava registada. Não foi duplicada.</p>':'')+
   (desktop?'<p class="pronto-sale-print-help">Usa a impressora guardada nas definições deste computador.</p>':
   '<div class="pronto-sale-paper-setting"><label for="pronto-sale-paper-width">Papel neste dispositivo</label>'+
    '<select id="pronto-sale-paper-width">'+
    '<option value=""'+(paperOverride?'':' selected')+'>Padrão do negócio · '+esc(RECEIPT_PAPER_LABELS[defaultPaper])+'</option>'+
    Object.entries(RECEIPT_PAPER_LABELS).map(([value,label])=>
     '<option value="'+value+'"'+(paperOverride===value?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></div>'+
   '<p class="pronto-sale-print-help">Seleccione a impressora e o tamanho do papel na janela de impressão. Para rolo térmico, use margens zero e desactive os cabeçalhos.</p>')+
   '<p class="pronto-sale-print-error" data-receipt-print-error role="alert" hidden></p>'+
   '<div class="pronto-sale-success-actions">'+
    (context==='sale'?'<button type="button" class="pronto-dialog-button pronto-dialog-button-primary" data-sale-done="new">Nova venda</button>':'')+
    '<button type="button" class="pronto-dialog-button '+(context==='sale'?'pronto-sale-print-action':'pronto-dialog-button-primary')+'" data-sale-done="print">Imprimir recibo</button>'+
    '<button type="button" class="pronto-dialog-button pronto-dialog-button-cancel" data-sale-done="close">'+(context==='sale'?'Fechar':'Concluir')+'</button>'+
   '</div>';
  doc.body.append(dialog);
  let complete=false,printing=false,scopeGuard;
  let printable=prepareReceipt?null:receipt;
  const done=action=>{
   if(complete)return;
   complete=true;
   if(scopeGuard!==undefined)clearInterval(scopeGuard);
   if(dialog.open)dialog.close();
   dialog.remove();
   resolve(action);
  };
  const protect=()=>{
   if(complete)return false;
   if(!current()){done('close');return false;}
   return true;
  };
  // A receipt must disappear after locking or switching business, including
  // while a desktop print promise is pending. A late failure cannot reopen it.
  if(isCurrent)scopeGuard=setInterval(protect,250);
  // An acknowledged sale is ready for the next customer immediately. Only
  // printing needs the recorded timestamp and (for retail) the stored VAT.
  const prepare=async()=>{
   const print=dialog.querySelector('[data-sale-done="print"]');
   const failure=dialog.querySelector('[data-receipt-print-error]');
   failure.hidden=true;
   print.disabled=true;print.setAttribute('aria-busy','true');
   print.textContent='A preparar o recibo…';
   try{
    const ready=await prepareReceipt();
    if(!protect())return;
    if(ready?.id!==receipt.id||ready.total!==receipt.total||!ready.reference)throw Error('receipt_unavailable');
    printable=ready;
    dialog.querySelector('.pronto-sale-success-ref').textContent='Referência: '+ready.reference;
    print.textContent='Imprimir recibo';
   }catch{
    if(!protect())return;
    failure.textContent='A venda ficou registada. Pode tentar de novo ou imprimir em Vendas recentes.';
    failure.hidden=false;
    print.textContent='Voltar a preparar o recibo';
   }finally{print.disabled=false;print.removeAttribute('aria-busy');}
  };
  dialog.addEventListener('click',async e=>{
   if(!protect())return;
   const button=e.target.closest('[data-sale-done]');
   if(!button||button.disabled||printing)return;
   const action=button.dataset.saleDone;
   if(action==='print'&&!printable)return prepare();
   if(action==='print'&&desktop){
    printing=true;
    const failure=dialog.querySelector('[data-receipt-print-error]');
    failure.hidden=true;dialog.close();
    try{await onPrint?.(undefined,printable);if(protect())done('print');}
    catch(error){
     if(!protect())return;
     failure.textContent=error.message||receiptDeviceError();
     failure.hidden=false;
     dialog.showModal();
     dialog.querySelector('[data-sale-done="print"]')?.focus();
    }finally{printing=false;}
    return;
   }
   const paper=action==='print'
    ?saveReceiptPaperOverride(dialog.querySelector('#pronto-sale-paper-width')?.value)||defaultPaper
    :null;
   done(action);
   if(paper&&current())onPrint?.(paper,printable);
  });
  dialog.addEventListener('change',e=>{
   if(!protect())return;
   if(e.target.id==='pronto-sale-paper-width')saveReceiptPaperOverride(e.target.value);
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();done('close');});
  try{if(protect()){dialog.showModal();dialog.querySelector(context==='sale'?'[data-sale-done="new"]':'[data-sale-done="print"]')?.focus();}}
  catch{done('close');}
  if(prepareReceipt&&!complete)void prepare();
 });
}
const activeReceiptPrints=new WeakMap();

export function printSaleReceipt(r,{doc=document,win=window,branding=null,logoUrl='',receiptPreferences,paperWidth,paperFormat,position,calibration,area,calibrationTest=false,example=false,send=null}={}){
 if(!r?.id)throw Error('sale_not_confirmed');
 activeReceiptPrints.get(doc)?.();
 const format=receiptPaperFormat(paperFormat??paperWidth)||savedReceiptPaperOverride()||
  normalizeSaleReceiptPreferences(receiptPreferences).paperFormat;
 const page=doc.createElement('section');
 page.id='pronto-sale-print';
 page.className='pronto-sale-print-page';
 page.innerHTML=receiptMarkup(r,{branding,logoUrl,receiptPreferences,example,a4:format==='a4',scaled:format!=='a4'&&Boolean(calibration)});
 doc.body.append(page);
 const pageStyle=doc.createElement('style');
 let receiptHeight=null;
 if(format==='a4'){
  page.classList.add('pronto-sale-print-a4');
  pageStyle.textContent='@page{size:A4 portrait;margin:'+A4_MARGIN+'}';
 }else{
  const layout=thermalReceiptGeometry(format,{position,calibration,area});
  const width=layout.paper;
  for(const [key,value] of Object.entries(thermalGeometryStyle(layout)))page.style.setProperty(key,value);
  if(calibrationTest)page.innerHTML='<div class="pronto-receipt-content">'+thermalCalibrationMarks(width,layout.content)+'</div>';
  // A real paper height keeps the browser from falling back to an A4 page.
  page.classList.add('pronto-sale-print-measure');
  receiptHeight=thermalPageHeightMm(Math.max(page.getBoundingClientRect().height,page.scrollHeight));
  page.classList.remove('pronto-sale-print-measure');
  pageStyle.textContent=thermalPageRule(width,receiptHeight);
 }
 doc.head.append(pageStyle);
 doc.body.classList.add('pronto-printing');
 let timeout;
 const cleanup=()=>{
  if(activeReceiptPrints.get(doc)!==cleanup)return;
  activeReceiptPrints.delete(doc);
  win.removeEventListener?.('afterprint',cleanup);
  if(timeout!==undefined)win.clearTimeout?.(timeout);
  page.remove();pageStyle.remove();doc.body.classList.remove('pronto-printing');
 };
 activeReceiptPrints.set(doc,cleanup);
 if(send)return Promise.resolve().then(async()=>{
  const logo=page.querySelector?.('img');
  if(logo&&!logo.complete&&logo.decode){
   let wait;
   try{await Promise.race([logo.decode().catch(()=>{}),new Promise(resolve=>{wait=win.setTimeout(resolve,1500);})]);}
   finally{win.clearTimeout(wait);}
  }
  return send({format,heightMm:receiptHeight});
 }).finally(cleanup);
 win.addEventListener('afterprint',cleanup,{once:true});
 try{win.print();}catch(e){cleanup();throw e;}
 // Some mobile PWA engines don't emit afterprint after cancelling printing.
 if(activeReceiptPrints.get(doc)===cleanup)timeout=win.setTimeout?.(cleanup,60000);
}


export async function queueWindowsSaleReceipt(receipt,options,printer=windowsReceiptPrinter()){
 let problem;
 try{
  const config=await printer.settings();
  if(!config.ok||!config.settings)problem=config.code||'printer_unconfigured';
  else{
   const {settings}=config;
   const test=options.example===true;
   if(test&&(!options.printer||options.printer!==settings.printer||options.paperFormat!==settings.format))
    throw Error('save_test_printer');
   const layout=settings.format==='a4'?{}:test?{calibration:options.calibration,area:options.area}:
    savedWindowsReceiptCalibration(settings);
   const result=await printSaleReceipt(receipt,{...options,...layout,
    paperFormat:settings.format,send:job=>printer.queue(job)});
   if(result.ok)return;
   problem=result.code;
  }
 }catch(error){
  if(error.message==='save_test_printer')problem=error.message;
  // An interrupted request may already be in the Windows queue.
 }
 throw Error(receiptDeviceError(problem));
}
