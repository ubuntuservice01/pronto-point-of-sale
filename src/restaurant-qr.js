// Permanent public table addresses. Session credentials never enter a QR or URL.
// Reuses the locally pinned @zxing/browser 0.2.1 bundle and its MIT licence.
export const RESTAURANT_QR_PUBLIC_ORIGIN='https://pronto-pos-ubuntu.lovable.app';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let encoderPromise=null;

export function restaurantQrUrl(slug,origin=RESTAURANT_QR_PUBLIC_ORIGIN){
 if(!uuid.test(String(slug||'')))throw Error('restaurant_qr_invalid');
 let base;try{base=new URL(origin);}catch{throw Error('restaurant_qr_origin_invalid');}
 const host=base.hostname.toLowerCase();
 if(base.protocol!=='https:'||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash||
  !host.includes('.')||host.endsWith('.')||host.includes(':')||/^\d+(?:\.\d+){3}$/.test(host)||
  /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(host)||
  /(?:^|\.)example\.(?:com|net|org)$/.test(host))throw Error('restaurant_qr_origin_invalid');
 // The published static host serves explicit files, without directory indexes.
 return new URL('/mesa/index.html?mesa='+String(slug).toLowerCase(),base.origin).href;
}

function validateQrUrl(value){
 let parsed;try{parsed=new URL(value);}catch{throw Error('restaurant_qr_invalid');}
 const clean=restaurantQrUrl(parsed.searchParams.get('mesa'),parsed.origin);
 if(clean!==value)throw Error('restaurant_qr_invalid');
 return clean;
}

export function loadQrEncoder(doc=globalThis.document){
 if(globalThis.ZXingBrowser?.BrowserQRCodeSvgWriter)return Promise.resolve(globalThis.ZXingBrowser);
 if(encoderPromise)return encoderPromise;
 encoderPromise=new Promise((resolve,reject)=>{
  if(!doc?.head){reject(Error('restaurant_qr_encoder_unavailable'));return;}
  const script=doc.createElement('script');
  let settled=false;
  const finish=error=>{
   if(settled)return;settled=true;clearTimeout(timeout);
   script.onload=null;script.onerror=null;
   if(error){script.remove();reject(error);}else resolve(globalThis.ZXingBrowser);
  };
  const timeout=setTimeout(()=>finish(Error('restaurant_qr_encoder_unavailable')),15000);
  script.src='/vendor/zxing-browser.min.js';script.async=true;
  script.onload=()=>finish(globalThis.ZXingBrowser?.BrowserQRCodeSvgWriter?null:Error('restaurant_qr_encoder_invalid'));
  script.onerror=()=>finish(Error('restaurant_qr_encoder_unavailable'));
  doc.head.append(script);
 }).catch(error=>{encoderPromise=null;throw error;});
 return encoderPromise;
}

export async function createRestaurantQrSvg(url,{size=768}={}){
 validateQrUrl(url);
 if(!Number.isInteger(size)||size<128||size>2048)throw Error('restaurant_qr_size_invalid');
 const library=await loadQrEncoder();
 // EncodeHintType.ERROR_CORRECTION=0 and MARGIN=6 in the pinned local bundle.
 // Keep four complete white modules on every side and medium error correction.
 const svg=new library.BrowserQRCodeSvgWriter().write(url,size,size,new Map([[0,'M'],[6,4]]));
 const background=svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg','rect');
 background.setAttribute('width',String(size));background.setAttribute('height',String(size));
 background.setAttribute('fill','#ffffff');svg.prepend(background);
 svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
 svg.setAttribute('role','img');svg.setAttribute('aria-label','Código QR da mesa');
 svg.setAttribute('shape-rendering','crispEdges');
 return svg;
}

function printableTable(table){
 if(!table||table.active!==true||!uuid.test(String(table.slug||'')))throw Error('restaurant_qr_not_active');
 return {table_id:String(table.table_id||''),table_name:String(table.table_name||'Mesa').slice(0,120),slug:table.slug,active:true};
}
const label=(value,fallback,max=160)=>String(value||fallback).replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,max);

function canvasText(context,text,y,{size=48,maxWidth=1220,lines=2,lineHeight=size*1.2,weight='600'}={}){
 context.font=weight+' '+size+'px Arial, sans-serif';context.textAlign='center';context.fillStyle='#192523';
 const words=String(text).split(/\s+/),rows=[];let row='';
 for(const word of words){
  const next=row?row+' '+word:word;
  if(context.measureText(next).width>maxWidth&&row){rows.push(row);row=word;}else row=next;
 }
 if(row)rows.push(row);
 rows.slice(0,lines).forEach((text,index)=>{
  if(index===lines-1&&rows.length>lines)text+='…';
  while(context.measureText(text).width>maxWidth&&text.length>1)text=text.slice(0,-2)+'…';
  context.fillText(text,700,y+index*lineHeight);
 });
}

export async function createRestaurantQrPngBlob({table,businessName,branchName,origin=RESTAURANT_QR_PUBLIC_ORIGIN}){
 const entry=printableTable(table),url=restaurantQrUrl(entry.slug,origin),svg=await createRestaurantQrSvg(url,{size:1152});
 const canvas=document.createElement('canvas');canvas.width=1400;canvas.height=1800;
 const context=canvas.getContext('2d');if(!context)throw Error('restaurant_qr_canvas_unavailable');
 context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.imageSmoothingEnabled=false;
 canvasText(context,label(businessName,'Restaurante'),100,{size:54,lines:2});
 canvasText(context,label(branchName,''),235,{size:30,lines:1,weight:'400'});
 canvasText(context,entry.table_name,335,{size:66,lines:1});
 for(const rect of svg.querySelectorAll('rect')){
  context.fillStyle=rect.getAttribute('fill');
  context.fillRect(124+Number(rect.getAttribute('x')||0),415+Number(rect.getAttribute('y')||0),Number(rect.getAttribute('width')),Number(rect.getAttribute('height')));
 }
 canvasText(context,'Leia o QR para consultar a ementa',1650,{size:36,lines:1});
 canvasText(context,'O acesso é autorizado presencialmente no balcão.',1710,{size:27,lines:1,weight:'400'});
 canvasText(context,new URL(url).hostname,1760,{size:25,lines:1,weight:'400'});
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('restaurant_qr_png_failed')),'image/png'));
}

export async function downloadRestaurantQrPng(options){
 const table=printableTable(options.table),blob=await createRestaurantQrPngBlob({...options,table});
 if(options.isCurrent&&!options.isCurrent())throw Error('restaurant_qr_scope_changed');
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 const name=table.table_name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'mesa';
 a.download='qr-'+name+'-'+table.slug.slice(0,8)+'.png';a.href=url;a.hidden=true;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 return {name:a.download,size:blob.size};
}

const printStyles=`@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{margin:0;background:#f4f5f5;color:#192523;font:14px Arial,sans-serif}.qr-print-toolbar{padding:18px;position:sticky;top:0;background:#fff;border-bottom:1px solid #ccd8d1;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.qr-print-toolbar button{font:inherit;padding:12px 16px;min-height:44px;border:1px solid #506b5d;border-radius:6px;background:#fff;color:#192523;cursor:pointer}.qr-print-toolbar button:first-child{background:#006c55;color:#fff}.qr-print-toolbar p{margin:0;flex:1}.qr-print-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8mm;width:186mm;margin:12mm auto}.qr-print-card{border:1px dashed #9eb3a6;border-radius:2mm;background:#fff;min-width:0;min-height:124mm;padding:7mm 5mm;text-align:center;break-inside:avoid;page-break-inside:avoid}.qr-print-card h1{font-size:14pt;line-height:1.15;margin:0;min-height:7mm;overflow-wrap:anywhere}.qr-print-branch{font-size:10pt;color:#42564e;line-height:1.2;margin:2mm 0;overflow-wrap:anywhere}.qr-print-card h2{font-size:21pt;line-height:1.1;color:#005542;margin:3mm 0;overflow-wrap:anywhere}.qr-print-card svg{display:block;width:62mm;height:62mm;max-width:100%;margin:0 auto;background:#fff}.qr-print-caption{font-size:11pt;font-weight:600;line-height:1.3;margin:3mm 0 1mm}.qr-print-note{font-size:8pt;line-height:1.3;margin:0}.qr-print-domain{border-top:1px solid #bdcbc4;padding-top:2mm;color:#42564e;font-size:9pt;overflow-wrap:anywhere;margin-top:3mm}@media print{body{background:#fff}.qr-print-toolbar{display:none}.qr-print-grid{margin:0;width:100%}}@media screen and (max-width:760px){.qr-print-grid{width:calc(100% - 32px);grid-template-columns:minmax(0,1fr);margin:16px}}`;

export async function printRestaurantQrs({tables,businessName,branchName,origin=RESTAURANT_QR_PUBLIC_ORIGIN,isCurrent,autoPrint=true}){
 if(!Array.isArray(tables)||!tables.length||tables.length>500)throw Error('restaurant_qr_selection_invalid');
 const entries=tables.map(printableTable);
 if(new Set(entries.map(table=>table.slug)).size!==entries.length)throw Error('restaurant_qr_selection_invalid');
 entries.forEach(table=>restaurantQrUrl(table.slug,origin));
 // Open inside the original click, before awaiting the local encoder.
 const win=window.open('','_blank');if(!win)throw Error('restaurant_qr_popup_blocked');
 win.opener=null;
 try{
  const doc=win.document;
  doc.open();doc.write('<!doctype html><html lang="pt-MZ"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Códigos QR das mesas</title></head><body></body></html>');doc.close();
  const style=doc.createElement('style');style.textContent=printStyles;doc.head.append(style);
  const toolbar=doc.createElement('header');toolbar.className='qr-print-toolbar';
  const print=doc.createElement('button');print.type='button';print.textContent='Imprimir / Guardar PDF';print.disabled=true;
  print.addEventListener('click',()=>win.print());
  const close=doc.createElement('button');close.type='button';close.textContent='Fechar';close.addEventListener('click',()=>win.close());
  const info=doc.createElement('p');info.textContent='A preparar os códigos QR…';toolbar.append(print,close,info);doc.body.append(toolbar);
  const grid=doc.createElement('main');grid.className='qr-print-grid';doc.body.append(grid);
  for(const table of entries){
   if(win.closed||(isCurrent&&!isCurrent()))throw Error('restaurant_qr_scope_changed');
   const svg=await createRestaurantQrSvg(restaurantQrUrl(table.slug,origin));
   if(win.closed||(isCurrent&&!isCurrent()))throw Error('restaurant_qr_scope_changed');
   const card=doc.createElement('article');card.className='qr-print-card';
   const add=(tag,className,text)=>{const element=doc.createElement(tag);element.className=className;element.textContent=text;card.append(element);};
   add('h1','',label(businessName,'Restaurante',120));
   if(branchName)add('p','qr-print-branch',label(branchName,''));
   add('h2','',table.table_name);card.append(doc.importNode(svg,true));
   add('p','qr-print-caption','Leia o QR para consultar a ementa');
   add('p','qr-print-note','O acesso é autorizado presencialmente no balcão.');
   add('p','qr-print-domain',new URL(origin).hostname);grid.append(card);
  }
  print.disabled=false;
  info.textContent=entries.length+' mesa(s). No diálogo de impressão, escolha A4 e «Guardar como PDF» para descarregar o ficheiro.';
  win.focus();if(autoPrint)win.print();
  return {window:win,count:entries.length};
 }catch(error){if(!win.closed)win.close();throw error;}
}
