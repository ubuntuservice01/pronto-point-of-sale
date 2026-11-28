import {esc} from './supabase-shop-core.js';

const defaultPrimary='#087F69';
const defaultSecondary='#17354A';
const rgb=hex=>[1,3,5].map(index=>Number.parseInt(hex.slice(index,index+2),16));
const luminance=hex=>rgb(hex).map(value=>value/255).map(value=>
 value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4
).reduce((sum,value,index)=>sum+value*[0.2126,0.7152,0.0722][index],0);
const foreground=hex=>luminance(hex)>0.179?'#000000':'#FFFFFF';
const headingColor=hex=>luminance(hex)<=1.05/4.5-0.05?hex:
 '#'+rgb(hex).map(value=>Math.floor(value*0.45).toString(16).padStart(2,'0')).join('');
const safeColor=(value,fallback)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;

export function shopAppearanceStyle(branding){
 if(branding?.appBrandingEnabled!==true)return '';
 const primary=safeColor(branding.primaryColor,defaultPrimary);
 const secondary=safeColor(branding.secondaryColor,defaultSecondary);
 return ' data-shop-appearance style="--shop-brand-primary:'+primary+
  ';--shop-brand-on-primary:'+foreground(primary)+
  ';--shop-brand-secondary:'+secondary+
  ';--shop-brand-on-secondary:'+foreground(secondary)+
  ';--shop-brand-heading:'+headingColor(secondary)+'"';
}

export function renderShopBrand(branding,logoUrl,businessName=''){
 const enabled=branding?.appBrandingEnabled===true;
 const label=enabled?(branding.displayName||businessName||'Pronto POS'):'Pronto POS';
 const customLogo=enabled&&logoUrl;
 return '<img src="'+esc(customLogo||'/icon.svg')+'" alt=""'+(customLogo?' data-shop-appearance-logo':'')+
  '><span class="shop-brand-name"><strong title="'+esc(label)+'">'+esc(label)+'</strong><small>'+
  esc(enabled?'Pronto POS':'O seu negócio na palma da mão')+'</small></span>';
}

export function renderShopAppearancePreview(branding,logoUrl,businessName=''){
 return '<div class="shop-appearance-preview"'+shopAppearanceStyle(branding)+'>'+
  '<div class="shop-brand">'+renderShopBrand(branding,logoUrl,businessName)+'</div>'+
  '<div class="shop-appearance-preview-actions"><span class="shop-appearance-preview-action">Vender</span>'+
  '<span class="shop-appearance-preview-selected">Caixa</span></div></div>';
}
