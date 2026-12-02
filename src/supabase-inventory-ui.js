import {catalogControls} from './ui/pronto-catalog-controls.js';
// Authenticated inventory administration and alerts. Snapshot from protected RPC.
import {esc,MONEY,UNIT_OPTIONS} from './supabase-shop-core.js';
import {allowsFractionalSale} from './sale-by-value.js';
import {renderMedicineFields} from './pharmacy.js';
import {pharmacyExpiryBuckets} from './pharmacy-batches.js';
const qty=x=>new Intl.NumberFormat('pt-PT',{maximumFractionDigits:3}).format(Number(x)||0);
const str=x=>String(x??'');
const field=(name,label,value='',attrs='')=>'<label>'+esc(label)+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>';
const box=(title,body,note='')=>'<section class="shop-box"><h3>'+esc(title)+'</h3>'+(note?'<p class="shop-help">'+esc(note)+'</p>':'')+body+'</section>';
export function normalizeInventorySnapshot(raw){
 if(!raw||!Array.isArray(raw.products)||!Array.isArray(raw.batches)||!Array.isArray(raw.movements)||!Array.isArray(raw.suggestions))throw Error('inventory_snapshot_invalid');
 return {
  products:raw.products.map(p=>({id:p.id,name:str(p.name),code:str(p.code),category:str(p.category),
   unit:str(p.unit),priceCents:Number(p.price_cents),stock:Number(p.stock),minStock:Number(p.min_stock),
   revision:Number(p.revision),active:p.active===true,photoPath:p.photo_path||null,
   allowFractional:p.allow_fractional===undefined?undefined:p.allow_fractional===true,
   ...(p.medicine?{medicine:p.medicine}:{})})), 
  batches:raw.batches.map(b=>({id:b.id,productId:b.product_id,lot:str(b.lot_number),
   expiry:b.expires_on,qty:Number(b.qty),unitCost:Number(b.unit_cost_cents||0)})),
  movements:raw.movements.map(m=>({id:m.id,productId:m.product_id,kind:m.kind,
   delta:Number(m.qty_delta),reason:str(m.reason),date:m.created_at})),
  suggestions:raw.suggestions.map(x=>({productId:x.product_id,name:str(x.name),
   available:Number(x.available_qty),minimum:Number(x.min_stock),sold30:Number(x.sold_last_30_days),
   suggested:Number(x.suggested_qty),low:x.low_stock===true})),
  today:raw.today,generatedAt:raw.generated_at
 };
}
export function inventoryAlerts(inventory,days=30){
 if(!inventory)return {low:[],expiring:[],expired:[],suggestions:[]};
 const d=new Date(String(inventory.today)+'T12:00:00Z');
 const dateLimit=new Date(d.getTime()+Math.max(1,Math.min(365,days))*86400000).toISOString().slice(0,10);
 return {
  low:inventory.suggestions.filter(x=>x.low),
  expiring:inventory.batches.filter(x=>x.qty>0&&x.expiry&&x.expiry>=inventory.today&&x.expiry<=dateLimit),
  expired:inventory.batches.filter(x=>x.qty>0&&x.expiry&&x.expiry<inventory.today),
  suggestions:inventory.suggestions.filter(x=>x.suggested>0)
 };
}
// One notification per actionable low-stock product or expiring/expired stock lot.
// The numbers are derived only from the authenticated, branch-scoped inventory snapshot.
export function inventoryNotificationSummary(inventory,days=30,businessType='general'){
 const alerts=inventoryAlerts(inventory,days);
 const pharmacy=businessType==='pharmacy'?pharmacyExpiryBuckets(inventory):null;
 const products=inventory?.products||[];
 const name=productId=>products.find(p=>p.id===productId)?.name||'Produto';
 const items=[
  ...(pharmacy?pharmacy.expired:alerts.expired).filter(batch=>batch.qty>0).map(batch=>({kind:'expired',title:'Produto vencido',detail:name(batch.productId)+' · Lote '+(batch.lot||'Sem número')+' · Validade '+batch.expiry})),
  ...alerts.low.map(product=>({kind:'low',title:'Stock baixo',detail:product.name+' · Disponível '+qty(product.available)+' / mínimo '+qty(product.minimum)})),
  ...(pharmacy?[...pharmacy.days30,...pharmacy.days60,...pharmacy.days90]:alerts.expiring).filter(batch=>batch.qty>0).map(batch=>({kind:'expiring',title:'Validade próxima',detail:name(batch.productId)+' · Validade '+batch.expiry}))
 ];
 return {total:items.length,items,low:alerts.low.length,expiring:items.filter(item=>item.kind==='expiring').length,expired:items.filter(item=>item.kind==='expired').length};
}
const options=items=>items.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.code)+'</option>').join('');
export function renderInventoryView({view,inventory,role,selectedProductId='',alertDays=30,query='',businessType='general'}) {
 if(!inventory)return box('Inventário','<p></p>');
 const products=inventory.products.filter(p=>(p.name+' '+p.code+' '+(p.medicine?.active_ingredient||'')).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const chosen=inventory.products.find(p=>p.id===selectedProductId);
 const alert=inventoryAlerts(inventory,alertDays);
 if(view==='alerts'||view==='shopping_list'){
  const pharmacy=businessType==='pharmacy'?pharmacyExpiryBuckets(inventory):null;
  const group=(title,rows)=>'<h4>'+title+' ('+rows.length+')</h4>'+(rows.length?rows.map(x=>'<div class="credit-line"><strong>'+esc(inventory.products.find(p=>p.id===x.productId)?.name||'Produto')+'</strong> · Lote '+esc(x.lot||'Sem número')+' · '+esc(x.expiry||'Sem data')+' · '+qty(x.qty)+' unidade(s)</div>').join(''):'<p class="shop-help">Sem lotes nesta situação.</p>');
  const pharmacyPanel=pharmacy?box('💊 Alertas de medicamentos por validade',
   '<p class="shop-help">Controlo por data de Moçambique. Os lotes vencidos (incluindo os que vencem hoje) não podem ser vendidos.</p>'+
   group('Vencidos — retirar da área de venda',pharmacy.expired)+
   group('Vencem nos próximos 30 dias',pharmacy.days30)+
   group('Vencem entre 31 e 60 dias',pharmacy.days60)+
   group('Vencem entre 61 e 90 dias',pharmacy.days90)+
   group('Lotes sem validade — verificar histórico',pharmacy.undated),
   'Os lotes vencidos devem ser separados fisicamente; a baixa de stock é uma operação registada no Inventário.') :'';
  const table=alert.suggestions.map(x=>{
   const p=inventory.products.find(p=>p.id===x.productId);
   return '<tr><td>'+esc(x.name)+'</td><td>'+qty(x.available)+' '+esc(p?.unit||'')+'</td>'+
    '<td>'+qty(x.sold30)+'</td><td><strong>'+qty(x.suggested)+'</strong></td></tr>';
  }).join('');
  return '<div class="shop-two">'+pharmacyPanel+box('Alertas inteligentes',
   '<label>Dias de antecedência<select id="shop-alert-days">'+[7,15,30,60,90].map(v=>
    '<option value="'+v+'"'+(v===alertDays?' selected':'')+'>'+v+' dias</option>').join('')+'</select></label>'+
   '<p class="credit-warning">'+alert.low.length+' artigo(s) com stock baixo · '+alert.expiring.length+
   ' lote(s) a vencer · '+alert.expired.length+' lote(s) vencido(s).</p>'+
   '<h4>Stock baixo</h4>'+alert.low.slice(0,100).map(x=>'<div class="credit-line">'+esc(x.name)+
    ' · Disponível '+qty(x.available)+' / mínimo '+qty(x.minimum)+'</div>').join('')+
   '<h4>Validades próximas</h4>'+alert.expiring.map(x=>'<div class="credit-line">'+
    esc(inventory.products.find(p=>p.id===x.productId)?.name||'Produto')+' · '+esc(x.expiry)+
    ' · '+qty(x.qty)+'</div>').join('')+
   '<h4>Produtos vencidos</h4>'+alert.expired.map(x=>'<div class="credit-line">'+
    esc(inventory.products.find(p=>p.id===x.productId)?.name||'Produto')+' · '+esc(x.expiry)+
    ' · '+qty(x.qty)+' (não disponível para venda)</div>').join(''),
   'A validade e disponibilidade são verificadas pelo servidor; o utilizador deve separar produtos vencidos fisicamente.')+
   box('Lista automática de compras',
    '<p class="shop-help">Sugestões para cerca de 14 dias de vendas, considerando o consumo dos últimos 30 dias, stock disponível não vencido e stock mínimo. É uma estimativa, não uma encomenda.</p>'+
    '<div class="credit-list"><table class="shop-table"><thead><tr><th>Produto</th><th>Disponível</th><th>Vendas 30 dias</th><th>Comprar</th></tr></thead><tbody>'+table+'</tbody></table></div>'+
    '<div class="document-export-actions"><button type="button" data-inventory-xlsx class="shop-submit">Exportar sugestões Excel</button><button type="button" data-inventory-export class="secondary">Exportar CSV</button></div>',
    'Reveja e confirme quantidades antes de comprar. O sistema não envia encomendas automaticamente.')+'</div>';
 }
 return '<div class="shop-two">'+box('Produtos e inventário',
  '<button type="button" data-stock-conference-open class="shop-submit">📋 Conferência física · Excel / PDF</button>'+
  '<label>Pesquisar produto<input id="shop-inventory-search" type="search" value="'+esc(query)+'" placeholder="Nome ou código"></label>'+
  '<div class="credit-list">'+products.slice(0,300).map(p=>
   '<button type="button" class="credit-list-item" data-inventory-select="'+esc(p.id)+'"><strong>'+
   esc(p.name)+'</strong><small>'+esc(p.code)+' · '+qty(p.stock)+' '+esc(p.unit)+
   ' · '+(p.active?'Activo':'Inactivo')+'</small></button>').join('')+'</div>'+
  '<h4>Movimentos de stock</h4>'+inventory.movements.slice(0,50).map(m=>
   '<div class="credit-line">'+esc(inventory.products.find(p=>p.id===m.productId)?.name||'Produto')+
   ' · '+qty(m.delta)+' · '+esc(m.kind)+' · '+esc(m.reason)+'</div>').join(''),
  'Inventário autorizado por filial. Todas as alterações ficam registadas.')+
  box(chosen?'Gerir '+chosen.name:'Seleccionar produto',chosen?
   '<form data-shop-form="photo_upload" class="shop-form">'+
    '<h4>Fotografia do produto</h4>'+
    '<input type="hidden" name="product_id" value="'+esc(chosen.id)+'">'+
    '<input type="hidden" name="revision" value="'+esc(chosen.revision)+'">'+
    (chosen.photoPath?'<img class="shop-product-photo shop-photo-preview" data-shop-product-photo="'+esc(chosen.photoPath)+'" alt="Fotografia de '+esc(chosen.name)+'" loading="lazy">':
     '<p class="shop-error">Sem fotografia: envie uma imagem para activar este produto.</p>')+
    '<label>Escolher imagem ou fotografar (JPEG, PNG ou WebP até 3 MB)'+
    '<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" capture="environment" required></label>'+
    '<button class="shop-submit" type="submit">Guardar fotografia</button></form>'+
   (businessType==='pharmacy'&&['owner','manager'].includes(role)?
    '<form data-shop-form="medicine_upsert" class="shop-form"><input type="hidden" name="product_id" value="'+esc(chosen.id)+'">'+
    (chosen.medicine?'':'<p class="shop-error">Ficha farmacêutica ainda não preenchida.</p>')+
    renderMedicineFields(chosen.medicine||{})+
    '<button class="shop-submit" type="submit">Guardar ficha do medicamento</button></form>':'')+
   (['owner','manager'].includes(role)?
    '<form data-shop-form="product_update" class="shop-form"><input type="hidden" name="product_id" value="'+esc(chosen.id)+'">'+
    '<input type="hidden" name="revision" value="'+esc(chosen.revision)+'">'+
    field('name','Nome',chosen.name,'required maxlength="200"')+
    field('category','Categoria',chosen.category,'required maxlength="100"')+
    '<label>Unidade<select name="unit">'+UNIT_OPTIONS.map(u=>'<option value="'+esc(u)+'"'+(u===chosen.unit?' selected':'')+'>'+esc(u)+'</option>').join('')+'</select></label>'+
    '<label class="fractional-control"><input type="checkbox" name="allow_fractional" '+(allowsFractionalSale(chosen)?'checked':'')+' '+(allowsFractionalSale({...chosen,allowFractional:true})?'':'disabled')+'> Permite venda fraccionada</label>'+
    '<p class="shop-help">Apenas artigos divisíveis, como kg, litro e metro. Quando desligada, a quantidade deve ser inteira.</p>'+
    field('price','Preço de venda (MT)',(chosen.priceCents/100).toFixed(2),'required type="number" min="0.01" step="0.01"')+
    '<label><input type="checkbox" name="price_excludes_vat"> O valor introduzido acima é sem IVA</label><p class="shop-help">Por defeito o campo contém o preço final actual. Para introduzir um preço líquido, substitua o valor e marque esta opção. O servidor aplica a regra fiscal e guarda o preço final de venda.</p>'+
    field('min_stock','Stock mínimo',chosen.minStock,'required type="number" min="0" step="0.001"')+
    '<label>Tratamento fiscal do artigo<select name="fiscal_treatment"><option value="">Usar regra da categoria</option>'+[['standard','Taxa normal'],['reduced','Taxa reduzida'],['exempt','Isento'],['out_of_scope','Fora do âmbito'],['custom','Taxa personalizada']].map(([v,l])=>'<option value="'+v+'"'+(chosen.fiscalTreatment===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
    field('fiscal_rate','Taxa de IVA (%)',chosen.fiscalRateBps===null?'':(chosen.fiscalRateBps/100).toFixed(2),'type="number" min="0" max="30" step="0.01"').replace(' required>','>')+
    field('fiscal_exemption_reason','Motivo da isenção',chosen.fiscalExemptionReason||'','maxlength="250"').replace(' required>','>')+
    '<label><input type="checkbox" name="active" '+(chosen.active?'checked':'')+'> Activo para venda</label>'+
    '<button class="shop-submit" type="submit">Guardar alterações</button></form>':'')+
   (['owner','manager'].includes(role)?catalogControls({kind:'product',id:chosen.id,active:chosen.active,revision:chosen.revision}):'')+
   (businessType==='pharmacy'?'':'<h4>Conferência e ajuste físico</h4><form data-shop-form="inventory_count" class="shop-form">'+
    '<input type="hidden" name="product_id" value="'+esc(chosen.id)+'">'+
    '<input type="hidden" name="revision" value="'+esc(chosen.revision)+'">'+
    field('counted_qty','Quantidade contada',chosen.stock,'required type="number" min="0" step="0.001"')+
    field('reason','Motivo da conferência','','required minlength="3" maxlength="180"')+
    '<button class="shop-submit" type="submit">Confirmar inventário físico</button></form>')+
   '<form data-shop-form="inventory_adjust" class="shop-form"><h4>'+(businessType==='pharmacy'?'Retirar stock danificado ou vencido':'Ajuste de stock com motivo')+'</h4>'+ 
   (businessType==='pharmacy'?'<p class="shop-help">Para entradas de medicamentos utilize Receber stock, com lote e validade obrigatórios. Neste formulário apenas são permitidas baixas justificadas.</p>':'')+
    '<input type="hidden" name="product_id" value="'+esc(chosen.id)+'">'+
    '<input type="hidden" name="revision" value="'+esc(chosen.revision)+'">'+
    field('delta',businessType==='pharmacy'?'Quantidade a retirar (valor negativo)':'Quantidade (+ entrada; - quebra)','','required type="number" step="0.001"'+(businessType==='pharmacy'?' max="-0.001"':''))+
    field('reason','Justificação','','required minlength="3" maxlength="180"')+
    (businessType==='pharmacy'?'':'<label>Validade em caso de entrada<input type="date" name="expires_on"></label>')+
    '<button class="shop-submit" type="submit">Registar ajuste</button></form>'+
   '<h4>Lotes disponíveis</h4>'+inventory.batches.filter(b=>b.productId===chosen.id)
    .map(b=>'<div class="credit-line">'+esc(b.lot||'Sem número')+' · '+qty(b.qty)+
     ' · Validade '+esc(b.expiry||'Sem data')+'</div>').join(''):
   '<p class="shop-help">Escolha um produto à esquerda.</p>',
  'As alterações de preços exigem proprietário ou gerente. Não altere a unidade de um artigo com stock ou histórico.')+'</div>';
}
export function shoppingListCSV(inventory){
 const rows=[['Produto','Disponível','Vendido_30_dias','Quantidade_sugerida']];
 for(const x of inventoryAlerts(inventory).suggestions)rows.push([x.name,String(x.available),String(x.sold30),String(x.suggested)]);
 return '\uFEFF'+rows.map(row=>row.map(value=>{const raw=String(value);const safe=/^[\s]*[=+@\-\t\r]/.test(raw)?"'"+raw:raw;return '"'+safe.replace(/"/g,'""')+'"';}).join(';')).join('\r\n');
}
