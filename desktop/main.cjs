const {app,BrowserWindow,ipcMain,screen,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs/promises');
const {WEB_ORIGIN,trustedPage,formatSettings,receiptPrintOptions}=require('./local-print.cjs');
const {readPrintableArea}=require('./printable-area.cjs');
const {createCustomerDisplay}=require('./customer-display.cjs');

let window;
const customerDisplay=createCustomerDisplay({BrowserWindow,screen,
 settingsPath:()=>path.join(app.getPath('userData'),'ecra-cliente.json'),operatorWindow:()=>window});
let printInProgress=false;
let savingPrinter=false;
const settingsPath=()=>path.join(app.getPath('userData'),'impressora.json');

async function printerSettings(){
 try{return formatSettings(JSON.parse(await fs.readFile(settingsPath(),'utf8')));}
 catch(error){
  if(error instanceof SyntaxError||error.code==='ENOENT')return null;
  throw error;
 }
}

async function savePrinterSettings(value){
 const savedAt=settingsPath(),temporary=savedAt+'.tmp';
 await fs.mkdir(path.dirname(savedAt),{recursive:true});
 await fs.writeFile(temporary,JSON.stringify(value),'utf8');
 await fs.rename(temporary,savedAt);
}

function operatorHandler(channel,handler){
 ipcMain.handle(channel,async(event,value)=>{
  const contents=window?.webContents;
  if(!contents||contents!==event.sender||event.senderFrame!==contents.mainFrame||!trustedPage(event.senderFrame.url))
   return {ok:false,code:'forbidden'};
  try{return await handler(contents,value);}
  catch{return {ok:false,code:'device_error'};}
 });
}

operatorHandler('pronto-window:is-fullscreen',()=>({ok:true,fullscreen:window.isFullScreen()}));
operatorHandler('pronto-window:set-fullscreen',(_,value)=>{
 if(typeof value!=='boolean')return {ok:false,code:'invalid_settings'};
 window.setFullScreen(value);
 return {ok:true,fullscreen:window.isFullScreen()};
});

const printHandler=(channel,handler)=>operatorHandler('pronto-print:'+channel,handler);
operatorHandler('pronto-customer:settings',()=>customerDisplay.settings());
operatorHandler('pronto-customer:save',(_,value)=>customerDisplay.save(value));
operatorHandler('pronto-customer:publish',(_,value)=>customerDisplay.publish(value));
operatorHandler('pronto-customer:clear',()=>customerDisplay.clear());

printHandler('settings',async contents=>({
 ok:true,settings:await printerSettings(),
 printers:(await contents.getPrintersAsync()).map(p=>({name:p.name,label:p.displayName||p.name}))
}));

printHandler('printable-area',async(contents,value)=>{
 const selection=formatSettings(value);
 if(!selection)return {ok:false,code:'invalid_settings'};
 if(!(await contents.getPrintersAsync()).some(p=>p.name===selection.printer))return {ok:false,code:'printer_missing'};
 return {ok:true,area:await readPrintableArea(selection)};
});

printHandler('save',async(contents,value)=>{
 if(printInProgress||savingPrinter)return {ok:false,code:'busy'};
 const valid=formatSettings(value);
 if(!valid)return {ok:false,code:'invalid_settings'};
 savingPrinter=true;
 try{
  if(!(await contents.getPrintersAsync()).some(p=>p.name===valid.printer))return {ok:false,code:'printer_missing'};
  await savePrinterSettings(valid);
  return {ok:true};
 }finally{savingPrinter=false;}
});

printHandler('queue',async(contents,job)=>{
 if(printInProgress||savingPrinter)return {ok:false,code:'busy'};
 printInProgress=true;
 try{
  const settings=await printerSettings();
  if(!settings)return {ok:false,code:'printer_unconfigured'};
  const options=receiptPrintOptions(settings,job);
  if(!options)return {ok:false,code:'invalid_settings'};
  if(!(await contents.getPrintersAsync()).some(p=>p.name===settings.printer))return {ok:false,code:'printer_missing'};
  if(contents.isDestroyed()||!trustedPage(contents.getURL()))return {ok:false,code:'forbidden'};
  return await new Promise(resolve=>contents.print(options,success=>
   resolve(success?{ok:true}:{ok:false,code:'device_error'})));
 }finally{printInProgress=false;}
});

function createWindow(){
 window=new BrowserWindow({
  title:'Pronto POS',width:1280,height:850,minWidth:640,minHeight:480,autoHideMenuBar:true,fullscreen:process.platform==='win32',
  icon:path.join(__dirname,'icon.ico'),
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}
 });
 window.webContents.on('will-navigate',event=>{if(!trustedPage(event.url))event.preventDefault();});
 window.webContents.on('will-redirect',event=>{
  if(event.isMainFrame&&!trustedPage(event.url))event.preventDefault();
 });
 window.webContents.setWindowOpenHandler(({url})=>{
  // Existing report and document previews write their HTML to an empty window.
  if(url==='about:blank')return {action:'allow',overrideBrowserWindowOptions:{
   webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:undefined}
  }};
  if(trustedPage(url)||url.startsWith('https://wa.me/'))void shell.openExternal(url).catch(()=>{});
  return {action:'deny'};
 });
 const fullscreenChanged=()=>window.webContents.send('pronto-window:fullscreen-changed',window.isFullScreen());
 window.on('enter-full-screen',fullscreenChanged);
 window.on('leave-full-screen',fullscreenChanged);
 window.webContents.on('before-input-event',(event,input)=>{
  if(input.type==='keyDown'&&input.key==='F11'&&!input.isAutoRepeat){
   event.preventDefault();window.setFullScreen(!window.isFullScreen());
  }
 });
 window.on('move',customerDisplay.place);
 window.on('resize',customerDisplay.place);
 window.webContents.on('did-start-navigation',details=>{
  if(details.isMainFrame&&!details.isSameDocument)customerDisplay.clear();
 });
 window.webContents.on('render-process-gone',customerDisplay.clear);
 window.on('closed',()=>{window=null;customerDisplay.close();});
 window.loadURL(WEB_ORIGIN).catch(()=>{});
}

if(app.requestSingleInstanceLock()){
 app.on('second-instance',()=>{
  if(window?.isMinimized())window.restore();
  window?.focus();
 });
 app.whenReady().then(()=>{createWindow();return customerDisplay.start();});
 app.on('window-all-closed',()=>app.quit());
}else app.quit();
