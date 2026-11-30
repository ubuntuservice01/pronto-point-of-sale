const {contextBridge,ipcRenderer}=require('electron');

if(process.isMainFrame){
 contextBridge.exposeInMainWorld('prontoWindowsPrint',{
  settings:()=>ipcRenderer.invoke('pronto-print:settings'),
  printableArea:selection=>ipcRenderer.invoke('pronto-print:printable-area',selection),
  save:options=>ipcRenderer.invoke('pronto-print:save',options),
  queue:job=>ipcRenderer.invoke('pronto-print:queue',job)
 });
 contextBridge.exposeInMainWorld('prontoCustomerDisplay',{
  settings:()=>ipcRenderer.invoke('pronto-customer:settings'),
  save:monitor=>ipcRenderer.invoke('pronto-customer:save',monitor),
  publish:state=>ipcRenderer.invoke('pronto-customer:publish',state),
  clear:()=>ipcRenderer.invoke('pronto-customer:clear')
 });
}
