import {paginatePublication} from './pronto-institutional.js';
// Offline text PDF with standard Times fonts, WinAnsi, A4 and explicit page margins.
import {A4_MARGIN} from './pronto-document-format.js';
const W=595.28,H=841.89,M=parseFloat(A4_MARGIN)*72/25.4;
const special={'€':128,'…':133,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'™':153,'Œ':140,'œ':156,'Ÿ':159};
// Standard PDF Times-Roman and Times-Bold WinAnsi glyph widths (1/1000 em).
const ROMAN=[250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541,350,500,350,333,500,444,1000,500,500,333,1000,556,333,889,350,611,350,350,333,333,444,444,350,500,1000,333,980,389,333,722,350,444,722,250,333,500,500,500,500,200,500,333,760,276,500,564,333,760,333,400,564,300,300,333,500,453,250,333,300,310,500,750,750,750,444,722,722,722,722,722,722,889,667,611,611,611,611,333,333,333,333,722,722,722,722,722,722,722,564,722,722,722,722,722,722,556,500,444,444,444,444,444,444,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,564,500,500,500,500,500,500,500,500],BOLD=[250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520,350,500,350,333,500,500,1000,500,500,333,1000,556,333,1000,350,667,350,350,333,333,500,500,350,500,1000,333,1000,389,333,722,350,444,722,250,333,500,500,500,500,220,500,333,747,300,500,570,333,747,333,400,570,300,300,333,556,540,250,333,300,330,500,750,750,750,500,722,722,722,722,722,722,1000,722,667,667,667,667,389,389,389,389,722,722,778,778,778,778,778,570,778,722,722,722,722,722,611,556,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,500,556,500] ;
function clean(text){return String(text).normalize('NFC').replace(/→/g,'->').replace(/←/g,'<-').replace(/✓/g,'OK').replace(/−/g,'-').replace(/[\u00a0\u202f]/g,' ');}
function codeOf(c){
 const n=c.charCodeAt(0),code=Object.hasOwn(special,c)?special[c]:n;
 if(code<32||code>255||(n>=127&&n<=159))throw Error('pdf_unsupported_character');return code;
}
function hex(text){return '<'+Array.from(clean(text),c=>codeOf(c).toString(16).padStart(2,'0')).join('')+'>';}
function textWidth(text,size,bold=false){const widths=bold?BOLD:ROMAN;return Array.from(clean(text)).reduce((n,c)=>n+widths[codeOf(c)-32],0)*size/1000;}
function wrap(text,width,size=12,bold=false){
 const result=[];
 for(const p of clean(text).replace(/\r\n?/g,'\n').split('\n')){
  if(!p.trim()){result.push('');continue;}
  let line='';
  for(const word of p.trim().split(/\s+/)){
   if(line&&textWidth(line+' '+word,size,bold)<=width){line+=' '+word;continue;}
   if(line){result.push(line);line='';}
   if(textWidth(word,size,bold)<=width){line=word;continue;}
   for(const c of word){
    if(line&&textWidth(line+c,size,bold)>width){result.push(line);line='';}
    line+=c;
   }
  }
  if(line)result.push(line);
 }
 return result;
}
export const publicationSheets=doc=>paginatePublication(doc,{W,H,M,wrap,textWidth});
function publicationCommands(items){
 const num=n=>n.toFixed(2);
 return items.map(item=>{
  const {kind,x,y,colour}=item;
  const rgb=colour.slice(1).match(/../g).map(v=>(parseInt(v,16)/255).toFixed(4)).join(' ');
  const at=num(x)+' '+num(H-y);
  if(kind==='rule')return rgb+' RG '+item.weight+' w '+at+' m '+num(item.to)+' '+num(H-y)+' l S';
  if(kind==='strip')return rgb+' rg '+num(x)+' '+num(H-y-item.h)+' '+num(item.width)+' '+num(item.h)+' re f';
  if(kind==='box')return rgb+' RG 0.75 w '+num(x)+' '+num(H-y-9)+' 9 9 re S';
  if(kind==='mark')return 'q '+rgb+' rg 0.86 0 0 -0.86 '+at+' cm 3 2 m 23 2 l 38.33 2 38.33 25 23 25 c 13 25 l 3 35 l h 13 10 m 13 17 l 22 17 l 26.67 17 26.67 10 22 10 c h f* Q';
  return rgb+' rg BT /'+(item.italic?'F3':item.bold?'F2':'F1')+' '+item.size+' Tf 1 0 0 1 '+at+' Tm '+hex(item.text)+' Tj ET';
 });
}
export function textDocumentPDF(doc){
 if(doc.cover)return encodePDF(publicationSheets(doc).map(publicationCommands),true);
 return standardPDF(doc);
}
function standardPDF({title,subtitle='',paragraphs=[],signature=false,compact=false,watermark=''}){
 const pages=[];let page=[],y=H-M-36;
 const ink='0.09 0.16 0.14 rg',green='0.00 0.35 0.27 rg',muted='0.26 0.34 0.31 rg';
 const leftEdge=M+13,rightEdge=W-M-13;
 const rule=(y,weight,color)=>weight+' w '+color+' RG '+leftEdge+' '+y.toFixed(2)+' m '+rightEdge+' '+y.toFixed(2)+' l S';
 const next=()=>{pages.push(page);page=[];y=H-M-39;};
 const line=(s,{size=12,bold=false,center=false,space=18,color=ink}={})=>{
  if(y<M+34)next();
  const x=center?Math.max(M+13,(W-textWidth(s,size,bold))/2):M+13;
  page.push(color,'BT /'+(bold?'F2':'F1')+' '+size+' Tf 1 0 0 1 '+x.toFixed(2)+' '+y.toFixed(2)+' Tm '+hex(s)+' Tj ET');
  y-=space;
 };
 const table=(columns,rows,ratios)=>{
  const n=columns?.length;
  if(!Number.isInteger(n)||n<2||n>8||!Array.isArray(rows)||rows.some(r=>!Array.isArray(r)||r.length!==n))throw Error('pdf_table_invalid');
  const weights=ratios??(n===2?[.32,.68]:Array(n).fill(1/n));
  if(weights.length!==n||weights.some(w=>!Number.isFinite(w)||w<=0))throw Error('pdf_table_invalid');
  const x=M+13,width=W-2*M-26,sum=weights.reduce((a,b)=>a+b,0);
  const widths=weights.map(w=>width*w/sum),offsets=widths.map((_,i)=>widths.slice(0,i).reduce((a,b)=>a+b,0));
  const font=n>3?8.5:10,step=compact?12:15,pad=compact?9:10;
  const draw=(values,header=false)=>{
   const total=n===2&&!header&&/^Total(?: liquidado| a rectificar| da compra)?$/i.test(String(values[0]));
   const bold=header||total;
   const cells=values.map((v,i)=>wrap(String(v??''),Math.max(font,widths[i]-10),font,bold));
   const count=Math.max(...cells.map(c=>c.length),1);
   if(header&&count*step+pad>H-2*M-110)throw Error('pdf_table_invalid');
   let moved=false;
   for(let start=0;start<count;){
    const room=Math.floor((y-M-38-pad)/step);
    // Keep normal rows together. Split only rows too tall for a fresh page.
    if(!start&&!header&&!moved&&count>room&&count*step+pad<H-2*M-140){moved=true;next();draw(columns,true);continue;}
    if(room<1){next();if(!header)draw(columns,true);continue;}
    const take=Math.min(count-start,room),height=take*step+pad,top=y+3,base=top-height;
    if(bold)page.push((total?'0.87 0.94 0.91 rg ':'0.92 0.95 0.94 rg ')+x.toFixed(2)+' '+base.toFixed(2)+' '+width.toFixed(2)+' '+height.toFixed(2)+' re f');
    page.push('0.45 w 0.67 0.74 0.71 RG '+x.toFixed(2)+' '+base.toFixed(2)+' '+width.toFixed(2)+' '+height.toFixed(2)+' re S');
    for(const offset of offsets.slice(1))page.push((x+offset).toFixed(2)+' '+base.toFixed(2)+' m '+(x+offset).toFixed(2)+' '+top.toFixed(2)+' l S');
    page.push(bold?green:ink);
    cells.forEach((arr,col)=>{for(let i=0;i<take;i++){
     if(arr[start+i]===undefined)continue;
     const s=arr[start+i],right=!header&&/^-?[\d .,\u00a0\u202f]+(?:%| MT)?$/.test(s);
     // Align numeric values using measured glyph widths.
     const left=x+offsets[col]+5,tx=right?Math.max(left,x+offsets[col]+widths[col]-5-textWidth(s,font,bold)):left;
     page.push('BT /'+(bold?'F2':'F1')+' '+font+' Tf 1 0 0 1 '+tx.toFixed(2)+' '+(top-font-5-i*step).toFixed(2)+' Tm '+hex(s)+' Tj ET');
    }});
    y=base-3;start+=take;
    if(start<count){next();if(!header)draw(columns,true);}
   }
  };
  if(y<M+105)next();draw(columns,true);rows.forEach(row=>draw(row));y-=compact?15:18;
 };
 wrap(title,W-2*M-26,18,true).forEach(s=>line(s,{size:18,bold:true,space:23}));
 if(subtitle)wrap(subtitle,W-2*M-26,10,!!watermark).forEach(s=>line(s,{size:10,bold:!!watermark,color:watermark?green:muted,space:15}));
 page.push(rule(y+4,.6,'0.72 0.79 0.76'));y-=14;
 for(const item of paragraphs){
  const p=typeof item==='string'?{text:item}:item;
  if(p.pageBreak){if(page.length)next();continue;}
  if(p.table){table(p.table.columns,p.table.rows,p.table.widths);continue;}
  if(p.bold&&y<M+95)next();
  wrap(p.text,W-2*M-26,compact?11:12,!!p.bold).forEach(s=>line(s,{bold:!!p.bold,size:compact?11:12,space:compact?15:signature?18:24,color:p.bold?green:ink}));y-=compact?4:6;
 }
 if(signature){if(y<M+105)next();y-=20;line('________________________________',{center:true});line('Assinatura e carimbo',{center:true});}
 if(page.length||!pages.length)next();
 const streams=pages.map((commands,i)=>{
  const frame='0.45 w 0.67 0.74 0.71 RG '+M.toFixed(2)+' '+M.toFixed(2)+' '+(W-2*M).toFixed(2)+' '+(H-2*M).toFixed(2)+' re S';
  const folio='Página '+(i+1)+' de '+pages.length;
  const footer=muted+' BT /F1 9 Tf 1 0 0 1 '+(rightEdge-textWidth(folio,9)).toFixed(2)+' '+(M+12).toFixed(2)+' Tm '+hex(folio)+' Tj ET';
  const bar=rule(H-M-3,1.7,'0 0.41 0.32');
  const running=i?muted+' BT /F1 9 Tf 1 0 0 1 '+leftEdge+' '+(H-M-21).toFixed(2)+' Tm '+hex(wrap(title,rightEdge-leftEdge,9)[0])+' Tj ET':'';
  const markSize=watermark?Math.min(24,(W-2*M-42)/Math.max(1,textWidth(watermark,1,true))):24;
  const markWidth=watermark?textWidth(watermark,markSize,true):0;
  const mark=watermark?'q 0.83 0.86 0.84 rg BT /F2 '+markSize.toFixed(2)+' Tf 0.866 0.5 -0.5 0.866 '+((W-markWidth*.866)/2).toFixed(2)+' '+((H-markWidth*.5)/2).toFixed(2)+' Tm '+hex(watermark)+' Tj ET Q':'';
  const notice=green+' BT /F2 9 Tf 1 0 0 1 '+leftEdge+' '+(M+12).toFixed(2)+' Tm '+hex(watermark||'Pronto POS')+' Tj ET';
  return [frame,bar,running,mark,ink,...commands,rule(M+26,.45,'0.67 0.74 0.71'),notice,footer].join('\n');
 });
 return encodePDF(streams,false);
}
function encodePDF(streams,publication){
 const objs=[null,'<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>'],kids=[];
 if(publication)objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>');
 streams.forEach(data=>{
  const stream=publication?data.join('\n'):data;
  const id=objs.length,streamId=id+1;kids.push(id+' 0 R');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R '+(publication?'/F3 5 0 R ':'')+'>> >> /Contents '+streamId+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 });
 objs[2]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>';
 let output='%PDF-1.4\n',offsets=[0];
 for(let i=1;i<objs.length;i++){offsets[i]=output.length;output+=i+' 0 obj\n'+objs[i]+'\nendobj\n';}
 const start=output.length;
 output+='xref\n0 '+objs.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objs.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
 return new TextEncoder().encode(output);
}
export function downloadDocumentPDF(bytes,filename){
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
