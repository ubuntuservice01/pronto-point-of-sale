export const RECEIPT_PAPER_LABELS=Object.freeze({
 '58':'Térmico 58 mm',
 '80':'Térmico 80 mm',
 a4:'A4'
});
export const DEFAULT_RECEIPT_PREFERENCES=Object.freeze({paperFormat:'80',showLogo:true,footerNote:''});

export function receiptPaperFormat(value){
 const format=String(value??'');
 return Object.hasOwn(RECEIPT_PAPER_LABELS,format)?format:'';
}

export function normalizeSaleReceiptPreferences(value={}){
 const settings=value||{};
 return {
  paperFormat:receiptPaperFormat(settings.paper_format??settings.paperFormat)||DEFAULT_RECEIPT_PREFERENCES.paperFormat,
  showLogo:(settings.show_logo??settings.showLogo)!==false,
  footerNote:String(settings.footer_note??settings.footerNote??'').trim().slice(0,250)
 };
}
