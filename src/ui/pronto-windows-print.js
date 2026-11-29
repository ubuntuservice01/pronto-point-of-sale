import {RECEIPT_POSITIONS,receiptPosition} from './pronto-thermal-paper.js';
import {esc} from '../supabase-shop-core.js';
import {RECEIPT_PAPER_LABELS} from '../sale-receipt-preferences.js';

const POSITION_KEY='pronto-pos-windows-receipt-position';

export function savedWindowsReceiptPosition(){
 try{return receiptPosition(globalThis.localStorage.getItem(POSITION_KEY));}
 catch{return 'center';}
}

export function windowsReceiptPrinter(win=globalThis.window){
 const printer=win?.prontoWindowsPrint;
 return typeof printer?.queue==='function'&&typeof printer?.settings==='function'&&typeof printer?.save==='function'?
  printer:null;
}

export function receiptDeviceError(code){
 return {
  printer_unconfigured:'Escolha a impressora em Definições → Talões e impressão neste computador.',
  printer_missing:'O Windows já não encontra a impressora guardada. Confirme a ligação e escolha-a novamente nas definições.',
  busy:'Há um recibo a ser enviado para a impressora. Aguarde e tente novamente.',
  invalid_settings:'Confirme o formato e a impressora em Definições → Talões e impressão.'
 }[code]||'O envio não foi confirmado. Confira a fila de impressão do Windows antes de repetir.';
}

export async function mountWindowsReceiptSettings(host,printer=windowsReceiptPrinter(),onLayoutChange=()=>{}){
 if(!host||!printer)return;
 const status=host.querySelector('[data-windows-printer-status]');
 try{
  const result=await printer.settings();
  if(!host.isConnected)return;
  if(!result.ok)throw Error();
  const {printers,settings}=result;
  if(!printers.length){
   status.textContent='O Windows não encontrou impressoras. Instale a térmica e volte a abrir estas definições.';
   return;
  }
  host.innerHTML='<h4>Impressão directa neste computador</h4>'+
   '<label>Impressora de recibos<select data-windows-printer-name>'+
   '<option value="">Seleccione a térmica</option>'+printers.map(p=>'<option value="'+esc(p.name)+'"'+
    (p.name===settings?.printer?' selected':'')+'>'+esc(p.label)+'</option>').join('')+'</select></label>'+
   '<label>Papel deste computador<select data-windows-printer-format>'+
   Object.entries(RECEIPT_PAPER_LABELS).map(([value,label])=>'<option value="'+esc(value)+'"'+
    (value===(settings?.format||'80')?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+
   '<label data-windows-printer-position-label>Posição do talão<select data-windows-printer-position>'+
   Object.entries(RECEIPT_POSITIONS).map(([value,label])=>'<option value="'+esc(value)+'"'+
    (value===savedWindowsReceiptPosition()?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+
   '<button type="button" data-windows-printer-save>Guardar neste computador</button>'+
   '<p data-windows-printer-status role="status"></p>';
  const feedback=host.querySelector('[data-windows-printer-status]');
  const button=host.querySelector('[data-windows-printer-save]');
  const paper=host.querySelector('[data-windows-printer-format]');
  const position=host.querySelector('[data-windows-printer-position]');
  const updateLayout=()=>{
   position.closest('label').hidden=paper.value==='a4';
   onLayoutChange();
  };
  paper.addEventListener('change',updateLayout);
  position.addEventListener('change',updateLayout);
  updateLayout();
  if(settings&&!printers.some(p=>p.name===settings.printer))feedback.textContent=receiptDeviceError('printer_missing');
  button.addEventListener('click',async()=>{
   const name=host.querySelector('[data-windows-printer-name]').value;
   const format=host.querySelector('[data-windows-printer-format]').value;
   if(!name){feedback.textContent='Seleccione a impressora térmica.';return;}
   button.disabled=true;
   try{
    const alignment=receiptPosition(position.value);
    const saved=await printer.save({printer:name,format});
    if(!saved.ok){feedback.textContent=receiptDeviceError(saved.code);return;}
    try{globalThis.localStorage.setItem(POSITION_KEY,alignment);}
    catch{feedback.textContent='A impressora foi guardada. Não foi possível guardar a posição do talão.';return;}
    feedback.textContent='Impressora, papel e posição guardados neste computador.';
   }catch{feedback.textContent='Não foi possível guardar a impressora neste computador.';}
   finally{button.disabled=false;}
  });
 }catch{status.textContent='Não foi possível consultar as impressoras do Windows. Volte a abrir estas definições.';}
}
