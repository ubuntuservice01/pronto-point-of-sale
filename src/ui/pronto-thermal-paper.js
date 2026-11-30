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

const limit=(value,min,max)=>Math.min(max,Math.max(min,value));
const tenth=value=>Math.round(value*10)/10;
const mm=(value,fallback,min,max)=>value!=null&&String(value).trim()!==''&&Number.isFinite(Number(value))?
 tenth(limit(Number(value),min,max)):fallback;

export function thermalCalibration(format,value={}){
 const paper=thermalPaperWidth(format);
 return {
  position:receiptPosition(value.position),widthMm:mm(value.widthMm,paper-10,30,paper),
  marginLeft:mm(value.marginLeft,0,0,14),marginRight:mm(value.marginRight,0,0,14),
  offsetMm:mm(value.offsetMm,0,-15,15),scale:mm(value.scale,100,70,115)
 };
}

export function thermalPrintableArea(format,area){
 const paper=thermalPaperWidth(format);
 if(area&&Number.isFinite(area.leftMm)&&Number.isFinite(area.rightMm)&&
  area.leftMm>=0&&area.rightMm>=0&&area.leftMm+area.rightMm<=paper-30)return area;
 return null;
}

export function calibratedThermalLayout(format,calibration,area){
 const paper=thermalPaperWidth(format);
 const profile=thermalCalibration(format,calibration);
 const printable=thermalPrintableArea(format,area)||{leftMm:4,rightMm:4};
 const start=Math.max(printable.leftMm,profile.marginLeft);
 const end=paper-Math.max(printable.rightMm,profile.marginRight);
 const available=Math.max(1,end-start);
 const content=tenth(Math.min(available,profile.widthMm*profile.scale/100));
 const anchor={left:0,center:0.5,right:1}[profile.position];
 const left=tenth(limit(start+(available-content)*anchor+profile.offsetMm,start,end-content));
 return {paper,content,left,right:tenth(paper-left-content),scale:profile.scale/100};
}

export function thermalCalibrationMarks(paper,width){
 const length=Math.floor((width-1)/10)*10;
 const ticks=Array.from({length:length+1},(_,i)=>
  '<i class="'+(i%10===0?'major':i%5===0?'half':'minor')+'" style="left:'+i+'mm">'+(i%10===0?'<span>'+i+'</span>':'')+'</i>').join('');
 return '<div class="pronto-calibration-frame"><strong>Calibração · '+thermalPaperWidth(paper)+' mm</strong>'+
  '<p>Meça do bordo do papel até cada linha lateral.</p>'+
  '<div class="pronto-calibration-ruler">'+ticks+'</div></div>';
}

export function thermalReceiptGeometry(format,{position,calibration,area}={}){
 return calibration?calibratedThermalLayout(format,calibration,area):thermalReceiptLayout(format,position);
}
export function thermalGeometryStyle(layout){
 const {paper,content,left,scale=1}=layout;
 return {'--pronto-paper-width':paper+'mm','--pronto-content-width':content+'mm',
  '--pronto-content-left':left+'mm','--pronto-content-scale':String(scale)};
}
