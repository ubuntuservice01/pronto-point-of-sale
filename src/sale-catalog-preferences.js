export const FAVORITE_PRODUCT_LIMIT=24;
export const EMPTY_SALE_CATALOG={favoriteProductIds:[],categoryOrder:[]};
const categoryOf=product=>product.category||'';
export const saleCategoryLabel=category=>category||'Sem categoria';
export const categoryFilterValue=category=>'category:'+category;

export function normalizeSaleCatalogPreferences(row){
 if(!row||!Array.isArray(row.favorite_product_ids)||!Array.isArray(row.category_order)||
   row.favorite_product_ids.length>FAVORITE_PRODUCT_LIMIT||
   [...row.favorite_product_ids,...row.category_order].some(value=>typeof value!=='string')){
  throw Error('sale_catalog_preferences_invalid');
 }
 return {favoriteProductIds:[...new Set(row.favorite_product_ids)],categoryOrder:[...new Set(row.category_order)]};
}

export function saleCatalogCategories(products,categoryOrder=[]){
 const current=new Set(products.map(categoryOf));
 const ordered=categoryOrder.filter(category=>current.delete(category));
 return [...ordered,...[...current].sort((a,b)=>saleCategoryLabel(a).localeCompare(saleCategoryLabel(b),'pt'))];
}

export function saleCatalogProducts(products,query,filter='',preferences=EMPTY_SALE_CATALOG){
 const {favoriteProductIds,categoryOrder}=preferences;
 const favorites=new Map(favoriteProductIds.map((id,index)=>[id,index]));
 const categories=new Map(categoryOrder.map((category,index)=>[category,index]));
 const normalise=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
 const search=normalise(String(query||'').trim());
 const matching=products.filter(product=>{
  if(filter==='favorites'&&!favorites.has(product.id))return false;
  if(filter.startsWith('category:')&&categoryFilterValue(categoryOf(product))!==filter)return false;
  if(!search)return true;
  const m=product.medicine;
  return normalise([product.name,product.code,m?.active,m?.strength,m?.form,m?.pack].join(' ')).includes(search);
 });
 if(!favorites.size&&!categories.size)return matching;
 return matching.sort((a,b)=>
  (favorites.get(a.id)??favorites.size)-(favorites.get(b.id)??favorites.size)||
  (categories.get(categoryOf(a))??categories.size)-(categories.get(categoryOf(b))??categories.size));
}

export function saleCatalogDraft(preferences,products){
 const validIds=new Set(products.map(product=>product.id));
 const categories=new Set(products.map(categoryOf));
 return {
  favoriteProductIds:preferences.favoriteProductIds.filter(id=>validIds.has(id)),
  categoryOrder:preferences.categoryOrder.filter(category=>categories.has(category))
 };
}
