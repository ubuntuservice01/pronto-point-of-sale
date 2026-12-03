// Pure simulator. No API, storage, authentication, production catalog or fiscal numbering.
export function createTrainingEngine(){
 const catalog=Object.freeze([
  Object.freeze({id:'demo-rice',name:'Arroz 1 kg',price:8500,stock:12}),
  Object.freeze({id:'demo-water',name:'Água 500 ml',price:2500,stock:20}),
  Object.freeze({id:'demo-bread',name:'Pão',price:1500,stock:15}),
  Object.freeze({id:'demo-soap',name:'Sabão',price:4500,stock:8})
 ]);
 const methods=['Numerário','M-Pesa (simulado)','e-Mola (simulado)','Cartão (simulado)'];
 let cart={},stock={},sales=[],discount=0;
 function reset(){cart={};stock=Object.fromEntries(catalog.map(p=>[p.id,p.stock]));sales=[];discount=0;}
 reset();
 function product(id){const p=catalog.find(x=>x.id===id);if(!p)throw Error('Produto de treino inválido.');return p;}
 function totals(){const subtotal=catalog.reduce((n,p)=>n+(cart[p.id]||0)*p.price,0);const reduction=Math.floor((subtotal*discount+50)/100);return {subtotal,reduction,total:subtotal-reduction};}
 function add(id,delta){
  product(id);if(delta!==1&&delta!==-1)throw Error('Quantidade inválida.');
  const n=(cart[id]||0)+delta;if(n<0||n>stock[id])throw Error('Quantidade superior ao stock fictício disponível.');
  if(n===0)delete cart[id];else cart[id]=n;
  if(!Object.keys(cart).length)discount=0;
 }
 function voidItem(id){product(id);delete cart[id];if(!Object.keys(cart).length)discount=0;}
 function setDiscount(n){if(!Number.isInteger(n)||n<0||n>50)throw Error('Desconto de treino entre 0 e 50%.');discount=n;}
 function checkout(method,received){
  if(!methods.includes(method))throw Error('Meio de pagamento inválido.');
  const t=totals();if(!Object.keys(cart).length||t.total<=0)throw Error('Adicione artigos ao carrinho.');
  if(method==='Numerário'&&(!Number.isSafeInteger(received)||received<t.total||received>100000000))throw Error('Valor recebido insuficiente ou inválido.');
  const lines=catalog.filter(p=>cart[p.id]).map(p=>({id:p.id,name:p.name,qty:cart[p.id],price:p.price}));
  for(const l of lines)if(l.qty>stock[l.id])throw Error('Stock de treino insuficiente.');
  for(const l of lines)stock[l.id]-=l.qty;
  const sale={id:sales.length+1,lines,...t,method,received:method==='Numerário'?received:null,change:method==='Numerário'?received-t.total:null,returned:false};
  sales.push(sale);cart={};discount=0;return snapshot().sales.at(-1);
 }
 function refund(id){
  const sale=sales.find(s=>s.id===id);if(!sale||sale.returned)throw Error('Venda de treino inexistente ou já devolvida.');
  if(Object.keys(cart).length)throw Error('Esvazie o carrinho fictício antes da devolução.');
  for(const l of sale.lines)stock[l.id]+=l.qty;
  sale.returned=true;return snapshot().sales.find(s=>s.id===id);
 }
 function snapshot(){return JSON.parse(JSON.stringify({catalog,methods,cart,stock,sales,discount,...totals()}));}
 return Object.freeze({reset,add,voidItem,setDiscount,checkout,refund,snapshot});
}
