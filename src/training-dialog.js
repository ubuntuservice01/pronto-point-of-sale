import {createTrainingEngine} from './training-engine.js';
/* Only fixed code and fictitious data enter the opaque-origin frame.
   The frame has no same-origin, forms, popups, downloads, navigation or network privileges. */
export const TRAINING_SANDBOX='allow-scripts';
function bootTraining(createEngine){
 const engine=createEngine(),byId=id=>document.getElementById(id);
 const money=n=>new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' MT';
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const button=(label,fn,disabled=false)=>{const b=el('button',label);b.type='button';b.disabled=disabled;b.addEventListener('click',()=>run(fn));return b;};
 const run=fn=>{byId('message').textContent='';try{fn();render();}catch(e){byId('message').textContent=e.message||'Operação de treino não concluída.';}};
 function receipt(s,refund=false){
  const lines=['TREINO — SEM VALIDADE FISCAL',refund?'DEVOLUÇÃO SIMULADA':'VENDA SIMULADA','Referência local de exercício: '+s.id,'Loja fictícia — sem NUIT real',''];
  for(const l of s.lines)lines.push(l.qty+' × '+l.name+' — '+money(l.qty*l.price));
  lines.push('Desconto: '+money(s.reduction),'Total simulado: '+money(s.total),'Meio: '+s.method);
  if(!refund&&s.change!==null)lines.push('Recebido fictício: '+money(s.received),'Troco fictício: '+money(s.change));
  lines.push('','NENHUMA OPERAÇÃO FISCAL REAL','TREINO — SEM VALIDADE FISCAL');
  byId('receipt').textContent=lines.join('\n');
 }
 function render(){
  const s=engine.snapshot();
  byId('products').replaceChildren(...s.catalog.map(p=>{
   const card=el('article'),name=el('strong',p.name),price=el('p',money(p.price)+' · Stock fictício '+s.stock[p.id]);
   card.append(name,price,button('Adicionar',()=>engine.add(p.id,1),(s.cart[p.id]||0)>=s.stock[p.id]));return card;
  }));
  byId('cart').replaceChildren(...s.catalog.filter(p=>s.cart[p.id]).map(p=>{
   const row=el('div');row.className='line';row.append(el('span',p.name+' × '+s.cart[p.id]),el('strong',money(p.price*s.cart[p.id])),button('−',()=>engine.add(p.id,-1)),button('+',()=>engine.add(p.id,1),s.cart[p.id]>=s.stock[p.id]),button('Anular',()=>engine.voidItem(p.id)));return row;
  }));
  if(!Object.keys(s.cart).length)byId('cart').append(el('p','Carrinho fictício vazio.'));
  byId('discount').value=String(s.discount);
  byId('subtotal').textContent=money(s.subtotal);byId('reduction').textContent=money(s.reduction);byId('total').textContent=money(s.total);
  byId('checkout').disabled=s.total===0;
  byId('history').replaceChildren(...s.sales.slice().reverse().map(sale=>{
   const row=el('article');row.append(el('strong','Exercício '+sale.id+' · '+money(sale.total)),el('p',sale.method+' · '+(sale.returned?'Devolvida':'Concluída em treino')),button('Ver talão de treino',()=>receipt(sale)),button('Devolução integral',()=>receipt(engine.refund(sale.id),true),sale.returned||Object.keys(s.cart).length>0));return row;
  }));
 }
 for(const m of engine.snapshot().methods){const option=el('option',m);option.value=m;byId('method').append(option);}
 byId('method').addEventListener('change',()=>{byId('cash-label').hidden=byId('method').value!=='Numerário';});
 byId('apply-discount').addEventListener('click',()=>run(()=>engine.setDiscount(Number(byId('discount').value))));
 byId('checkout').addEventListener('click',()=>run(()=>{
  const raw=byId('received').value,received=/^\d{1,6}(?:\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN;
  receipt(engine.checkout(byId('method').value,received));byId('received').value='';
 }));
 byId('clear').addEventListener('click',()=>run(()=>{for(const id of Object.keys(engine.snapshot().cart))engine.voidItem(id);}));
 byId('reset').addEventListener('click',()=>run(()=>{engine.reset();byId('received').value='';byId('receipt').textContent='Nenhum talão simulado.';}));
 render();
}
export function trainingDocument(){
 return '<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src \'none\'; form-action \'none\'; base-uri \'none\'; object-src \'none\'; frame-src \'none\'"><title>Pronto POS — Treino</title><style> *{box-sizing:border-box}body{margin:0;font:15px system-ui,sans-serif;background:#f4f6f8;color:#17232c}header{position:sticky;top:0;background:#713e0d;color:white;padding:14px 20px;z-index:1}header strong{display:block;letter-spacing:.06em}main{padding:16px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}section{min-width:0;background:white;border:1px solid #d8dfe5;padding:16px;border-radius:10px}h2{margin-top:0;font-size:18px}article{border:1px solid #d8dfe5;padding:10px;border-radius:6px;margin-bottom:8px}article p{margin:6px 0;color:#475569}.products{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}button,input,select{font:inherit;border:1px solid #a6b1bd;border-radius:6px;padding:8px;max-width:100%;background:white;color:#17232c}button{cursor:pointer}button:disabled{opacity:.5;cursor:default}.primary{background:#173e36;color:white;border-color:#173e36;font-weight:600}.line{display:flex;align-items:center;flex-wrap:wrap;gap:6px;border-bottom:1px solid #ddd;padding:8px 0}.line span{flex:1;min-width:95px}label{display:block;margin:10px 0}label input,label select{display:block;width:100%;margin-top:4px}dl{display:grid;grid-template-columns:1fr auto;gap:6px}dd{margin:0;text-align:right}pre{white-space:pre-wrap;overflow-wrap:anywhere;border:2px dashed #986526;padding:12px;background:#fffbeb;font:13px monospace}#message{color:#9a3412;font-weight:600;min-height:1.2em}small{display:block;margin-top:4px}@media(max-width:720px){main{grid-template-columns:1fr}.products{grid-template-columns:repeat(2,minmax(0,1fr))}}[hidden]{display:none!important}</style></head><body><header><strong>MODO DE TREINO — SEM VALIDADE FISCAL</strong><small>Ambiente fictício. Não regista vendas, stock, pagamentos, IVA ou documentos reais.</small></header><main><section><h2>Produtos fictícios</h2><div class="products" id="products"></div><h2>Histórico do exercício</h2><div id="history"></div><button type="button" id="reset">Reiniciar todo o treino</button></section><section><h2>Carrinho de treino</h2><div id="cart"></div><button type="button" id="clear">Limpar carrinho fictício</button><label>Desconto de treino (%)<input id="discount" type="number" min="0" max="50" step="1" value="0"></label><button type="button" id="apply-discount">Aplicar desconto</button><dl><dt>Subtotal</dt><dd id="subtotal"></dd><dt>Desconto</dt><dd id="reduction"></dd><dt><strong>Total simulado</strong></dt><dd><strong id="total"></strong></dd></dl><label>Meio de pagamento simulado<select id="method"></select></label><label id="cash-label">Numerário fictício recebido (MT)<input id="received" type="number" min="0" step="0.01" inputmode="decimal"></label><button class="primary" id="checkout" type="button">Concluir venda de treino</button><p id="message" role="status" aria-live="polite"></p><h2>Talão de treino (pré-visualização)</h2><pre id="receipt">Nenhum talão simulado.</pre></section></main><script>('+bootTraining.toString()+')('+createTrainingEngine.toString()+');</script></body></html>';
}
export function openTrainingDialog({root,signal,allowed}){
 if(!root||signal?.aborted||!allowed()||root.querySelector('[data-training-dialog]'))return;
 const d=document.createElement('dialog');d.dataset.trainingDialog='';d.setAttribute('aria-label','Modo de treino isolado');
 Object.assign(d.style,{width:'min(1100px,96vw)',height:'min(850px,94dvh)',maxWidth:'96vw',maxHeight:'94dvh',padding:'0',border:'0',borderRadius:'10px',overflow:'hidden',background:'#fff'});
 const bar=document.createElement('div');Object.assign(bar.style,{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'10px 14px',background:'#17232c',color:'white',height:'52px'});
 const title=document.createElement('strong');title.textContent='Pronto POS · Ambiente de treino';
 const close=document.createElement('button');close.type='button';close.textContent='Sair do treino';bar.append(title,close);
 const iframe=document.createElement('iframe');iframe.title='Simulador isolado de vendas';iframe.setAttribute('sandbox',TRAINING_SANDBOX);iframe.referrerPolicy='no-referrer';
 Object.assign(iframe.style,{width:'100%',height:'calc(100% - 52px)',border:'0',display:'block'});iframe.srcdoc=trainingDocument();
 d.append(bar,iframe);root.append(d);
 let timer;const previous=document.activeElement;
 const cleanup=()=>{clearInterval(timer);signal?.removeEventListener('abort',cleanup);if(d.open)d.close();d.remove();if(previous?.isConnected&&allowed())previous.focus();};
 close.addEventListener('click',event=>{event.stopPropagation();cleanup();});
 d.addEventListener('cancel',event=>{event.preventDefault();cleanup();});
 d.addEventListener('close',()=>{if(d.isConnected)cleanup();},{once:true});
 signal?.addEventListener('abort',cleanup,{once:true});
 try{d.showModal();close.focus();timer=setInterval(()=>{if(!d.isConnected||!allowed())cleanup();},300);}
 catch(e){cleanup();throw e;}
}
