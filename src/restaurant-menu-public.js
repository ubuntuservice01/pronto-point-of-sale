import {prontoSupabaseConfig as config} from './pronto-supabase-config.js';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pathPattern=/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i;
const menuCleanups=new WeakMap();
export function clearPublicMenu(root){menuCleanups.get(root)?.();menuCleanups.delete(root);root.replaceChildren();}
export function menuSlug(search){const s=new URLSearchParams(search).get('menu');return uuid.test(s||'')?s:null;}
export function videoEmbedUrl(id){return /^[A-Za-z0-9_-]{11}$/.test(id||'')?'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=0&rel=0':null;}
export function publishedPhotoUrl(path){return pathPattern.test(path||'')?config.url+'/storage/v1/object/authenticated/pronto-product-photos/'+path:null;}
const money=c=>(Number(c)/100).toLocaleString('pt-MZ',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT';
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;};
function video(id){
 const url=videoEmbedUrl(id);if(!url)return null;
 const slot=el('div',null,'video-slot'),button=el('button','Ver vídeo do YouTube');
 button.type='button';button.addEventListener('click',()=>{const iframe=el('iframe',null,'menu-video');iframe.src=url;iframe.title='Vídeo do restaurante';iframe.loading='lazy';iframe.allow='encrypted-media; picture-in-picture; fullscreen';iframe.allowFullscreen=true;iframe.referrerPolicy='strict-origin-when-cross-origin';button.replaceWith(iframe);},{once:true});
 const link=el('a','Abrir no YouTube');link.href='https://www.youtube.com/watch?v='+id;link.target='_blank';link.rel='noopener noreferrer';slot.append(button,link);return slot;
}
async function photo(image,path,signal){
 const url=publishedPhotoUrl(path);if(!url)return;
 try{const r=await fetch(url,{headers:{apikey:config.publishableKey},cache:'no-store',credentials:'omit',redirect:'error',signal});
 if(!r.ok||!/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(r.headers.get('content-type')||'')){image.remove();return;}
 const blob=await r.blob();if(blob.size>10*1024*1024||signal.aborted){image.remove();return;}const objectUrl=URL.createObjectURL(blob),revoke=()=>{URL.revokeObjectURL(objectUrl);signal.removeEventListener('abort',revoke);};
 signal.addEventListener('abort',revoke,{once:true});image.addEventListener('load',revoke,{once:true});image.addEventListener('error',()=>{revoke();image.remove();},{once:true});image.src=objectUrl;
 }catch{image.remove();}
}
export function renderPublicMenu(root,data,{onItem=null,notice='Consulte os pratos e bebidas. Faça o seu pedido junto do empregado.'}={}){
 clearPublicMenu(root);const aborter=new AbortController(),signal=aborter.signal;
 root.replaceChildren();const header=el('header');header.style.setProperty('--brand',/^#[0-9a-f]{6}$/i.test(data.color||'')?data.color:'#183b32');header.append(el('h1',data.title||'Ementa digital'),el('p',notice,'muted'));const intro=video(data.video);if(intro)header.append(intro);root.append(header);
 const searchLabel=el('label','Pesquisar na ementa'),search=el('input');search.type='search';search.placeholder='Prato, bebida ou ingrediente';search.setAttribute('aria-label','Pesquisar na ementa');search.className='restaurant-menu-search';searchLabel.append(search);header.append(searchLabel);
 const groups=new Map();for(const item of Array.isArray(data.items)?data.items:[]){const key=String(item.category||'Outros');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
 const nav=el('nav');nav.setAttribute('aria-label','Categorias');root.append(nav);
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);void photo(e.target,e.target.dataset.path,signal);}},{rootMargin:'300px'}):null;
 menuCleanups.set(root,()=>{aborter.abort();observer?.disconnect();});
 let n=0;for(const [name,items] of groups){const section=el('section'),anchor='category-'+(++n);section.id=anchor;const a=el('a',name);a.href='#'+anchor;nav.append(a);section.append(el('h2',name));const grid=el('div',null,'menu-grid');for(const x of items){const card=el('article',null,'menu-card');
 if(publishedPhotoUrl(x.photo_path)){const img=el('img',null,'menu-photo');img.alt=String(x.name||'');img.dataset.path=x.photo_path;card.append(img);if(observer)observer.observe(img);else void photo(img,x.photo_path,signal);}
 card.append(el('h3',x.name),el('p',money(x.price_cents),'price'),el('p',(x.available?'Disponível':'Indisponível')+' · '+x.minutes+' min (estimativa)','status'),el('p',x.description||''));
 if(x.ingredients||x.allergens||x.extras?.length){const detail=el('details');detail.append(el('summary','Ingredientes, alergénios e extras'));if(x.ingredients)detail.append(el('p','Ingredientes: '+x.ingredients));if(x.allergens)detail.append(el('p','Alergénios: '+x.allergens));for(const e of x.extras||[])detail.append(el('p',e.name+' · +'+money(e.price_cents)));card.append(detail);}
 const v=video(x.video);if(v)card.append(v);if(onItem)onItem(x,card);card.dataset.menuSearch=[x.name,x.category,x.description,x.ingredients].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();grid.append(card);}section.append(grid);root.append(section);}
 if(!groups.size)root.append(el('p','Não existem produtos disponíveis nesta ementa.'));
 const empty=el('p','Não foram encontrados artigos para esta pesquisa.','guest-note');empty.hidden=true;root.append(empty);
 search.addEventListener('input',()=>{const query=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().trim();let count=0;for(const card of root.querySelectorAll('.menu-card')){card.hidden=!card.dataset.menuSearch.includes(query);if(!card.hidden)count++;}for(const section of root.querySelectorAll('section'))section.hidden=![...section.querySelectorAll('.menu-card')].some(card=>!card.hidden);empty.hidden=count>0||!query;});
}
async function start(){const root=document.querySelector('#menu'),slug=menuSlug(location.search);
 if(!slug){root.textContent='Ligação de ementa inválida.';return;}
 try{const r=await fetch(config.url+'/rest/v1/rpc/pronto_public_restaurant_menu',{method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({p_slug:slug}),cache:'no-store',credentials:'omit',redirect:'error'});if(!r.ok)throw Error('menu_unavailable');const data=await r.json();if(!data||!Array.isArray(data.items)){root.textContent='Esta ementa não está disponível.';return;}renderPublicMenu(root,data);}catch{root.textContent='Não foi possível consultar a ementa. Verifique a internet.';const retry=el('button','Tentar novamente');retry.addEventListener('click',start);root.append(retry);}}
if(typeof document!=='undefined'&&document.querySelector('#menu'))void start();
