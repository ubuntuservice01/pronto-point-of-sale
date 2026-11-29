import {receiptPaperFormat} from '../sale-receipt-preferences.js';

// Keep the existing key so previously configured printers keep their width.
const PAPER_KEY='pronto-pos-receipt-paper-mm';

export function thermalPaperWidth(value){
 return Number(value)===58?58:80;
}

export function savedReceiptPaperOverride(storage){
 try{
  return receiptPaperFormat((storage??globalThis.localStorage)?.getItem(PAPER_KEY));
 }catch{return '';}
}

export function saveReceiptPaperOverride(value,storage){
 const format=receiptPaperFormat(value);
 try{
  const target=storage??globalThis.localStorage;
  if(format)target?.setItem(PAPER_KEY,format);
  else target?.removeItem(PAPER_KEY);
 }catch{/* The current print still uses the selection when storage is unavailable. */}
 return format;
}

export function savedThermalPaperWidth(storage){
 return thermalPaperWidth(savedReceiptPaperOverride(storage));
}

export function saveThermalPaperWidth(value,storage){
 const width=thermalPaperWidth(value);
 saveReceiptPaperOverride(width,storage);
 return width;
}

// CSS @page accepts one or two lengths, but NOT "80mm auto" (which falls back to A4).
// Calculate the receipt height from its rendered content to avoid a blank A4-length tail.
export function thermalPageHeightMm(heightPx){
 const px=Number.isFinite(Number(heightPx))?Math.max(0,Number(heightPx)):0;
 return Math.max(60,Math.ceil(px*25.4/96+6));
}

export function thermalPageRule(width,heightMm){
 const paper=thermalPaperWidth(width);
 const height=Math.max(60,Math.ceil(Number(heightMm)||60));
 return `@page{size:${paper}mm ${height}mm;margin:0}`;
}

// Keep the content inside the printable area of common thermal rolls.
export const RECEIPT_POSITIONS=Object.freeze({left:'Esquerda',center:'Centro',right:'Direita'});

export function receiptPosition(value){
 return Object.hasOwn(RECEIPT_POSITIONS,value)?value:'center';
}

export function thermalReceiptLayout(format,position){
 const paper=thermalPaperWidth(format);
 const content=paper-10;
 const left=4+({left:0,center:1,right:2}[receiptPosition(position)]);
 return {paper,content,left};
}

export function thermalReceiptStyle(format,position){
 const {paper,content,left}=thermalReceiptLayout(format,position);
 return '--pronto-paper-width:'+paper+'mm;--pronto-content-width:'+content+'mm;--pronto-content-left:'+left+'mm';
}
