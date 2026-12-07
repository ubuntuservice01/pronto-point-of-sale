import {esc} from './supabase-shop-core.js';
export function youtubeId(raw){
 const value=String(raw||'').trim();if(!value)return '';
 if(/^[A-Za-z0-9_-]{11}$/.test(value))return value;
 let u;try{u=new URL(value);}catch{throw Error('menu_video_invalid');}
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('menu_video_invalid');
 let id='';
 if(u.hostname==='youtu.be')id=u.pathname.slice(1);
 else if(['www.youtube.com','youtube.com','m.youtube.com'].includes(u.hostname)){
 if(u.pathname==='/watch')id=u.searchParams.get('v');else id=u.pathname.match(/^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
 }
 if(!/^[A-Za-z0-9_-]{11}$/.test(id||''))throw Error('menu_video_invalid');return id;
}
const field=(label,name,value,attrs='')=>'<label>'+esc(label)+'<input name="'+name+'" value="'+esc(value??'')+'" '+attrs+'></label>';
const area=(label,name,value,max)=>'<label>'+esc(label)+'<textarea name="'+name+'" maxlength="'+max+'">'+esc(value??'')+'</textarea></label>';
const money=cents=>(Number(cents)/100).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT';
export function menuInput(form,action,previous){
 const f=new FormData(form),get=k=>String(f.get(k)||'').trim();
 if(action==='unpublish')return previous;
 const items=[];
 for(const key of f.getAll('included')){
 const id=String(key),v=n=>get(n+'_'+id);
 const extras=v('extras').split('\n').filter(x=>x.trim()).map(line=>{
 const parts=line.split('|');if(parts.length!==2||!parts[0].trim()||!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(parts[1].trim()))throw Error('menu_extra_invalid');
 return {name:parts[0].trim(),price_cents:Math.round(Number(parts[1].trim().replace(',','.'))*100)};
 });
 items.push({product_id:id,category:v('category'),description:v('description'),ingredients:v('ingredients'),allergens:v('allergens'),minutes:Number(v('minutes')),sector:v('sector'),available:f.has('available_'+id),video:youtubeId(v('video')),extras});
 }
 return {title:get('title'),color:get('color'),video:youtubeId(get('video')),items};
}
export function renderMenuEditor(snapshot,products=[],photos={}){
 if(!snapshot)return '<section class="shop-box"><h3>Ementa digital</h3><p>Consulta indisponível. Actualize os dados.</p></section>';
 const c=snapshot.content||{},byId=new Map((c.items||[]).map(x=>[x.product_id,x]));
 const rows=products.filter(p=>p.active!==false).map(p=>{
 const x=byId.get(p.id)||{},id=esc(p.id),s=n=>n+'_'+id;
 return '<details class="shop-box" '+(byId.has(p.id)?'open':'')+'><summary>'+esc(p.name)+' · '+esc(money(p.priceCents??p.price_cents))+'</summary>'+
 '<label><input type="checkbox" name="included" value="'+id+'" '+(byId.has(p.id)?'checked':'')+'> Incluir na ementa</label>'+
 (photos[p.id]?'<img alt="" loading="lazy" width="120" src="'+esc(photos[p.id])+'">':'<p>Fotografia: utilize o cadastro de produtos.</p>')+
 field('Categoria',s('category'),x.category||p.category||'', 'maxlength="80"')+
 area('Descrição',s('description'),x.description,1000)+area('Ingredientes',s('ingredients'),x.ingredients,1000)+area('Alergénios',s('allergens'),x.allergens,500)+
 field('Tempo de preparação (minutos)',s('minutes'),x.minutes||15,'type="number" min="1" max="360"')+
 '<label>Sector<select name="'+s('sector')+'"><option value="kitchen">Cozinha</option><option value="bar" '+(x.sector==='bar'?'selected':'')+'>Bar</option></select></label>'+
 '<label><input type="checkbox" name="'+s('available')+'" '+(x.available!==false?'checked':'')+'> Disponível</label>'+
 field('Vídeo YouTube / Shorts',s('video'),x.video)+area('Extras (uma linha por extra: nome | preço em MT)',s('extras'),(x.extras||[]).map(e=>e.name+' | '+(e.price_cents/100).toFixed(2)).join('\n'),2000)+'</details>';
 }).join('');
 const preview=(c.items||[]).map(x=>'<article class="shop-box"><h4>'+esc(x.category)+' · '+esc(x.name)+'</h4><p>'+esc(money(x.price_cents))+' · '+esc(x.minutes)+' min · '+(x.available?'Disponível':'Indisponível')+'</p>'+ (photos[x.product_id]?'<img alt="" width="180" loading="lazy" src="'+esc(photos[x.product_id])+'">':'')+'<p>'+esc(x.description)+'</p>'+(x.video?'<a href="https://www.youtube.com/watch?v='+esc(youtubeId(x.video))+'" target="_blank" rel="noopener noreferrer">Ver vídeo</a>':'')+'</article>').join('');
 return '<section class="shop-box"><h3>Gestão da ementa digital</h3><p>Rascunho '+esc(snapshot.revision)+' · '+(snapshot.published_revision==null?'Não publicada':'Publicação '+esc(snapshot.published_revision))+'</p>'+(snapshot.published_revision!=null&&/^[0-9a-f-]{36}$/i.test(snapshot.public_slug||'')?'<p><a href="/ementa/index.html?menu='+esc(snapshot.public_slug)+'" target="_blank" rel="noopener noreferrer">Abrir ementa pública / partilhar link</a></p>':'')+'<form id="restaurant-menu-form" class="shop-form">'+field('Nome da ementa','title',c.title,'maxlength="120"')+field('Cor da marca','color',c.color||'#183b32','type="color"')+field('Vídeo institucional / promocional','video',c.video)+rows+'<button type="submit" name="menu_action" value="save">Guardar rascunho</button><button type="submit" name="menu_action" value="publish">Publicar versão</button><button type="submit" name="menu_action" value="unpublish">Retirar publicação</button></form><details><summary>Pré-visualização do rascunho guardado</summary><h3 style="color:'+esc(/^#[0-9a-f]{6}$/i.test(c.color)?c.color:'#183b32')+'">'+esc(c.title||'Ementa')+'</h3>'+(c.video?'<a href="https://www.youtube.com/watch?v='+esc(youtubeId(c.video))+'" target="_blank" rel="noopener noreferrer">Vídeo de apresentação</a>':'')+preview+'</details></section>';
}
