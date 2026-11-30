const byId=id=>document.getElementById(id);
const currency=new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=cents=>currency.format(cents/100)+' MT';
const amount=(id,value)=>{
 const line=byId(id);
 line.hidden=value==null;
 line.lastElementChild.textContent=value==null?'':money(value);
};
const logo=byId('logo');
logo.addEventListener('error',()=>{logo.hidden=true;});
const slides=byId('slides'),announcement=byId('announcement');
let slideTimer,slideIndex=0;
function showAdvertising(state){
 if(state.advertising){
  clearInterval(slideTimer);slideTimer=null;slideIndex=0;
  slides.replaceChildren(...state.advertising.photos.map((src,index)=>{
   const image=new Image();
   image.alt='';image.src=src;image.classList.toggle('current',index===0);
   return image;
  }));
  announcement.textContent=state.advertising.message;
 }
 const idle=state.phase==='idle';
 slides.hidden=!idle||!slides.childElementCount;
 announcement.hidden=!idle||!announcement.textContent;
 byId('title').hidden=idle&&(!slides.hidden||!announcement.hidden);
 if(slides.hidden){clearInterval(slideTimer);slideTimer=null;}
 else if(slides.childElementCount>1&&!slideTimer){
  slideTimer=setInterval(()=>{
   slides.children[slideIndex].classList.remove('current');
   slideIndex=(slideIndex+1)%slides.childElementCount;
   slides.children[slideIndex].classList.add('current');
  },6000);
 }
}
window.customerScreen.onState(state=>{
 showAdvertising(state);
 document.body.dataset.phase=state.phase;
 byId('business').textContent=state.name;
 if(state.logo&&logo.getAttribute('src')!==state.logo){logo.src=state.logo;logo.hidden=false;}
 if(!state.logo){logo.hidden=true;logo.removeAttribute('src');}
 byId('title').textContent={idle:'Bem-vindo',cart:'A sua compra',paid:'Pagamento confirmado',credit:'Venda a crédito registada'}[state.phase];
 byId('basket').hidden=state.phase!=='cart'||!state.items.length;
 byId('summary').hidden=state.phase==='idle';
 const rows=byId('items');
 rows.replaceChildren(...state.items.map(item=>{
  const row=document.createElement('div');
  row.className='row';
  const article=document.createElement('span');
  const detail=document.createElement('small');
  article.textContent=item.name;
  detail.textContent=item.quantity.toLocaleString('pt-PT')+' × '+money(item.unit);
  article.append(detail);
  const total=document.createElement('strong');
  total.textContent=money(item.total);
  row.append(article,total);
  return row;
 }));
 rows.scrollTop=rows.scrollHeight;
 byId('total').textContent=money(state.total);
 amount('discount',state.discount||null);
 amount('received',state.received);
 amount('change',state.change);
});
