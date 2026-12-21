import {terminalErrors} from './pos-terminals.js';
// Supabase merchant pilot domain helpers. No floating-point money is sent to the DB.
import {allowsFractionalSale,validateSaleQuantity,quantityFromValueCents,saleQuantityLabel} from './sale-by-value.js';
export {allowsFractionalSale,quantityFromValueCents,saleQuantityLabel};
export const PAYMENT_METHODS=['cash','mpesa','emola','transfer','bank'];
export const UNIT_OPTIONS=['un','m','m²','kg','g','l','ml','caixa','pacote','saco','rolo','par','conjunto'];
export const INTEGER_UNITS=['un','caixa','pacote','saco','rolo','par','conjunto'];
const moneyFormat=new Intl.NumberFormat('pt-PT',{useGrouping:'always',minimumFractionDigits:2,maximumFractionDigits:2});
export const MONEY=cents=>moneyFormat.format(cents/100)+' MT';
export const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export function toCents(raw){
 const s=String(raw??'').trim().replace(/\.(?=\d{3}(?:[.,]|$))/g,'').replace(',','.');
 if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('amount_invalid');
 const [w,d='']=s.split('.');
 const cents=Number(w)*100+Number(d.padEnd(2,'0'));
 if(!Number.isSafeInteger(cents)||cents>999999999999)throw Error('amount_invalid');
 return cents;
}
export function toQuantity(raw,unit){
 const s=String(raw??'').trim().replace(',','.');
 if(!/^\d+(?:\.\d{1,3})?$/.test(s))throw Error('quantity_invalid');
 const q=Number(s);
 if(!Number.isFinite(q)||q<=0||q>1000000||(INTEGER_UNITS.includes(unit)&&!Number.isInteger(q)))throw Error('quantity_invalid');
 return q;
}
export function normalizeMerchantSnapshot(raw){
 if(!raw||typeof raw!=='object'||!Array.isArray(raw.products)||!Array.isArray(raw.branches)||!Array.isArray(raw.cash_sessions)||!Array.isArray(raw.recent_sales))throw Error('supabase_response');
 const products=raw.products.map(p=>({
  id:p.id,code:String(p.code||''),name:String(p.name||''),category:String(p.category||''),
  unit:String(p.unit||''),priceCents:Number(p.price_cents),stock:Number(p.stock),minStock:Number(p.min_stock),photoPath:p.photo_path||null,
  allowFractional:p.allow_fractional===undefined?undefined:p.allow_fractional===true,requiresPrescription:p.requires_prescription===true,
  ...(p.sale_lot!==undefined?{
   availableStock:Math.min(Number(p.stock),Number(p.sale_lot?.available)||0),
   lot:p.sale_lot?{number:p.sale_lot.lot_number,expiry:p.sale_lot.expires_on,quantity:Number(p.sale_lot.qty)}:null
  }:{}),
  ...(p.medicine?{medicine:{active:String(p.medicine.active_ingredient||''),strength:String(p.medicine.strength||''),
   form:String(p.medicine.dosage_form||''),pack:String(p.medicine.presentation||'')}}:{}),
  fiscalTreatment:p.fiscal_treatment||null,fiscalRateBps:p.fiscal_rate_bps===null||p.fiscal_rate_bps===undefined?null:Number(p.fiscal_rate_bps),fiscalExemptionReason:p.fiscal_exemption_reason||null
 })).filter(p=>p.id&&p.name&&Number.isSafeInteger(p.priceCents)&&p.priceCents>0&&Number.isFinite(p.stock));
 return {businessId:raw.business_id,branchId:raw.branch_id,role:raw.role,products,
  branchScopeLimited:raw.branch_scope_limited===true,
  branches:raw.branches.map(b=>({id:b.id,name:String(b.name||'')})),
  sessions:raw.cash_sessions.map(s=>({id:s.id,operatorId:s.operator_id,openedAt:s.opened_at,openingCash:Number(s.opening_cash_cents||0)})),
  sales:raw.recent_sales.map(s=>({id:s.id,amount:Number(s.total_cents),sellerId:s.seller_id,method:s.method,date:s.created_at})),
  generatedAt:raw.generated_at||null};
}
// Only apply an acknowledged, new sale to the current catalogue. A replay
// can refer to an older sale whose quantities have already been deducted.
export function productsAfterSale(products,request,result){
 if(!result?.sale_id||result.duplicate)return products;
 const quantities=new Map(request.items.map(line=>[line.product_id,line.quantity]));
 const remaining=(stock,sold)=>Math.max(0,Math.round((stock-sold)*1000)/1000);
 return products.map(product=>{
  const sold=quantities.get(product.id);
  if(!sold)return product;
  const next={...product,stock:remaining(product.stock,sold)};
  if(product.availableStock!=null)next.availableStock=remaining(product.availableStock,sold);
  if(product.lot){
   // Only the server can identify a replacement lot after dispensing.
   const quantity=remaining(product.lot.quantity,sold);
   next.lot=quantity?{...product.lot,quantity}:null;
   if(!quantity)next.availableStock=0;
  }
  return next;
 });
}
export function cartTotal(cart,products,discountCents=0){
 const byId=new Map(products.map(p=>[p.id,p]));
 const seen=new Set();
 let subtotal=0;
 for(const item of cart){
  const p=byId.get(item.productId);
  if(!p||seen.has(p.id))throw Error('product_unavailable');
  seen.add(p.id);
  const q=toQuantity(item.quantity,p.unit);
  if(q>p.stock)throw Error('stock_unavailable');
  validateSaleQuantity(p,q);
  subtotal+=Math.round(p.priceCents*q);
 }
 if(!Number.isSafeInteger(discountCents)||discountCents<0||(subtotal>0&&discountCents>=subtotal))throw Error('discount_invalid');
 return {subtotal,total:subtotal-discountCents};
}
const checkoutRejections=new Map(Object.entries({
 ...terminalErrors,
 insufficient_stock:'O stock mudou. Confira os artigos e ajuste as quantidades no carrinho.',
 insufficient_unexpired_lots:'Os lotes válidos não têm stock suficiente para esta venda. Confira os lotes em Inventário.',
 product_unavailable:'Um artigo deixou de estar disponível nesta filial. Confira o carrinho.',
 cash_session_unavailable:'A sessão de caixa desta venda já não está disponível. Abra ou confirme a sua sessão em Caixa.',
 cash_open_required:'Abra a sua sessão de caixa antes de concluir a venda.',
 payment_mismatch:'O total ou os pagamentos mudaram. Confira o valor da venda e acerte o pagamento.',
 invalid_payment:'A forma de pagamento foi recusada. Confira o método e os valores.',
 invalid_reference:'Confira a referência de pagamento.',
 integer_quantity_required:'Um artigo só pode ser vendido em unidades inteiras. Corrija a quantidade.',
 invalid_sale_item:'Confira os artigos e as quantidades antes de concluir.',
 discount_exceeds_sale:'O desconto deve ser inferior ao valor dos artigos.',
 debt_customer_required:'Seleccione um cliente activo para a venda a crédito.',
 debt_due_date:'Seleccione uma data de vencimento válida.',
 debt_blocked:'O cliente está bloqueado para novas vendas a crédito.',
 debt_overdue:'O cliente tem dívidas vencidas. Confira em Gestão de dívidas.',
 debt_limit:'O cliente atingiu o limite de crédito. Confira em Gestão de dívidas.',
 sale_permission:'O seu perfil não tem permissão para concluir vendas nesta filial.',
 shop_access_required:'Confira se tem acesso a este negócio antes de concluir a venda.',
 branch_unavailable:'A filial deixou de estar disponível. Confira a filial seleccionada.',
 branch_access_denied:'O seu perfil perdeu acesso a esta filial. Contacte o responsável pelo negócio.'
}));

export function checkoutRejection(error){
 return checkoutRejections.get(error?.detail)||null;
}

export function makeSaleRequest({businessId,branchId,sessionId,cart,products,discount='0',allocations,idempotencyKey,cashReceived='0'}){
 if(!Array.isArray(cart)||!cart.length||!Array.isArray(allocations))throw Error('cart_empty');
 const discountCents=toCents(discount);
 const totals=cartTotal(cart,products,discountCents);
 const methods=new Set();let paid=0,cash=0;
 const selected=allocations.map(({method,amount,reference=''})=>{
  if(!PAYMENT_METHODS.includes(method)||methods.has(method))throw Error('payment_invalid');
  methods.add(method);
  const cents=toCents(amount);
  if(cents<=0)throw Error('payment_invalid');
  if(method==='cash')cash=cents;
  paid+=cents;
  return {method,amount_cents:cents,reference:String(reference).slice(0,128)};
 });
 if(!selected.length||selected.length>PAYMENT_METHODS.length||paid!==totals.total)throw Error('payment_mismatch');
 const received=toCents(cashReceived);
 if(cash>received)throw Error('cash_short');
 return {business_id:businessId,branch_id:branchId,session_id:sessionId,idempotency_key:idempotencyKey,
  items:cart.map(item=>({product_id:item.productId,quantity:item.quantity})),
  discount_cents:discountCents,cash_received_cents:received,allocations:selected};
}
