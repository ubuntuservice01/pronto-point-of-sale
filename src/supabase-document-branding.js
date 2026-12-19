import {A4_MARGIN,PAPER_CSS,PRINT_BUTTON} from './pronto-document-format.js';
// Document identity is scoped to a business; all user-visible strings are escaped.
import {esc} from './supabase-shop-core.js';
import {renderShopAppearancePreview} from './shop-appearance.js';

export const DOCUMENT_LOGO_TYPES=Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
export const DOCUMENT_LOGO_MAX_BYTES=2*1024*1024;
export function documentLogoIssue(file){
 if(!Object.hasOwn(DOCUMENT_LOGO_TYPES,file?.type))return 'Escolha um logótipo em PNG, JPG ou WebP.';
 if(!file.size)return 'O ficheiro do logótipo está vazio.';
 if(file.size>DOCUMENT_LOGO_MAX_BYTES)return 'O logótipo excede 2 MB. Reduza o tamanho da imagem e tente novamente.';
 return '';
}

export const DOCUMENT_TEMPLATES=Object.freeze({modern:'Moderno',classic:'Clássico',compact:'Compacto'});
const color=(value,fallback)=>/^#[0-9a-fA-F]{6}$/.test(String(value||''))?String(value):fallback;
const clipped=(value,max)=>String(value??'').trim().slice(0,max);
export function normalizeDocumentBranding(raw={},fallbackName=''){
 const v=raw&&typeof raw==='object'?raw:{};
 return {
  displayName:clipped(v.display_name??v.displayName??fallbackName,120),
  nuit:String(v.nuit??'').trim(),
  phone:clipped(v.phone,48),address:clipped(v.address,220),email:clipped(v.email,180),
  primaryColor:color(v.primary_color??v.primaryColor,'#0E9384'),
  secondaryColor:color(v.secondary_color??v.secondaryColor,'#17354A'),
  template:Object.hasOwn(DOCUMENT_TEMPLATES,v.template)?v.template:'modern',
  footerNote:clipped(v.footer_note??v.footerNote,250),
  logoPath:clipped(v.logo_path??v.logoPath,180),
  appBrandingEnabled:(v.app_branding_enabled??v.appBrandingEnabled)===true,
 };
}
export function serializeDocumentBranding(branding){
 const b=normalizeDocumentBranding(branding);
 if(!b.displayName)throw Error('document_name_required');
 if(b.nuit&&!/^[0-9]{9}$/.test(b.nuit))throw Error('document_nuit_invalid');
 if(b.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))throw Error('document_email_invalid');
 return {display_name:b.displayName,nuit:b.nuit,phone:b.phone,address:b.address,email:b.email,
  primary_color:b.primaryColor,secondary_color:b.secondaryColor,template:b.template,
  footer_note:b.footerNote,logo_path:b.logoPath,app_branding_enabled:b.appBrandingEnabled};
}
export function renderDocumentBrandingSettings({branding,logoUrl='',businessName=''}={}){
 const b=normalizeDocumentBranding(branding,businessName);
 const label=(title,name,value,attr='')=>'<label>'+esc(title)+'<input name="'+name+'" value="'+esc(value)+'" '+attr+'></label>';
 const previewLogo=logoUrl?'<img src="'+esc(logoUrl)+'" alt="Logótipo actual do negócio" class="document-brand-logo" data-document-logo-current>':
  '<span class="document-brand-placeholder" data-document-logo-current>Logótipo</span>';
 return '<section class="shop-box document-brand-settings"><h2>Personalização do negócio</h2>'+
  '<p class="shop-help">Escolha a identidade dos documentos e, se desejar, aplique-a também ao ecrã da loja.</p>'+
  '<form id="shop-document-settings-form" class="shop-form" enctype="multipart/form-data">'+
  '<div class="document-brand-form-grid">'+
  '<div class="document-brand-fields">'+
  label('Nome comercial','display_name',b.displayName,'required maxlength="120"')+
  label('NUIT da empresa','nuit',b.nuit,'inputmode="numeric" maxlength="9" pattern="[0-9]{9}" title="Introduza os 9 dígitos do NUIT"')+
  label('Endereço','address',b.address,'maxlength="220"')+
  label('Contacto telefónico','phone',b.phone,'type="tel" maxlength="48"')+
  label('E-mail','email',b.email,'type="email" maxlength="180"')+
  '<div class="document-brand-colors">'+
  label('Cor principal','primary_color',b.primaryColor,'type="color"')+
  label('Cor secundária','secondary_color',b.secondaryColor,'type="color"')+'</div>'+
  '<label>Mensagem do rodapé<textarea name="footer_note" maxlength="250" rows="2" placeholder="Ex.: Obrigado pela preferência">'+esc(b.footerNote)+'</textarea></label>'+
  '</div><div class="document-brand-side"><div class="document-brand-upload">'+previewLogo+
  '<img class="document-brand-logo" data-document-logo-preview alt="Pré-visualização do logótipo seleccionado" hidden>'+
  '<label>Logótipo (PNG, JPG ou WebP, até 2 MB)<input type="file" name="document_logo" accept="image/png,image/jpeg,image/webp" aria-describedby="shop-document-logo-status"></label>'+
  '<p class="shop-help" id="shop-document-logo-status" role="status"></p>'+
  '<p class="shop-help">Se não escolher uma imagem nova, o logótipo actual será mantido.</p></div>'+
  '<fieldset class="document-brand-templates"><legend>Modelo de documento</legend>'+
  Object.entries(DOCUMENT_TEMPLATES).map(([value,title])=>
   '<label class="document-brand-choice"><input type="radio" name="template" value="'+value+'"'+(b.template===value?' checked':'')+'><span>'+esc(title)+'</span></label>').join('')+
  '</fieldset></div></div>'+
  '<fieldset class="shop-appearance-settings"><legend>Identidade visual da loja</legend>'+
  '<label class="shop-appearance-toggle"><input type="checkbox" name="app_branding_enabled"'+(b.appBrandingEnabled?' checked':'')+
  '> Aplicar o nome, o logótipo e as cores no ecrã da loja</label>'+
  '<p class="shop-help">A opção aplica-se a todas as filiais deste negócio. Pode desmarcá-la para voltar ao visual padrão do Pronto POS.</p>'+
  '<div id="shop-appearance-preview" aria-label="Pré-visualização da loja">'+
  renderShopAppearancePreview(b,logoUrl,businessName)+'</div></fieldset>'+
  '<div class="document-brand-actions"><button type="button" data-document-preview class="secondary">Pré-visualizar documento</button>'+
  '<button type="submit" class="shop-submit">Guardar personalização</button></div></form></section>';
}

function displayValue(value){
 const text=String(value??'');
 if(!/^\d{4}-\d{2}-\d{2}(?: a \d{4}-\d{2}-\d{2}| \d{2}:\d{2}(?::\d{2})?)?$/.test(text))return text;
 return text.replace(/(\d{4})-(\d{2})-(\d{2})/g,'$3/$2/$1');
}
const amount=/^[−+-]?[\d .,\u00a0\u202f]+(?:%| MT| MZN| [DC])?$/;
function sectionTable({title='Registos',columns=[],rows=[]}){
 const numeric=columns.map((name,i)=>/^(qtd\.?|quantidade|valor|total|preço|montante|débito|crédito|saldo|p\. unit|iva|desconto|taxa)\b/i.test(name)||
  (i>0&&rows.some(row=>amount.test(row[i]))&&rows.every(row=>!row[i]||row[i]==='—'||amount.test(row[i]))));
 const attr=i=>numeric[i]?' data-number':'';
 const wide=columns.length>=7;
 const sizing=columns.length===4&&numeric[1]&&numeric[3]?
  '<colgroup><col style="width:41%"><col style="width:14%"><col style="width:22%"><col style="width:23%"></colgroup>':'';
 return '<section class="document-section'+(wide?' wide':'')+'"><h2>'+esc(title)+'</h2>'+
  '<div class="table-scroll" style="--grid-min:'+Math.max(0,columns.length*90)+'px"><table>'+sizing+'<thead><tr>'+
  columns.map((name,i)=>'<th scope="col"'+attr(i)+'>'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'+
  (rows.length?rows.map(row=>'<tr>'+columns.map((_,i)=>'<td'+attr(i)+'>'+esc(displayValue(row?.[i]))+'</td>').join('')+'</tr>').join(''):
   '<tr class="document-empty"><td colspan="'+Math.max(1,columns.length)+'">Sem registos neste período</td></tr>')+
  '</tbody></table></div></section>';
}

const identityCSS=`
.document-head{border-top:3px solid var(--brand);display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:14px 0 16px;border-bottom:1px solid var(--line);break-inside:avoid}
.document-logo{width:64px;height:60px;object-fit:contain}
.document-business{flex:1;min-width:0}
.document-business h1{font-size:15pt;color:var(--deep);color:color-mix(in srgb,var(--deep) 55%,#11231d)}
.document-business p,.document-stamp,.document-subtitle,.document-foot,.document-note{font-size:9pt;color:var(--muted);line-height:1.5}
.document-business p{margin-top:3px}
.document-title{text-align:right;max-width:47%}
.document-title h2{font-size:17pt;letter-spacing:-.4pt}
.document-stamp{display:block;margin-top:4px}
.document-subtitle{margin-top:8px;break-after:avoid}
.document-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px;margin-top:12px}
.document-meta>div{padding:6px 0;border-bottom:1px solid #d8dfdc;break-inside:avoid}
.document-meta dt{font-size:9pt;color:var(--muted)}
.document-meta dd{font-size:10pt;margin:1px 0 0;font-weight:600}
.document-section{margin-top:18px}
.document-section h2{font-size:11pt;margin:0 0 6px}
.document-section table{font-size:9.5pt}
.document-section.wide table{font-size:8.5pt}
.document-section.wide :is(td,th){padding:5px 4px}
.document-empty td{text-align:center;color:var(--muted);padding:12px}
.document-summary{margin:16px 0 0 auto;width:min(100%,100mm);break-inside:avoid}
.document-summary th{width:56%;font-weight:400;background:white;color:var(--muted)}
.document-summary td{text-align:right;font-weight:600}
.document-summary .grand :is(td,th){font-size:12pt;background:#eaf3ef;border-top:2px solid var(--brand);color:#152e25;font-weight:600}
.document-note{margin-top:12px;break-inside:avoid;break-after:avoid}
.document-foot{padding-top:10px;border-top:1px solid var(--line);margin-top:20px;break-inside:avoid}
.document-foot b{color:var(--ink)}
.document-classic{font-family:"Times New Roman",Times,serif;font-size:11pt}
.document-classic .document-head{border-top:3px double var(--deep);border-bottom:3px double var(--deep)}
.document-classic th{background:#f5f6f5;color:var(--ink)}
.document-classic :is(h1,h2,b,strong,th,dd){font-weight:bold}
.document-compact .document-head{padding:8px 0}
.document-compact :is(.document-meta,.document-section,.document-summary,.document-foot){margin-top:8px}
.document-compact :is(th,td,.document-meta>div){padding:3px 5px}
.document-compact .document-meta{grid-template-columns:repeat(3,minmax(0,1fr))}
@media print{
 .document-landscape .document-head{padding:10px 0}
 .document-landscape .document-meta{grid-template-columns:repeat(4,minmax(0,1fr));margin:6px 0 0}
 .document-landscape :is(.document-section,.document-note,.document-foot){margin-top:10px}
 .document-landscape .document-foot{padding-top:6px}
 .document-landscape .document-section :is(th,td){padding:4px 5px}
}
@media screen and (max-width:600px){
 .document-head{flex-wrap:wrap;gap:10px}.document-logo{width:44px;height:44px}
 .document-title{max-width:none;width:100%;text-align:left}
 .document .document-meta{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}
 .document-title h2{font-size:15pt}
}
`;
export function brandedDocumentHTML({branding,logoUrl='',title='Documento',subtitle='',meta=[],sections=[],summary=[],scopeNote='',landscape=false,printButton=true}={}){
 const b=normalizeDocumentBranding(branding,'Pronto POS');
 const htmlLogo=logoUrl?'<img class="document-logo" src="'+esc(logoUrl)+'" alt="Logótipo de '+esc(b.displayName)+'">':'';
 const contacts=[b.nuit?'NUIT: '+b.nuit:'',b.address,[b.phone,b.email].filter(Boolean).join(' · ')].filter(Boolean);
 const css=`@page{size:A4${landscape?' landscape':''};margin:${A4_MARGIN}}${PAPER_CSS}
  :root{--brand:${b.primaryColor};--deep:${b.secondaryColor};--sheet:${landscape?'297mm':'210mm'}}
  ${identityCSS}`;
 const now=new Intl.DateTimeFormat('pt-PT',{timeZone:'Africa/Maputo',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());
 const metadata=meta.filter(item=>Array.isArray(item)&&item.length>=2).map(([name,value])=>
  '<div><dt>'+esc(name)+'</dt><dd>'+esc(displayValue(value).trim()||'—')+'</dd></div>').join('');
 return '<!doctype html><html lang="pt-MZ"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>'+css+'</style></head><body>'+
  (printButton?PRINT_BUTTON:'')+'<main class="document document-'+b.template+(landscape?' document-landscape':'')+'"><header class="document-head">'+htmlLogo+
  '<div class="document-business"><h1>'+esc(b.displayName)+'</h1>'+contacts.map(s=>'<p>'+esc(s)+'</p>').join('')+'</div>'+
  '<div class="document-title"><h2>'+esc(title)+'</h2><span class="document-stamp">Preparado em '+esc(now)+'</span></div></header>'+
  (subtitle?'<p class="document-subtitle">'+esc(subtitle)+'</p>':'')+
  (metadata?'<dl class="document-meta">'+metadata+'</dl>':'')+sections.map(sectionTable).join('')+
  (summary.length?'<table class="document-summary"><tbody>'+summary.map(([name,value])=>'<tr'+(/^(total|total a pagar|total da cotação|saldo em dívida)$/i.test(name)?' class="grand"':'')+'><th scope="row">'+esc(name)+'</th><td>'+esc(value)+'</td></tr>').join('')+'</tbody></table>':'')+
  (scopeNote?'<p class="document-note">'+esc(scopeNote)+'</p>':'')+
  '<footer class="document-foot"><b>'+esc(b.displayName)+'</b>'+(b.footerNote?' · '+esc(b.footerNote):'')+'</footer></main></body></html>';
}
