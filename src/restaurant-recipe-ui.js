import {esc,MONEY} from './supabase-shop-core.js';
import {prontoCard,prontoKPIGroup} from './ui/pronto-components.js';

const unitsFor=unit=>['kg','g'].includes(unit)?['kg','g']:['l','ml'].includes(unit)?['l','ml']:[unit];
const cost=value=>value==null?'Por apurar':MONEY(Number(value));
export function recipeMetrics(recipe,product){
 const portion=recipe?.portion_cost_cents==null?null:Number(recipe.portion_cost_cents);
 const price=Number(product?.priceCents);
 return {portion,margin:portion!=null&&price>0?(price-portion)/price*100:null,difference:portion!=null&&price>0?price-portion:null};
}
export function renderRecipeSlot(product){
 return prontoCard({title:'Ficha técnica',description:'Composição, rendimento e custo de ingredientes. Não movimenta stock.',
 bodyHTML:'<div data-recipe-panel data-recipe-product="'+esc(product.id)+'"><button class="shop-submit" type="button" data-recipe-open>Gerir ficha técnica</button><p class="shop-help">Apenas proprietário e gerente.</p></div>',className:'shop-box'});
}
export function mountRecipePanel(panel,{client,business,branch,product,products,isCurrent}){
 if(!panel||!product||typeof client.restaurantRecipe!=='function')return;
 const current=()=>panel.isConnected&&isCurrent()&&!client.isScreenLocked?.();
 let recipe=null,history=[],rows=[],yieldValue='1',busy=false,loaded=false,operation=null;
 const eligible=products.filter(p=>p.active&&p.id!==product.id);
 const msg=(t)=>{const node=panel.querySelector('[data-recipe-status]');if(node)node.textContent=t;};
 const readDraft=()=>{
  const form=panel.querySelector('[data-recipe-form]');if(!form)return;
  yieldValue=form.elements.namedItem('yield').value;
  rows=[...form.querySelectorAll('[data-recipe-row]')].map(row=>({product_id:row.querySelector('[data-recipe-ingredient]').value,
   quantity:row.querySelector('[data-recipe-quantity]').value,unit:row.querySelector('[data-recipe-unit]').value}));
 };
 const paint=()=>{
  if(!current())return;
  const m=recipeMetrics(recipe,product);
  const metrics=prontoKPIGroup({items:[{label:'Custo por porção',value:cost(m.portion)},{label:'Preço de venda actual',value:MONEY(product.priceCents)},
   {label:'Margem sobre ingredientes',value:m.margin==null?'Por apurar':m.margin.toFixed(1)+'%'},{label:'Diferença antes de IVA e despesas',value:cost(m.difference)}]});
  panel.innerHTML=metrics+'<p class="shop-help">Custos da versão guardada, não lucro líquido. Valores sem custo conhecido não são considerados gratuitos.</p>'+
   '<form class="shop-form" data-recipe-form><h4>'+(recipe?'Versão '+esc(recipe.revision):'Nova ficha técnica')+'</h4>'+
   '<label>Rendimento em porções<input name="yield" type="number" min="0.001" max="10000" step="0.001" required value="'+esc(yieldValue)+'"></label>'+
   rows.map((row,i)=>{
    const p=eligible.find(x=>x.id===row.product_id);const units=unitsFor(p?.unit||row.unit||'un');
    return '<fieldset data-recipe-row><legend>Ingrediente '+(i+1)+'</legend><label>Produto<select data-recipe-ingredient required><option value="">Seleccione</option>'+
     eligible.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===row.product_id?' selected':'')+'>'+esc(x.name)+' · '+esc(x.code)+'</option>').join('')+
     '</select></label><label>Quantidade<input data-recipe-quantity type="number" min="0.001" max="1000000" step="0.001" required value="'+esc(row.quantity)+'"></label>'+
     '<label>Unidade<select data-recipe-unit>'+units.map(u=>'<option value="'+esc(u)+'"'+(u===row.unit?' selected':'')+'>'+esc(u)+'</option>').join('')+'</select></label>'+
     '<button type="button" class="secondary" data-recipe-remove="'+i+'">Retirar ingrediente</button></fieldset>';
   }).join('')+'<button type="button" class="secondary" data-recipe-add'+(rows.length>=100?' disabled':'')+'>Adicionar ingrediente</button>'+
   '<button type="submit" class="shop-submit"'+(busy?' disabled':'')+'>Guardar nova versão</button></form>'+
   '<p role="status" data-recipe-status class="shop-help"></p><h4>Histórico (até 50 versões)</h4>'+
   (history.map(v=>'<p class="credit-line">Versão '+esc(v.revision)+' · '+esc(String(v.created_at||'').slice(0,10))+' · '+esc(cost(v.portion_cost_cents))+' por porção</p>').join('')||'<p class="shop-help">Sem versões anteriores.</p>');
 };
 const load=async()=>{
  if(busy||!current())return;busy=true;
  panel.innerHTML='<p role="status">A carregar ficha técnica…</p>';
  try{
   const [r,h]=await Promise.all([client.restaurantRecipe(business,branch,product.id,'get'),client.restaurantRecipe(business,branch,product.id,'history')]);
   if(!current())return;recipe=r.recipe;history=h.versions;rows=recipe?.ingredients?.map(x=>({product_id:x.product_id,quantity:String(x.quantity),unit:x.unit}))||[{product_id:'',quantity:'1',unit:'un'}];
   yieldValue=String(recipe?.yield_portions??1);loaded=true;busy=false;paint();
  }catch{if(current())panel.innerHTML='<p class="shop-error">Não foi possível carregar a ficha técnica.</p><button type="button" class="secondary" data-recipe-open>Tentar novamente</button>';}
  finally{busy=false;}
 };
 panel.addEventListener('click',event=>{
  const el=event.target.closest('button');if(!el)return;
  if(el.hasAttribute('data-recipe-open')){event.stopPropagation();void load();return;}
  if(!loaded||busy||!current())return;
  if(el.hasAttribute('data-recipe-add')){event.stopPropagation();readDraft();if(rows.length<100)rows.push({product_id:'',quantity:'1',unit:'un'});paint();}
  if(el.hasAttribute('data-recipe-remove')){event.stopPropagation();readDraft();rows.splice(Number(el.dataset.recipeRemove),1);paint();}
 });
 panel.addEventListener('change',event=>{
  if(!loaded||busy||!current()||!event.target.hasAttribute('data-recipe-ingredient'))return;
  event.stopPropagation();const index=[...panel.querySelectorAll('[data-recipe-row]')].indexOf(event.target.closest('[data-recipe-row]'));
  readDraft();rows[index].unit=eligible.find(p=>p.id===rows[index].product_id)?.unit||'un';paint();
 });
 panel.addEventListener('submit',async event=>{
  if(!event.target.matches('[data-recipe-form]'))return;
  event.preventDefault();event.stopPropagation();
  if(busy||!loaded||!current())return;
  readDraft();
  if(!rows.length||rows.some(r=>!eligible.some(p=>p.id===r.product_id)||!Number.isFinite(Number(r.quantity))||Number(r.quantity)<=0)||
   new Set(rows.map(r=>r.product_id)).size!==rows.length){msg('Seleccione ingredientes distintos e quantidades positivas.');return;}
  const data={expected_revision:recipe?.revision??0,yield:Number(yieldValue),ingredients:rows};
  const key=JSON.stringify(data);
  if(operation?.key!==key)operation={key,id:crypto.randomUUID()};
  busy=true;paint();msg('A guardar…');
  try{
   const result=await client.restaurantRecipe(business,branch,product.id,'save',{...data,operation_id:operation.id});
   if(!current())return;
   recipe=result.recipe;history=[recipe,...history.filter(v=>v.id!==recipe.id)].slice(0,50);operation=null;
   busy=false;paint();msg('Ficha técnica guardada.');
  }catch{if(current()){busy=false;paint();msg('Não foi possível guardar. Confirme os dados ou recarregue a ficha se a versão mudou.');}}
  finally{busy=false;}
 });
}
