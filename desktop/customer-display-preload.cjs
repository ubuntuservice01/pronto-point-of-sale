const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('customerScreen',{
 onState:listener=>{ipcRenderer.on('pronto-customer:state',(_,state)=>listener(state));}
});
