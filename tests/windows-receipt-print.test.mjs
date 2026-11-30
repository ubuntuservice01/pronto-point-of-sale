import test from 'node:test';
import assert from 'node:assert/strict';
import native from '../desktop/local-print.cjs';
import driver from '../desktop/printable-area.cjs';
import {receiptDeviceError,windowsReceiptPrinter,saveWindowsReceiptCalibration,savedWindowsReceiptCalibration} from '../src/ui/pronto-windows-print.js';

test('the local printer validates the exact web origin, printer, paper and dimensions',()=>{
 assert.equal(native.trustedPage('https://pronto-pos-ubuntu.lovable.app/'),true);
 for(const url of ['http://pronto-pos-ubuntu.lovable.app/','https://pronto-pos-ubuntu.lovable.app.example/',
  'blob:https://pronto-pos-ubuntu.lovable.app/123','https://pronto-pos-ubuntu.lovable.app:3000/',
  'about:blank','file:///tmp/recibo'])assert.equal(native.trustedPage(url),false,url);
 assert.equal(native.formatSettings({printer:'',format:'80'}),null);
 assert.equal(native.formatSettings({printer:'Térmica',format:'100'}),null);
 assert.equal(native.receiptPrintOptions({printer:'KW-M804',format:'80'},{format:'58',heightMm:104}),null);
 assert.equal(native.receiptPrintOptions({printer:'KW-M804',format:'80'},{format:'80',heightMm:20000}),null);
 assert.deepEqual(native.receiptPrintOptions({printer:'KW-M804',format:'80'},{format:'80',heightMm:104}),
  {silent:true,deviceName:'KW-M804',pageSize:{width:80000,height:104000},copies:1,
   color:false,margins:{marginType:'none'}});
});

test('the Windows bridge requires all local print methods and gives safe retry guidance',()=>{
 assert.equal(windowsReceiptPrinter({}),null);
 assert.equal(windowsReceiptPrinter({prontoWindowsPrint:{queue(){}}}),null);
 const printer={settings(){},save(){},queue(){}};
 assert.equal(windowsReceiptPrinter({prontoWindowsPrint:printer}),printer);
 assert.match(receiptDeviceError('printer_missing'),/escolha-a novamente/);
 assert.match(receiptDeviceError('device_error'),/fila.*antes de repetir/);
});


test('Windows printable area converts the selected driver form to conservative millimetres',()=>{
 assert.deepEqual(driver.printableMargins('80',{paper:315,left:16,width:280}),{leftMm:4.1,rightMm:4.9});
 assert.equal(driver.printableMargins('58',{paper:315,left:16,width:280}),null);
 assert.equal(driver.printableMargins('80',{paper:315,left:-1,width:280}),null);
 assert.equal(driver.printableMargins('80',{paper:315,left:16,width:330}),null);
});

test('Calibration survives reopening settings and stays scoped to the printer and paper',()=>{
 const values=new Map();
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const selection={printer:'POS-80C',format:'80'};
 const layout={calibration:{position:'right',widthMm:64,marginLeft:0,marginRight:5,offsetMm:2.5,scale:95},
  area:{leftMm:1,rightMm:4}};
 saveWindowsReceiptCalibration(selection,layout,storage);
 assert.deepEqual(savedWindowsReceiptCalibration(selection,storage),layout);
 assert.deepEqual(savedWindowsReceiptCalibration({...selection,format:'58'},storage).area,null);
 assert.equal(savedWindowsReceiptCalibration({...selection,printer:'Outro'},storage).calibration.offsetMm,0);
});
