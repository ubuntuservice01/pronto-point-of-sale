const timeOptions={timeZone:'Africa/Maputo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
const dateFormat=new Intl.DateTimeFormat('pt-PT',{timeZone:timeOptions.timeZone,day:'2-digit',month:'2-digit',year:'numeric'});
const clockFormat=new Intl.DateTimeFormat('pt-PT',timeOptions);

export function shopClockMarkup(now=new Date()){
 return '<time class="shop-header-clock" data-shop-clock datetime="'+now.toISOString()+'" aria-label="Data e hora de Moçambique">'+
  '<span data-shop-clock-date>'+dateFormat.format(now)+'</span><strong data-shop-clock-time>'+clockFormat.format(now)+'</strong></time>';
}

export function updateShopClock(doc,now=new Date()){
 const date=dateFormat.format(now),time=clockFormat.format(now);
 for(const clock of doc.querySelectorAll('[data-shop-clock]')){
  const day=clock.querySelector('[data-shop-clock-date]');
  const hour=clock.querySelector('[data-shop-clock-time]');
  if(day.textContent!==date||hour.textContent!==time){
   day.textContent=date;hour.textContent=time;clock.dateTime=now.toISOString();
  }
 }
}

export function mountScreenView(doc=document,win=window){
 const refreshClock=()=>updateShopClock(doc);
 win.setInterval(refreshClock,1000);
 doc.addEventListener('visibilitychange',refreshClock);
 const bridge=win.prontoScreenView;
 const native=typeof bridge?.setFullScreen==='function'&&typeof bridge?.isFullScreen==='function';
 // The web control is only needed on installed or touch-enabled Windows terminals.
 const windows=/Win/i.test(win.navigator.userAgentData?.platform||win.navigator.platform||'');
 if(!native&&(!doc.fullscreenEnabled||!win.prontoWindowsPrint&&!(windows&&win.navigator.maxTouchPoints>0)))return;
 const button=doc.createElement('button');
 button.type='button';button.className='pronto-fullscreen-toggle';button.hidden=true;
 const icon=doc.createElement('span');
 icon.setAttribute('aria-hidden','true');button.append(icon);
 const label=doc.createElement('span');label.className='pronto-fullscreen-sr';button.append(label);
 let full=false;
 const reflect=value=>{
  full=Boolean(value);
  const title=full?'Sair do ecrã inteiro':'Abrir em ecrã inteiro';
  icon.textContent=full?'⤡':'⛶';
  label.textContent=title;button.title=title;
  button.hidden=false;
 };
 const place=()=>{
  const inline=doc.querySelector('[data-shop-fullscreen]');
  const host=inline&&!inline.closest('[inert]')?inline:doc.body;
  if(button.parentElement!==host)host.append(button);
 };
 place();
 new win.MutationObserver(place).observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['inert']});
 if(native){
  bridge.onChange?.(reflect);
  void bridge.isFullScreen().then(result=>{if(result.ok)reflect(result.fullscreen);}).catch(()=>{});
 }else{
  const actual=()=>reflect(Boolean(doc.fullscreenElement));
  actual();doc.addEventListener('fullscreenchange',actual);
 }
 button.addEventListener('click',async()=>{
  button.disabled=true;
  try{
   if(native){
    const result=await bridge.setFullScreen(!full);
    if(result.ok)reflect(result.fullscreen);
   }else if(full)await doc.exitFullscreen();
   else await doc.documentElement.requestFullscreen();
  }catch{/* Window policy can deny a fullscreen request. */}
  finally{button.disabled=false;}
 });
}
