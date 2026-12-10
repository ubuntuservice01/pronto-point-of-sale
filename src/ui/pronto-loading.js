// Pronto POS loading experience. Never reports 100% before the requested operation finishes.
// Steps are indicative only: the timer estimates progress, so no step shows a check until finish().
let current=null;
const escaping=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const STEPS={
 shop:['Conta e acesso','Produtos','Inventário','Caixa','Ambiente de trabalho'],
 admin:['Conta e acesso','Lojas e licenças','Indicadores','Equipas e permissões','Ambiente de trabalho']
};
const ARTWORK='<svg viewBox="0 0 520 440" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">'+
 '<defs>'+
 '<linearGradient id="plg-marble" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset=".55" stop-color="#f1ebdf"/><stop offset="1" stop-color="#ddd3c1"/></linearGradient>'+
 '<linearGradient id="plg-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d5f4b"/><stop offset=".6" stop-color="#063c30"/><stop offset="1" stop-color="#021f19"/></linearGradient>'+
 '<linearGradient id="plg-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#03271f"/><stop offset="1" stop-color="#0a4c3c"/></linearGradient>'+
 '<linearGradient id="plg-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3d79a"/><stop offset=".5" stop-color="#d7ad61"/><stop offset="1" stop-color="#9c7334"/></linearGradient>'+
 '<linearGradient id="plg-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".82"/><stop offset="1" stop-color="#e6f5ee" stop-opacity=".55"/></linearGradient>'+
 '<linearGradient id="plg-screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfffd"/><stop offset="1" stop-color="#e8f3ee"/></linearGradient>'+
 '<radialGradient id="plg-shadow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#062c23" stop-opacity=".42"/><stop offset="1" stop-color="#062c23" stop-opacity="0"/></radialGradient>'+
 '<filter id="plg-soft" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#0b3d30" flood-opacity=".18"/></filter>'+
 '</defs>'+
 '<path class="pronto-load-arc" d="M58 300 A210 210 0 0 1 470 170" fill="none" stroke="url(#plg-gold)" stroke-width="1.6" opacity=".75"/>'+
 '<circle cx="470" cy="170" r="3.5" fill="#d7ad61"/>'+
 // floating glass panels
 '<g class="pronto-load-float pronto-load-float-a" filter="url(#plg-soft)"><rect x="30" y="60" width="126" height="92" rx="16" fill="url(#plg-glass)" stroke="#ffffff" stroke-opacity=".9"/>'+
 '<path d="M58 92 h40 l6 14 h-52z" fill="#0b6b54"/><rect x="60" y="106" width="36" height="24" rx="3" fill="#d9eee4"/><rect x="72" y="114" width="12" height="16" fill="#0b6b54"/>'+
 '<circle cx="124" cy="112" r="15" fill="#0b7a5f"/><path d="M117 112 l5 5 l9 -10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>'+
 '<g class="pronto-load-float pronto-load-float-b" filter="url(#plg-soft)"><rect x="330" y="28" width="164" height="112" rx="16" fill="url(#plg-glass)" stroke="#ffffff" stroke-opacity=".9"/>'+
 '<rect x="352" y="100" width="14" height="22" rx="3" fill="#8fd3b5"/><rect x="374" y="88" width="14" height="34" rx="3" fill="#3fae86"/><rect x="396" y="74" width="14" height="48" rx="3" fill="#0f8a68"/><rect x="418" y="62" width="14" height="60" rx="3" fill="#0b6b54"/><rect x="440" y="50" width="14" height="72" rx="3" fill="#075240"/>'+
 '<path d="M350 92 C380 86 400 70 420 60 S455 42 474 40" fill="none" stroke="url(#plg-gold)" stroke-width="3" stroke-linecap="round"/><circle cx="474" cy="40" r="4" fill="#d7ad61"/></g>'+
 '<g class="pronto-load-float pronto-load-float-c" filter="url(#plg-soft)"><rect x="412" y="168" width="92" height="132" rx="16" fill="url(#plg-glass)" stroke="#ffffff" stroke-opacity=".9"/>'+
 '<rect x="428" y="184" width="26" height="26" rx="7" fill="#e3f3eb"/><path d="M434 200 h14 l-2 -8 h-10z" fill="#0f8a68"/>'+
 '<rect x="462" y="184" width="26" height="26" rx="7" fill="#e3f3eb"/><circle cx="475" cy="197" r="7" fill="#d7ad61"/>'+
 '<rect x="428" y="218" width="26" height="26" rx="7" fill="#e3f3eb"/><rect x="434" y="225" width="14" height="12" rx="2" fill="#3fae86"/>'+
 '<rect x="462" y="218" width="26" height="26" rx="7" fill="#e3f3eb"/><path d="M468 231 h14 M475 224 v14" stroke="#0b6b54" stroke-width="3" stroke-linecap="round"/>'+
 '<rect x="428" y="256" width="60" height="28" rx="8" fill="#0b6b54"/><rect x="436" y="265" width="18" height="10" rx="2" fill="#d7ad61"/><path d="M462 270 h18" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/></g>'+
 // marble base
 '<ellipse cx="262" cy="384" rx="214" ry="40" fill="url(#plg-shadow)"/>'+
 '<ellipse cx="258" cy="362" rx="198" ry="44" fill="#cfc4ae"/>'+
 '<path d="M60 350 v12 a198 44 0 0 0 396 0 v-12z" fill="url(#plg-marble)"/>'+
 '<ellipse cx="258" cy="350" rx="198" ry="44" fill="url(#plg-marble)" stroke="url(#plg-gold)" stroke-width="2"/>'+
 '<path d="M110 340 q60 -14 120 6 t130 -4 M150 362 q70 10 140 -8" fill="none" stroke="#cfc5b3" stroke-width="1.4" opacity=".8"/>'+
 '<ellipse cx="236" cy="352" rx="120" ry="18" fill="#0b2e25" opacity=".18"/>'+
 // terminal stand
 '<path d="M196 350 l18 -64 h44 l18 64z" fill="url(#plg-side)"/><ellipse cx="236" cy="350" rx="56" ry="11" fill="#052a21"/><ellipse cx="236" cy="347" rx="52" ry="9" fill="url(#plg-body)"/><path d="M186 347 a52 9 0 0 0 100 0" fill="none" stroke="url(#plg-gold)" stroke-width="1.4"/>'+
 // terminal screen (perspective)
 '<g class="pronto-load-terminal"><path d="M118 116 L338 132 L330 300 L126 288 Z" fill="url(#plg-side)"/>'+
 '<path d="M110 110 L332 126 L324 294 L118 282 Z" fill="url(#plg-body)" stroke="url(#plg-gold)" stroke-width="2"/>'+
 '<path d="M124 124 L318 138 L311 280 L131 269 Z" fill="url(#plg-screen)"/>'+
 '<path d="M124 124 L318 138 L317 156 L124 143 Z" fill="#0b6b54"/><circle cx="137" cy="134" r="4" fill="#d7ad61"/><path d="M146 134 l40 3" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".9"/>'+
 '<g fill="#ffffff" stroke="#d3e7dc"><path d="M134 154 l40 3 -1 34 -40 -3z"/><path d="M180 157 l40 3 -1 34 -40 -3z"/><path d="M226 160 l40 3 -1 34 -40 -3z"/>'+
 '<path d="M133 196 l40 3 -1 34 -40 -3z"/><path d="M179 199 l40 3 -1 34 -40 -3z"/><path d="M225 202 l40 3 -1 34 -40 -3z"/></g>'+
 '<g fill="#3fae86"><circle cx="153" cy="170" r="7"/><rect x="192" y="166" width="14" height="12" rx="2" fill="#d7ad61"/><circle cx="245" cy="176" r="7" fill="#0f8a68"/><rect x="146" y="208" width="13" height="14" rx="3" fill="#8fd3b5"/><circle cx="198" cy="216" r="7" fill="#d7ad61"/><rect x="238" y="212" width="14" height="13" rx="2"/></g>'+
 '<path d="M274 162 l38 3 -5 106 -38 -3z" fill="#f2f8f5" stroke="#d3e7dc"/>'+
 '<g stroke="#9fbfb0" stroke-width="2.4" stroke-linecap="round"><path d="M280 178 l24 2"/><path d="M279 192 l20 1.5"/><path d="M278 206 l24 2"/><path d="M277 220 l18 1.4"/></g>'+
 '<path d="M275 246 l30 2.3 -1 16 -30 -2.3z" fill="#0b7a5f"/>'+
 '<path d="M110 110 L332 126 L330 140 L110 124 Z" fill="#ffffff" opacity=".06"/></g>'+
 // thermal printer
 '<g class="pronto-load-printer"><path d="M330 300 l84 6 l-2 48 l-84 -6z" fill="url(#plg-side)"/>'+
 '<path d="M326 296 l92 6 l12 -20 l-92 -6z" fill="#0d5f4b"/><path d="M326 296 l92 6 l-1 46 l-92 -6z" fill="url(#plg-body)" stroke="url(#plg-gold)" stroke-width="1.4"/>'+
 '<path d="M418 302 l12 -20 l-1 44 l-12 22z" fill="#04291f"/>'+
 '<path class="pronto-load-paper" d="M350 286 l50 3.4 l4 -66 l-50 -3.4z" fill="#ffffff" stroke="#e2e8e4"/>'+
 '<g stroke="#b9cfc4" stroke-width="2" stroke-linecap="round"><path d="M360 236 l32 2"/><path d="M359 248 l26 1.6"/><path d="M358 260 l32 2"/><path d="M357 272 l20 1.3"/></g>'+
 '<circle cx="404" cy="324" r="4" fill="#d7ad61"/><path d="M340 318 l40 2.6" stroke="#2c7a63" stroke-width="3" stroke-linecap="round"/></g>'+
 '</svg>';
export function startProntoLoading({title='A preparar a sua loja',mode='shop'}={}){
 if(typeof document==='undefined'||!document.body)return {finish:async()=>{},cancel:()=>{},setTitle:()=>{}};
 if(current?.node.isConnected)return current.api;
 const steps=STEPS[mode]||STEPS.shop;
 const subtitle=mode==='admin'?'Estamos a organizar o seu painel para começar com segurança e eficiência.':'Estamos a organizar o seu espaço para começar com segurança e eficiência.';
 const node=document.createElement('div');
 node.className='pronto-load-overlay';node.dataset.mode=mode;
 node.setAttribute('role','status');node.setAttribute('aria-label',title);
 node.innerHTML='<div class="pronto-load-backdrop" aria-hidden="true"><span class="pronto-load-wave pronto-load-wave-a"></span><span class="pronto-load-wave pronto-load-wave-b"></span><span class="pronto-load-wave pronto-load-wave-c"></span><span class="pronto-load-filet pronto-load-filet-a"></span><span class="pronto-load-filet pronto-load-filet-b"></span></div>'+
  '<div class="pronto-load-panel">'+
  '<header class="pronto-load-brand"><img src="/icon.svg" width="40" height="40" alt=""><strong>Pronto POS</strong><span class="pronto-load-sep" aria-hidden="true"></span><span class="pronto-load-tagline">Menos complicações, mais negócio.</span></header>'+
  '<div class="pronto-load-columns"><div class="pronto-load-copy">'+
  '<h1 class="pronto-load-title">'+escaping(title)+'</h1>'+
  '<p class="pronto-load-subtitle">'+subtitle+'</p><span class="pronto-load-dash" aria-hidden="true"></span>'+
  '<div class="pronto-load-progress"><div class="pronto-load-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="1" aria-label="Preparação do Pronto POS (estimativa)"><span class="pronto-load-fill"></span></div>'+
  '<strong class="pronto-load-number" aria-hidden="true">1%</strong></div>'+
  '<ol class="pronto-load-steps" aria-label="Etapas indicativas de preparação">'+
  steps.map((label,i)=>'<li class="pronto-load-step" data-step="'+i+'" data-state="'+(i===0?'active':'pending')+'"><span class="pronto-load-step-dot" aria-hidden="true"></span><span class="pronto-load-step-label">'+escaping(label)+'</span></li>').join('')+
  '</ol><p class="pronto-load-hint">Isto pode levar alguns instantes.</p></div>'+
  '<div class="pronto-load-illustration" aria-hidden="true">'+ARTWORK+'</div></div>'+
  '<footer class="pronto-load-foot">Ubuntu Service, Lda.</footer></div>';
 document.body.append(node);
 const number=node.querySelector('.pronto-load-number'),bar=node.querySelector('.pronto-load-track');
 const fill=node.querySelector('.pronto-load-fill'),heading=node.querySelector('.pronto-load-title');
 const stepNodes=steps.map((_,i)=>node.querySelector('[data-step="'+i+'"]'));
 let percent=1,closed=false,resolving=false,resolveFinish;
 const completed=new Promise(resolve=>resolveFinish=resolve);
 const start=Date.now();
 const paintSteps=done=>{
  // Before finish() the active step is only an estimate; earlier steps are "passed", never "done".
  const active=Math.min(steps.length-1,Math.floor(percent/(100/steps.length)));
  stepNodes.forEach((s,i)=>s?.setAttribute('data-state',done?'done':i<active?'passed':i===active?'active':'pending'));
 };
 const set=value=>{
  if(closed||!node.isConnected)return;
  percent=Math.max(percent,Math.min(100,Math.floor(value)));
  number.textContent=percent+'%';bar.setAttribute('aria-valuenow',String(percent));fill.style.width=percent+'%';
  paintSteps(false);
 };
 const stop=()=>{
  if(closed)return;
  closed=true;clearInterval(ticker);clearTimeout(exitTimer);node.remove();
  if(current?.node===node)current=null;
  resolveFinish();
 };
 const ticker=setInterval(()=>{
  const elapsed=Date.now()-start;
  // Progress remains below 100 while network, authentication or data are pending.
  set(Math.min(93,1+Math.floor(93*(1-Math.exp(-elapsed/4600)))));
 },135);
 let exitTimer=null;
 const api={
  finish:()=>{
   if(!closed&&!resolving){
    resolving=true;clearInterval(ticker);set(100);paintSteps(true);node.classList.add('pronto-load-done');
    exitTimer=setTimeout(stop,360);
   }
   return completed;
  },
  cancel:()=>{stop();},
  setTitle:next=>{if(!closed){heading.textContent=String(next);node.setAttribute('aria-label',String(next));}}
 };
 current={node,api};
 return api;
}
export function stopProntoLoading(){current?.api.cancel();}
