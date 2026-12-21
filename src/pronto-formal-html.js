// Print the precise same page boundaries and page numbers as the offline PDF.
import {PRINT_BUTTON,FORMAL_FONT} from './pronto-document-format.js';
import {publicationSheets} from './pronto-formal-pdf.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function element(item){
 const {kind,x,y,colour}=item;
 if(kind==='rule')return '<path d="M'+x+' '+y+' H'+item.to+'" stroke-width="'+item.weight+'" stroke="'+colour+'"/>';
 if(kind==='strip')return '<rect x="'+x+'" y="'+y+'" width="'+item.width+'" height="'+item.h+'" fill="'+colour+'"/>';
 if(kind==='box')return '<rect x="'+x+'" y="'+y+'" width="9" height="9" fill="none" stroke-width=".75" stroke="'+colour+'"/>';
 if(kind==='mark')return '<path fill="'+colour+'" fill-rule="evenodd" transform="translate('+x+' '+y+') scale(.86)" d="M3 2H23C38.33 2 38.33 25 23 25H13L3 35ZM13 10V17H22C26.67 17 26.67 10 22 10Z"/>';
 return '<text x="'+x+'" y="'+y+'" fill="'+colour+'" font-size="'+item.size+'"'+
  (item.bold?' font-weight="bold"':'')+(item.italic?' font-style="italic"':'')+'>'+esc(item.text)+'</text>';
}
const css=`
@page{size:A4;margin:0}
body{margin:0;font-family:${FORMAL_FONT}}
svg{display:block;background:white;width:100%;height:auto}
@media screen{
 body{max-width:210mm;margin:auto;background:#eef1ef}
 svg{margin:12px auto}
 button{position:sticky;top:0;width:100%;min-height:44px;font:600 14px sans-serif;cursor:pointer;background:#006448;color:white;border:0}
}
@media print{
 body>button{display:none}
 svg{width:210mm;height:296.9mm;break-inside:avoid}
 svg+svg{break-before:page}
}
`;
export function formalDocumentHTML(doc,{printButton=true}={}){
 const body=publicationSheets(doc).map((page,i)=>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595.28 841.89" aria-label="Página '+(i+1)+'">'+page.map(element).join('')+'</svg>'
 ).join('');
 return '<!doctype html><html lang="pt-MZ"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>'+esc(doc.title)+'</title><style>'+css+'</style></head><body>'+(printButton?PRINT_BUTTON:'')+
  '<main class="formal-frame">'+body+'</main></body></html>';
}
