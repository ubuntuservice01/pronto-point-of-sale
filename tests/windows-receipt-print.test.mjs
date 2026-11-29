import test from 'node:test';
import assert from 'node:assert/strict';
import native from '../desktop/local-print.cjs';
import {receiptDeviceError,windowsReceiptPrinter} from '../src/ui/pronto-windows-print.js';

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
