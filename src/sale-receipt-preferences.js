export const RECEIPT_PAPER_LABELS=Object.freeze({
 '58':'Térmico 58 mm',
 '80':'Térmico 80 mm',
 a4:'A4'
});
export const RECEIPT_THERMAL_LAYOUTS=Object.freeze({standard:'Padrão',retail:'Supermercado'});
export const DEFAULT_RECEIPT_PREFERENCES=Object.freeze({paperFormat:'80',layout:'standard',showLogo:true,footerNote:''});

export function receiptPaperFormat(value){
 const format=String(value??'');
 return Object.hasOwn(RECEIPT_PAPER_LABELS,format)?format:'';
}

export function normalizeSaleReceiptPreferences(value={}){
 const settings=value||{};
 const layout=settings.thermal_layout??settings.layout;
 return {
  layout:typeof layout==='string'&&Object.hasOwn(RECEIPT_THERMAL_LAYOUTS,layout)?layout:DEFAULT_RECEIPT_PREFERENCES.layout,
  paperFormat:receiptPaperFormat(settings.paper_format??settings.paperFormat)||DEFAULT_RECEIPT_PREFERENCES.paperFormat,
  showLogo:(settings.show_logo??settings.showLogo)!==false,
  footerNote:String(settings.footer_note??settings.footerNote??'').trim().slice(0,250)
 };
}
