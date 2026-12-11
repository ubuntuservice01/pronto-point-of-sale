import {A4_CONTENT_WIDTH} from './pronto-document-format.js';
import {saleReference} from './sale-reference.js';
import {thermalReceiptGeometry,thermalGeometryStyle,thermalPrintableArea} from './ui/pronto-thermal-paper.js';
import {windowsReceiptPrinter} from './ui/pronto-windows-print.js';
import {esc} from './supabase-shop-core.js';
import {receiptMarkup} from './ui/pronto-sale-success.js';
import {normalizeSaleReceiptPreferences,RECEIPT_PAPER_LABELS} from './sale-receipt-preferences.js';

export function sampleSaleReceipt(shop,branch){
 return {id:'EXEMPLO',reference:saleReference('EXEMPLO','2026-01-01T08:00:00Z'),date:'01/01/2026, 10:00',shop,branch,seller:'',
  items:[{name:'Produto de exemplo',qty:2,unit:'un',unitCents:7500,lineCents:15000}],
  subtotal:15000,discount:0,total:15000,payments:[{name:'Dinheiro',cents:15000}],
  cashReceived:20000,change:5000};
}

export function receiptSettingsFromForm(form){
 const fields=new FormData(form);
 return normalizeSaleReceiptPreferences({
  paperFormat:fields.get('paper_format'),showLogo:fields.has('show_logo'),footerNote:fields.get('footer_note')
 });
}

export function renderReceiptSettingsPreview({receipt,branding,logoUrl,receiptPreferences,paperFormat,position,calibration,area}){
 const format=paperFormat||receiptPreferences.paperFormat;
 const sample=receiptMarkup(receipt,{branding,logoUrl,receiptPreferences,example:true,a4:format==='a4',scaled:format!=='a4'&&Boolean(calibration)});
 if(format==='a4')return '<div class="shop-receipt-preview shop-receipt-preview-a4" style="--pronto-paper-width:'+A4_CONTENT_WIDTH+'">'+sample+'</div>';
 const layout=thermalReceiptGeometry(format,{position,calibration,area});
 const style=Object.entries(thermalGeometryStyle(layout)).map(([key,value])=>key+':'+value).join(';');
 const measured=thermalPrintableArea(format,area);
 const leftLimit=measured?.leftMm??4,rightLimit=measured?.rightMm??4;
 const right=Math.round((layout.paper-layout.left-layout.content)*10)/10;
 const number=value=>value.toLocaleString('pt-MZ');
 return '<p class="shop-help shop-receipt-measurements">Rolo '+layout.paper+' mm · Conteúdo '+number(layout.content)+
  ' mm · Esquerda '+number(layout.left)+' mm · Direita '+number(right)+' mm</p>'+
  '<div class="shop-receipt-paper-scroll"><div class="shop-receipt-preview shop-receipt-roll" style="'+style+
  ';--pronto-printable-left:'+leftLimit+'mm;--pronto-printable-right:'+rightLimit+'mm">'+
  sample+'</div></div>';
}

export function renderSaleReceiptSettings({receiptPreferences,branding,logoUrl,businessName,branchName}){
 const desktop=windowsReceiptPrinter();
 const heading='<section class="shop-box shop-receipt-settings"><h3>Talões e impressão</h3>'+
  '<p class="shop-help">Defina o papel padrão e a informação visual dos talões do negócio. '+
  (desktop?'Guarde a impressora, o papel e a calibração deste computador para a impressão directa.':
   'Cada dispositivo pode escolher outro formato ao imprimir uma venda.')+'</p>'+
  (desktop?'<div class="shop-form" data-windows-print-settings><p data-windows-printer-status role="status"></p></div>':'');
 if(!receiptPreferences){
  return heading+'<p role="status">Não foi possível carregar a configuração. Sincronize os dados e tente novamente.</p></section>';
 }
 return heading+'<form id="shop-receipt-settings-form" class="shop-form">'+
  '<label>Formato de papel padrão<select name="paper_format">'+
  Object.entries(RECEIPT_PAPER_LABELS).map(([value,label])=>'<option value="'+value+'"'+
   (receiptPreferences.paperFormat===value?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+
  '<label class="shop-receipt-toggle"><input type="checkbox" name="show_logo"'+(receiptPreferences.showLogo?' checked':'')+'> Mostrar o logótipo no talão</label>'+
  '<label>Mensagem no rodapé do talão<textarea name="footer_note" rows="3" maxlength="250" placeholder="Usar a mensagem de Personalização">'+
   esc(receiptPreferences.footerNote)+'</textarea></label>'+
  '<div class="shop-receipt-settings-actions"><button type="button" data-shop-receipt-test>Imprimir teste</button>'+
  (desktop?'<button type="button" data-shop-receipt-test="calibration" hidden>Imprimir régua de calibração</button>':'')+
  '<button type="submit" class="shop-submit">Guardar talões</button></div>'+
  '<div id="shop-receipt-settings-preview" aria-label="Pré-visualização do talão">'+
  renderReceiptSettingsPreview({receipt:sampleSaleReceipt(businessName,branchName),branding,logoUrl,receiptPreferences})+'</div>'+
  '</form></section>';
}
