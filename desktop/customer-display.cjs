const path=require('node:path');
const fs=require('node:fs/promises');

const standby={name:'Pronto POS',logo:'',phase:'idle',items:[],total:0,discount:0,received:null,change:null};
const cleanText=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const money=value=>Number.isSafeInteger(value)&&value>=0&&value<=999999999999?value:null;
function publicLogo(value){
 try{
  const url=new URL(value);
  if(url.origin==='https://xgtpvszwzvkwysrswkek.supabase.co'&&
    /^\/storage\/v1\/object\/(sign|public)\/pronto-document-logos\//.test(url.pathname))return url.href;
 }catch{/* Use the brand name if the image is unavailable. */}
 return '';
}
function normalizeDisplayState(value){
 const phase=['idle','cart','paid','credit'].includes(value?.phase)?value.phase:'idle';
 return {phase,name:cleanText(value?.name,80)||'Pronto POS',logo:publicLogo(value?.logo),
  items:phase==='cart'&&Array.isArray(value.items)?value.items.slice(0,100).flatMap(item=>{
   const name=cleanText(item?.name,120),quantity=item?.quantity,total=money(item?.total),unit=money(item?.unit);
   return name&&Number.isFinite(quantity)&&quantity>0&&quantity<=1000000&&total!==null&&unit!==null?
    [{name,quantity,total,unit}]:[];
  }):[],
  total:phase==='idle'?0:money(value.total)??0,discount:phase==='cart'?money(value.discount)??0:0,
  received:phase==='cart'||phase==='paid'?money(value.received):null,
  change:phase==='cart'||phase==='paid'?money(value.change):null};
}
function createCustomerDisplay({BrowserWindow,screen,settingsPath,operatorWindow}){
 let target=null,customer=null,state=standby,loaded=false,timer,writing=false;
 let advertising={photos:[],message:''}, sentAdvertising=null;
 const validPhotos=photos=>Array.isArray(photos)&&photos.length<=6&&photos.every(photo=>
  typeof photo==='string'&&photo.length<=2000000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo));
 const available=()=>{
  const all=screen.getAllDisplays();
  const operator=operatorWindow();
  const occupied=operator&&!operator.isDestroyed()?screen.getDisplayMatching(operator.getBounds()).id:screen.getPrimaryDisplay().id;
  return all.filter(display=>display.id!==occupied);
 };
 const send=()=>{
  if(!loaded||!customer||customer.isDestroyed())return;
  const changed=state.phase==='idle'&&sentAdvertising!==advertising;
  customer.webContents.send('pronto-customer:state',changed?{...state,advertising}:state);
  if(changed)sentAdvertising=advertising;
 };
 const place=()=>{
  const display=available().find(item=>item.id===target);
  if(!display){customer?.destroy();return;}
  if(customer&&!customer.isDestroyed()){customer.setBounds(display.bounds);return;}
  const win=new BrowserWindow({...display.bounds,show:false,frame:false,focusable:false,resizable:false,
   skipTaskbar:true,alwaysOnTop:true,backgroundColor:'#071f1b',
   webPreferences:{preload:path.join(__dirname,'customer-display-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  customer=win;sentAdvertising=null;loaded=false;
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('did-finish-load',()=>{if(customer===win){loaded=true;send();win.showInactive();}});
  win.on('closed',()=>{if(customer===win){customer=null;loaded=false;}});
  win.loadFile(path.join(__dirname,'customer-display.html')).catch(()=>{if(!win.isDestroyed())win.destroy();});
 };
 const publish=value=>{
  clearTimeout(timer);
  state=normalizeDisplayState(value);
  send();
  if(['paid','credit'].includes(state.phase)){
   timer=setTimeout(()=>publish({phase:'idle',name:state.name,logo:state.logo}),8000);
  }
  return {ok:true};
 };
 const start=async()=>{
  for(const event of ['display-added','display-removed','display-metrics-changed'])screen.on(event,place);
  try{
   const saved=JSON.parse(await fs.readFile(settingsPath(),'utf8'));
   if(validPhotos(saved.advertising?.photos))advertising={photos:saved.advertising.photos,message:cleanText(saved.advertising.message,200)};
   if(Number.isSafeInteger(saved.target))target=saved.target;
  }catch{/* A new installation starts with the display disabled. */}
  place();
 };
 const settings=()=>({ok:true,target,advertising:{count:advertising.photos.length,message:advertising.message},displays:available().map(display=>({id:display.id,
  label:cleanText(display.label,80),width:display.bounds.width,height:display.bounds.height}))});
 const save=async options=>{
  const editing=options!==null&&typeof options==='object';
  const value=editing?options.target:options;
  if(editing&&((options.photos!==undefined&&!validPhotos(options.photos))||typeof options.message!=='string'))
   return {ok:false,code:'invalid_settings'};
  const next=editing?{photos:options.photos??advertising.photos,message:cleanText(options.message,200)}:advertising;
  if(value!==null&&(!Number.isSafeInteger(value)||!available().some(item=>item.id===value)))
   return {ok:false,code:'display_missing'};
  if(writing)return {ok:false,code:'busy'};
  writing=true;
  try{
   const savedAt=settingsPath(),temporary=savedAt+'.tmp';
   await fs.mkdir(path.dirname(savedAt),{recursive:true});
   await fs.writeFile(temporary,JSON.stringify({target:value,advertising:next}),'utf8');
   await fs.rename(temporary,savedAt);
   target=value;advertising=next;place();send();
   return {ok:true};
  }finally{writing=false;}
 };
 return {start,place,settings,save,publish,clear:()=>publish(null),close(){clearTimeout(timer);customer?.destroy();}};
}
module.exports={createCustomerDisplay,normalizeDisplayState};
