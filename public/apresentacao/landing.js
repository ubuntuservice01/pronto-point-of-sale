'use strict';
const translations = {
  "Pronto POS — O seu negócio na palma da mão": "Pronto POS — Your business in the palm of your hand",
  "Saltar para o conteúdo": "Skip to content",
  "Como funciona": "How it works",
  "Funcionalidades": "Features",
  "Planos": "Plans",
  "Perguntas": "FAQ",
  "Entrar": "Sign in",
  "Testar grátis": "Try for free",
  "Ponto de venda para Moçambique": "Point of sale for Mozambique",
  "O seu negócio": "Your business",
  "na palma da mão.": "in your hands.",
  "Registe vendas, acompanhe o stock e feche o caixa no telemóvel, tablet ou computador.": "Record sales, track stock and close the till on your phone, tablet or computer.",
  "Começar 10 dias grátis": "Start 10 free days",
  "Simular venda": "Try a sale",
  "Sem cartão bancário": "No card required",
  "Apoio local": "Local support",
  "Venda registada": "Sale recorded",
  "165,00 MT": "165.00 MT",
  "Mercearias": "Grocery stores",
  "Restaurantes": "Restaurants",
  "Farmácias": "Pharmacies",
  "Padarias": "Bakeries",
  "Lojas": "Shops",
  "Demonstração interactiva": "Interactive demo",
  "Experimente uma venda.": "Try a sale.",
  "Toque nos produtos para os adicionar. Escolha como o cliente pagou e veja o recibo.": "Tap a product to add it. Choose how the customer paid to see the receipt.",
  "Simulação visual, sem dados de clientes.": "Demo only. No customer data.",
  "Venda ao balcão": "Counter sale",
  "Recomeçar": "Start over",
  "Laranja · 1 kg": "Oranges · 1 kg",
  "Pão": "Bread",
  "Leite · 1 L": "Milk · 1 L",
  "Dinheiro": "Cash",
  "Venda por código de barras": "Scan barcodes",
  "Use a câmara do telemóvel para encontrar o produto no balcão.": "Use your phone camera to find a product at the counter.",
  "Stock por filial": "Stock by branch",
  "Consulte as quantidades e registe entradas e transferências entre lojas.": "Check quantities and record deliveries and transfers between shops.",
  "Fecho de caixa": "Close the till",
  "Compare o dinheiro contado com o valor esperado no fim do turno.": "Compare the cash you count with the expected balance at the end of each shift.",
  "Planos e preços": "Plans and pricing",
  "Seleccione um preço para pedir o plano pelo WhatsApp.": "Select a price to request a plan via WhatsApp.",
  "Periodicidade": "Billing cycle",
  "Básico": "Basic",
  "2 terminais": "2 terminals",
  "Comercial": "Commercial",
  "5 terminais": "5 terminals",
  "Mensal": "Monthly",
  "Indisponível": "Unavailable",
  "Trimestral": "Quarterly",
  "Semestral": "Every six months",
  "Anual": "Yearly",
  "Personalizado": "Custom",
  "Escolha o número de terminais, a duração e o preço com a equipa da Ubuntu Service.": "Agree on the number of terminals, duration and price with the Ubuntu Service team.",
  "Pedir proposta": "Request a quote",
  "Planos e funcionalidades sujeitos a confirmação comercial. A Ubuntu Service trata do pagamento e da activação.": "Plans and features are subject to confirmation. Ubuntu Service handles payment and activation.",
  "Incluído nos dois planos": "Included in both plans",
  "Vendas e facturação": "Sales and invoicing",
  "Gestão de stock": "Stock management",
  "Clientes e fornecedores": "Customers and suppliers",
  "Relatórios financeiros": "Financial reports",
  "Leitura de códigos de barras com a câmara do telemóvel": "Barcode scanning with your phone camera",
  "Acesso por computador, tablet e telemóvel": "Access on computer, tablet and phone",
  "Assistência técnica": "Technical support",
  "Ligar para a Ubuntu Service": "Call Ubuntu Service",
  "Perguntas frequentes": "Frequently asked questions",
  "Falar com a equipa": "Talk to us",
  "Preciso de um computador?": "Do I need a computer?",
  "Pode usar o navegador do telemóvel e, nos dispositivos compatíveis, adicionar o Pronto POS ao ecrã inicial.": "Use your phone browser and, on supported devices, add Pronto POS to your home screen.",
  "Como começo os 10 dias grátis?": "How do I start my 10-day free trial?",
  "Registe o seu negócio, indique a actividade e adicione os produtos. Pode testar sem cartão bancário.": "Register your business, select your business type and add products. No payment card is required.",
  "Preciso de Internet?": "Do I need an internet connection?",
  "Precisa de ligação para entrar na conta e confirmar operações no servidor.": "You need a connection to sign in and confirm transactions on the server.",
  "Posso registar pagamentos por M-Pesa e e-Mola?": "Can I record M-Pesa and e-Mola payments?",
  "Sim. Confirme primeiro a transferência na carteira móvel. O Pronto POS regista o método escolhido.": "Yes. First confirm the transfer in your mobile wallet. Pronto POS records the payment method you select.",
  "Como activo um plano?": "How do I activate a plan?",
  "Escolha um preço na tabela e fale com a Ubuntu Service pelo WhatsApp para confirmar as condições e activar a assinatura.": "Select a price in the table and contact Ubuntu Service on WhatsApp to confirm the terms and activate your subscription."
};
const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const toggle = one('#toggle'), menu = one('#menu');
function openMenu(open){
  menu.classList.toggle('open',open);
  toggle.setAttribute('aria-expanded',String(open));
}
toggle.onclick=()=>{
  const show=!menu.classList.contains('open');
  openMenu(show);
  if(show)menu.querySelector('a').focus({preventScroll:true});
};
document.addEventListener('click',e=>{if(!toggle.contains(e.target))openMenu(false)});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && menu.classList.contains('open')){openMenu(false);toggle.focus()}
});
document.addEventListener('focusin',e=>{
  if(!menu.contains(e.target)&&e.target!==toggle)openMenu(false);
});

// Keep the demo local. Never send a simulated order to the shop or payment provider.
const goods=all('.goods button'), methods=all('.methods button');
let counts=goods.map(()=>0), paidWith=null;
function draw(){
  let total=0;
  const lines=[];
  goods.forEach((button,i)=>{
    const count=counts[i], value=count*Number(button.dataset.price);
    if(count){
      button.dataset.count=count;
      lines.push(count+' × '+button.querySelector('span').textContent+'   ·   '+value+' MT');
    }else delete button.dataset.count;
    total+=value;
    button.disabled=!!paidWith;
  });
  one('output').textContent=total+' MT';
  methods.forEach(b=>b.disabled=!total);
  one('.methods').hidden=!!paidWith;
  one('.receipt').textContent=paidWith?
    [(english?'Demo receipt':'Recibo de demonstração')+' · '+paidWith.textContent,...lines].join('\n'):'';
}
goods.forEach((b,i)=>b.onclick=()=>{if(counts[i]<99)counts[i]++;draw()});
methods.forEach(b=>b.onclick=()=>{paidWith=b;draw();one('#clear').focus({preventScroll:true})});
one('#clear').onclick=()=>{counts.fill(0);paidWith=null;draw();goods[0].focus({preventScroll:true})};

// Retain the original text nodes so that switching language preserves focus, links and state.
const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
const copy=[];
while(walker.nextNode()){
  const node=walker.currentNode, original=node.data, key=original.trim();
  if(Object.hasOwn(translations,key))copy.push([node,original,original.replace(key,translations[key])]);
  else if(/^\d+\.\d{3} MT$/.test(key))copy.push([node,original,original.replace('.',',')]);
}
const photo=one('.portrait img'), alt=photo.alt, fab=one('.whatsapp-fab');
const offers=all('a[href*="wa.me/"][href*="text="]').map(a=>[a,a.href,a.ariaLabel]);
let english=false;
function language(en){
  english=en;
  motionLabel();
  document.documentElement.lang=en?'en':'pt-MZ';
  for(const [node,pt,eng] of copy)node.data=en?eng:pt;
  photo.alt=en?'Shopkeeper using her phone at a grocery counter':alt;
  for(const [a,href,label] of offers){
    if(!en){a.href=href;a.ariaLabel=label;continue}
    let message='Hello! I would like to learn about Pronto POS.';
    if(a.closest('td')){
      const col=a.parentElement.cellIndex;
      const heading=one('thead tr').cells[col].textContent;
      const period=a.closest('tr').cells[0].textContent;
      const offer=[heading,period,a.textContent].join(' · ');
      a.ariaLabel=offer+' via WhatsApp';
      message='Hello! I would like to request Pronto POS '+offer+'.';
    }else if(a!==fab)message='Hello! Please send me a quote for a custom Pronto POS plan.';
    const url=new URL(href);
    url.searchParams.set('text',message);
    a.href=url.href;
  }
  fab.title=fab.ariaLabel=en?'Chat with Ubuntu Service on WhatsApp':'Conversar com a Ubuntu Service no WhatsApp';
  all('.langs button').forEach(b=>b.setAttribute('aria-pressed',String(b.lang===document.documentElement.lang)));
  draw();
}
all('.langs button').forEach(b=>b.onclick=()=>{
  language(b.lang==='en');
  try{localStorage.setItem('pronto.landing.lang',b.lang)}catch{}
});
// Start the sequence only once both the phone and the products are visible.
const portrait=one('.portrait'), motion=one('.motion');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let paused=false;
function motionLabel(){
  motion.ariaLabel=paused ? (english?'Play sales animation':'Reproduzir animação da venda')
    : (english?'Pause sales animation':'Pausar animação da venda');
}
motion.onclick=()=>{
  paused=!paused;
  portrait.classList.toggle('paused',paused);
  motionLabel();
};
function enableMotion(){
  motion.hidden=reduced.matches;
  portrait.classList.toggle('animated',!reduced.matches);
}
Promise.all([...portrait.querySelectorAll('img')].map(img=>img.decode())).then(()=>{
  enableMotion();
  reduced.addEventListener('change',enableMotion);
}).catch(()=>{}); // Keep the static receipt if an asset is unavailable.
if('IntersectionObserver' in window){
  new IntersectionObserver(([entry])=>{
    portrait.classList.toggle('offscreen',entry.intersectionRatio<0.35);
  },{threshold:0.35}).observe(portrait);
}
let preferred;
try{preferred=localStorage.getItem('pronto.landing.lang')}catch{}
language(preferred==='en');
if('IntersectionObserver' in window){
  new IntersectionObserver(entries=>{fab.hidden=entries[0].isIntersecting}).observe(one('#precos'));
}
