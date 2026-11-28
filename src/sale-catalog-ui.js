import {esc} from './supabase-shop-core.js';
import {matchesSaleProduct} from './product-search.js';
import {categoryFilterValue,saleCatalogCategories,saleCatalogDraft,saleCategoryLabel,FAVORITE_PRODUCT_LIMIT,EMPTY_SALE_CATALOG} from './sale-catalog-preferences.js';

export function renderSaleCatalogFilters(products,preferences,filter){
 if(!products.length)return '';
 const settings=preferences||EMPTY_SALE_CATALOG;
 const categories=saleCatalogCategories(products,settings.categoryOrder);
 const favorites=new Set(settings.favoriteProductIds);
 const hasFavorites=products.some(product=>favorites.has(product.id));
 if(!hasFavorites&&categories.length===1)return '';
 const option=(value,label)=>'<option value="'+esc(value)+'"'+(value===filter?' selected':'')+'>'+esc(label)+'</option>';
 return '<label class="shop-catalog-filter">Filtrar produtos<select id="shop-sale-catalog-filter">'+
  option('','Todos os produtos')+(hasFavorites?option('favorites','★ Favoritos'):'')+
  categories.map(category=>option(categoryFilterValue(category),saleCategoryLabel(category))).join('')+'</select></label>';
}

export function renderFavoriteCandidates(products,draft,query){
 const selected=new Set(draft.favoriteProductIds);
 const matching=products.filter(product=>!selected.has(product.id)&&matchesSaleProduct(product,query));
 if(!matching.length)return '<p class="shop-help">Nenhum produto por adicionar nesta pesquisa.</p>';
 return matching.slice(0,12).map(product=>
  '<button type="button" data-catalog-favorite="'+esc(product.id)+'" aria-label="Adicionar '+esc(product.name)+' aos favoritos">'+
  '<span><strong>'+esc(product.name)+'</strong><small>'+esc(product.code)+'</small></span><span aria-hidden="true">＋</span></button>'
 ).join('')+(matching.length>12?'<p class="shop-help">Pesquise pelo nome ou código para encontrar outros produtos.</p>':'');
}

export function renderSaleCatalogSettings({branchName='',products=[],preferences,draft,query=''}){
 const heading='<section class="shop-box"><h3>Catálogo de venda</h3><p class="shop-help">Filial '+esc(branchName)+
  '. Os favoritos aparecem primeiro no ecrã de vendas. A ordem das categorias organiza os filtros e os restantes produtos.</p>';
 if(!preferences)return heading+'<p role="status">Não foi possível carregar a configuração. Sincronize os dados e tente novamente.</p></section>';
 if(!products.length)return heading+'<p class="shop-help">Adicione produtos a esta filial para configurar o catálogo.</p></section>';
 const settings=draft||saleCatalogDraft(preferences,products);
 const byId=new Map(products.map(product=>[product.id,product]));
 const categories=saleCatalogCategories(products,settings.categoryOrder);
 const selected=settings.favoriteProductIds.map(id=>{
  const product=byId.get(id);
  if(!product)return '';
  return '<li><span><strong>'+esc(product.name)+'</strong><small>'+esc(product.code)+'</small></span>'+
   '<button type="button" data-catalog-favorite="'+esc(id)+'" aria-label="Retirar '+esc(product.name)+' dos favoritos">Retirar</button></li>';
 }).join('');
 const categoryRows=categories.map((category,index)=>{
  const label=esc(saleCategoryLabel(category));
  const move=(direction,arrow,title,disabled)=>'<button type="button" data-catalog-move="'+direction+'" data-catalog-category="'+esc(category)+
   '" aria-label="'+title+' '+label+'"'+(disabled?' disabled':'')+'>'+arrow+'</button>';
  return '<li><strong>'+label+'</strong><div>'+
   move('up','↑','Subir',index===0)+move('down','↓','Descer',index===categories.length-1)+'</div></li>';
 }).join('');
 return heading+'<form id="shop-catalog-settings-form" class="shop-form">'+
  '<fieldset class="shop-catalog-settings-group"><legend>Favoritos ('+settings.favoriteProductIds.length+' de '+FAVORITE_PRODUCT_LIMIT+')</legend>'+
  (selected?'<ul class="shop-catalog-settings-list">'+selected+'</ul>':'')+
  '<label>Encontrar produtos para adicionar<input type="search" id="shop-catalog-favorite-search" autocomplete="off" value="'+esc(query)+'"></label>'+
  '<div id="shop-catalog-favorite-candidates" class="shop-catalog-candidates">'+renderFavoriteCandidates(products,settings,query)+'</div></fieldset>'+
  '<fieldset class="shop-catalog-settings-group"><legend>Ordem das categorias</legend>'+
  '<button type="button" data-catalog-order-reset'+(settings.categoryOrder.length?'':' disabled')+'>Usar ordem automática</button>'+
  '<ol class="shop-catalog-settings-list">'+categoryRows+'</ol></fieldset>'+
  '<button type="submit" class="shop-submit">Guardar catálogo</button></form></section>';
}
