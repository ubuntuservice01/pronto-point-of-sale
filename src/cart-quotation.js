import {cartTotal,MONEY,saleQuantityLabel,toCents} from './supabase-shop-core.js';
import {brandedDocumentHTML} from './supabase-document-branding.js';
import {calculateFiscalSale} from './fiscal.js';

// Reuse the checkout tax breakdown. A quotation never creates a sale or uses a fiscal series.
export function cartTaxBreakdown(cart,products,discount,fiscal){
 if(!fiscal?.settings)return null;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(fiscal.settings.effectiveFrom&&today<fiscal.settings.effectiveFrom)return null;
 const byId=new Map(products.map(p=>[p.id,p]));
 return calculateFiscalSale({settings:fiscal.settings,categoryRules:fiscal.rules||[],discountCents:toCents(discount),
  lines:cart.map(row=>{
   const product=byId.get(row.productId);
   return {product,grossCents:Math.round(product.priceCents*row.quantity)};
  })});
}

export function cartQuotationHTML({cart,products,discount='0',fiscal,branding,logoUrl,shop,branch,customer}){
 if(!cart.length)throw Error('empty_quote');
 const discountCents=toCents(discount);
 const {subtotal,total}=cartTotal(cart,products,discountCents);
 const catalogue=new Map(products.map(p=>[p.id,p]));
 const rows=cart.map(row=>{
  const p=catalogue.get(row.productId);
  if(p.active===false||!Number.isSafeInteger(p.priceCents)||p.priceCents<0)throw Error('product_unavailable');
  return [p.name,saleQuantityLabel(row.quantity,p.unit),MONEY(p.priceCents),MONEY(Math.round(p.priceCents*row.quantity))];
 });
 const summary=[['Subtotal',MONEY(subtotal)]];
 if(discountCents)summary.push(['Desconto','−'+MONEY(discountCents)]);
 if(fiscal?.settings?.taxRegime==='vat_registered'){
  const tax=cartTaxBreakdown(cart,products,discount,fiscal);
  if(tax?.totalCents===total)summary.push(['Valor sem IVA',MONEY(tax.netCents)],['IVA incluído',MONEY(tax.vatCents)]);
 }
 summary.push(['Total',MONEY(total)]);
 return brandedDocumentHTML({branding:branding?.displayName?branding:{...branding,displayName:shop},logoUrl,
  title:'Cotação',subtitle:'Proposta de preços em meticais (MT)',
  meta:[['Cliente',customer?.name||'Cliente ocasional'],['Filial',branch||shop]],
  sections:[{title:'Artigos',columns:['Descrição','Qtd.','Preço unitário','Total'],rows}],summary,
  scopeNote:'Cotação sem valor fiscal. Não confirma pagamento nem reserva de stock.'});
}
