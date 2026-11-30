import {RECEIPT_POSITIONS,receiptPosition,thermalCalibration,thermalPrintableArea} from './pronto-thermal-paper.js';
import {esc} from '../supabase-shop-core.js';
import {RECEIPT_PAPER_LABELS} from '../sale-receipt-preferences.js';

const POSITION_KEY='pronto-pos-windows-receipt-position';

export function savedWindowsReceiptPosition(){
 try{return receiptPosition(globalThis.localStorage.getItem(POSITION_KEY));}
 catch{return 'center';}
}

const profileKey=({printer,format})=>'pronto-pos-receipt-calibration:'+JSON.stringify([printer,format]);

export function savedWindowsReceiptCalibration(selection,storage){
 const legacy={position:savedWindowsReceiptPosition()};
 try{
  const saved=JSON.parse((storage??globalThis.localStorage)?.getItem(profileKey(selection))||'null');
  return {calibration:thermalCalibration(selection.format,saved?.calibration||legacy),
   area:thermalPrintableArea(selection.format,saved?.area)};
 }catch{return {calibration:thermalCalibration(selection.format,legacy),area:null};}
}

export function saveWindowsReceiptCalibration(selection,layout,storage){
 (storage??globalThis.localStorage).setItem(profileKey(selection),JSON.stringify({
  calibration:thermalCalibration(selection.format,layout.calibration),
  area:thermalPrintableArea(selection.format,layout.area)
 }));
}

const fields=[
 ['widthMm','Largura do conteúdo (mm)',30,80,0.1],
 ['marginLeft','Margem esquerda mínima (mm)',0,14,0.1],
 ['marginRight','Margem direita mínima (mm)',0,14,0.1],
 ['offsetMm','Deslocamento horizontal (mm)',-15,15,0.1],
 ['scale','Escala (%)',70,115,1]
];
const driverAreas=new WeakMap();

export function readWindowsReceiptLayout(host){
 const paper=host?.querySelector('[data-windows-printer-format]');
 if(!paper)return {};
 const printer=host.querySelector('[data-windows-printer-name]').value;
 const format=paper.value;
 const position=host.querySelector('[data-windows-printer-position]').value;
 const values=Object.fromEntries(fields.map(([name])=>[name,host.querySelector('[data-print-calibration="'+name+'"]').value]));
 return {printer,paperFormat:format,
  ...(format==='a4'?{}:{calibration:thermalCalibration(format,{position,...values}),area:driverAreas.get(host)||null})};
}

export function windowsReceiptPrinter(win=globalThis.window){
 const printer=win?.prontoWindowsPrint;
 return typeof printer?.queue==='function'&&typeof printer?.settings==='function'&&typeof printer?.save==='function'?
  printer:null;
}

export function receiptDeviceError(code){
 return {
  save_test_printer:'Guarde a impressora e o formato neste computador antes de imprimir o teste.',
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
   '<fieldset data-windows-roll-options><legend>Calibração do rolo</legend>'+
   '<label>Posição do talão<select data-windows-printer-position>'+
   Object.entries(RECEIPT_POSITIONS).map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+'</select></label>'+
   fields.map(([name,label,min,max,step])=>'<label>'+label+'<input type="number" inputmode="decimal" min="'+min+'" max="'+max+
    '" step="'+step+'" data-print-calibration="'+name+'"></label>').join('')+
   '<p class="shop-help">Um deslocamento positivo move o talão para a direita. Reduza a largura ou a escala se precisar de mais espaço para mover.</p>'+
   '<p class="shop-help" data-windows-paper-area role="status"></p></fieldset>'+
   '<button type="button" data-windows-printer-save>Guardar neste computador</button>'+
   '<p data-windows-printer-status role="status"></p>';
  const feedback=host.querySelector('[data-windows-printer-status]');
  const button=host.querySelector('[data-windows-printer-save]');
  const name=host.querySelector('[data-windows-printer-name]');
  const paper=host.querySelector('[data-windows-printer-format]');
  const position=host.querySelector('[data-windows-printer-position]');
  const roll=host.querySelector('[data-windows-roll-options]');
  const areaText=host.querySelector('[data-windows-paper-area]');
  const inputs=new Map(fields.map(([key])=>[key,host.querySelector('[data-print-calibration="'+key+'"]')]));
  let selectionVersion=0, saving=false;
  const setArea=(area,{waiting=false}={})=>{
   driverAreas.set(host,area);
   button.disabled=waiting||saving;
   areaText.textContent=waiting?'A consultar a área imprimível do Windows…':area?
    'Limites informados pelo controlador · esquerda '+area.leftMm+' mm · direita '+area.rightMm+' mm.':
    'Área imprimível estimada. Confirme as margens com o talão de calibração.';
   onLayoutChange();
  };
  const select=async()=>{
   const version=++selectionVersion;
   const selection={printer:name.value,format:paper.value};
   const layout=savedWindowsReceiptCalibration(selection);
   position.value=layout.calibration.position;
   for(const [key,input] of inputs)input.value=layout.calibration[key];
   inputs.get('widthMm').max=selection.format;
   roll.hidden=selection.format==='a4';
   const lookup=!roll.hidden&&selection.printer&&typeof printer.printableArea==='function';
   setArea(layout.area,{waiting:Boolean(lookup)});
   if(!lookup)return;
   let area=null;
   try{
    const response=await printer.printableArea(selection);
    if(response.ok)area=thermalPrintableArea(selection.format,response.area);
   }catch{/* The calibration still works using the saved or estimated bounds. */}
   if(host.isConnected&&version===selectionVersion)setArea(area||layout.area);
  };
  name.addEventListener('change',select);
  paper.addEventListener('change',select);
  roll.addEventListener('input',onLayoutChange);
  position.addEventListener('change',onLayoutChange);
  void select();
  if(settings&&!printers.some(p=>p.name===settings.printer))feedback.textContent=receiptDeviceError('printer_missing');
  button.addEventListener('click',async()=>{
   const {printer:queue,paperFormat:format,calibration,area}=readWindowsReceiptLayout(host);
   if(!queue){feedback.textContent='Seleccione a impressora térmica.';return;}
   button.disabled=true;saving=true;
   try{
    const selection={printer:queue,format};
    const saved=await printer.save(selection);
    if(!saved.ok){feedback.textContent=receiptDeviceError(saved.code);return;}
    if(calibration){
     try{saveWindowsReceiptCalibration(selection,{calibration,area});}
     catch{feedback.textContent='A impressora foi guardada. Não foi possível guardar a calibração neste computador.';return;}
    }
    feedback.textContent='Perfil de impressão guardado neste computador.';
   }catch{feedback.textContent='Não foi possível guardar a impressora neste computador.';}
   finally{button.disabled=false;saving=false;}
  });
 }catch{status.textContent='Não foi possível consultar as impressoras do Windows. Volte a abrir estas definições.';}
}
