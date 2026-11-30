const {contextBridge,ipcRenderer}=require('electron');

if(process.isMainFrame){
 contextBridge.exposeInMainWorld('prontoWindowsPrint',{
  settings:()=>ipcRenderer.invoke('pronto-print:settings'),
  printableArea:selection=>ipcRenderer.invoke('pronto-print:printable-area',selection),
  save:options=>ipcRenderer.invoke('pronto-print:save',options),
  queue:job=>ipcRenderer.invoke('pronto-print:queue',job)
 });
}
