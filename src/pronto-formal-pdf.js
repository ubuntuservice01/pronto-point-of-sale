// Offline text PDF with standard Times fonts, WinAnsi, A4 and explicit page margins.
import {A4_MARGIN} from './pronto-document-format.js';
const W=595.28,H=841.89,M=parseFloat(A4_MARGIN)*72/25.4;
const special={'€':128,'…':133,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'™':153,'Œ':140,'œ':156,'Ÿ':159};
function hex(text){
 return '<'+Array.from(String(text).normalize('NFC').replace(/→/g,'->').replace(/←/g,'<-').replace(/✓/g,'OK').replace(/−/g,'-').replace(/[\u00a0\u202f]/g,' '),c=>{
  const n=c.charCodeAt(0),code=Object.hasOwn(special,c)?special[c]:n;
  if(code<32||code>255||(n>=127&&n<=159))throw Error('pdf_unsupported_character');
  return code.toString(16).padStart(2,'0');
 }).join('')+'>';
}
function wrap(text,limit=62){
 const result=[];
 for(const p of String(text).replace(/\r\n?/g,'\n').split('\n')){
  if(!p.trim()){result.push('');continue;}
  let line='';
  for(const word of p.trim().split(/\s+/)){
   for(const chunk of word.match(new RegExp('.{1,'+limit+'}','gu'))||[]){
    if(line&&line.length+1+chunk.length>limit){result.push(line);line='';}
    line+=(line?' ':'')+chunk;
   }
  }
  if(line)result.push(line);
 }
 return result;
}
export function textDocumentPDF({title,subtitle='',paragraphs=[],signature=false}){
 const pages=[];let page=[],y=H-M-30;
 const next=()=>{pages.push(page);page=[];y=H-M-30;};
 const line=(s,{size=12,bold=false,center=false,space=18}={})=>{
  if(y<M+34)next();
  const x=center?Math.max(M+10,(W-String(s).length*size*.48)/2):M+13;
  page.push('BT /'+(bold?'F2':'F1')+' '+size+' Tf 1 0 0 1 '+x.toFixed(2)+' '+y.toFixed(2)+' Tm '+hex(s)+' Tj ET');
  y-=space;
 };
 const table=(columns,rows)=>{
  if(!Array.isArray(columns)||columns.length!==2||!Array.isArray(rows))throw Error('pdf_table_invalid');
  const x=M+13,width=W-2*M-26,left=width*.32,right=width-left;
  const draw=(values,header=false)=>{
   const a=wrap(values[0],Math.floor((left-12)/6.6)),b=wrap(values[1],Math.floor((right-12)/6.6));
   const count=Math.max(a.length,b.length,1);
   for(let start=0;start<count;){
    const room=Math.floor((y-M-38)/15);
    if(room<2){next();if(!header)draw(columns,true);continue;}
    const take=Math.min(count-start,Math.max(1,room-1)),height=take*15+10,top=y+3,base=top-height;
    if(header)page.push('0.89 0.94 0.91 rg '+x.toFixed(2)+' '+base.toFixed(2)+' '+width.toFixed(2)+' '+height.toFixed(2)+' re f');
    page.push('0.35 w 0.35 0.42 0.39 RG '+x.toFixed(2)+' '+base.toFixed(2)+' '+width.toFixed(2)+' '+height.toFixed(2)+' re S');
    page.push((x+left).toFixed(2)+' '+base.toFixed(2)+' m '+(x+left).toFixed(2)+' '+top.toFixed(2)+' l S');
    page.push('0.10 0.17 0.14 rg');
    for(const [arr,offset] of [[a,0],[b,left]])for(let i=0;i<take;i++){
     if(arr[start+i]===undefined)continue;
     page.push('BT /'+(header?'F2':'F1')+' 10 Tf 1 0 0 1 '+(x+offset+6).toFixed(2)+' '+(top-13-i*15).toFixed(2)+' Tm '+hex(arr[start+i])+' Tj ET');
    }
    y=base-3;start+=take;
    if(start<count){next();if(!header)draw(columns,true);}
   }
  };
  if(y<M+105)next();draw(columns,true);rows.forEach(row=>draw(row));y-=12;
 };
 wrap(title,40).forEach(s=>line(s,{size:16,bold:true,center:true,space:23}));
 if(subtitle)wrap(subtitle).forEach(s=>line(s,{size:10,center:true,space:16}));
 y-=12;
 for(const item of paragraphs){
  const p=typeof item==='string'?{text:item}:item;
  if(p.pageBreak){if(page.length)next();continue;}
  if(p.table){table(p.table.columns,p.table.rows);continue;}
  if(p.bold&&y<M+95)next();
  wrap(p.text,p.bold?54:62).forEach(s=>line(s,{bold:!!p.bold}));y-=6;
 }
 if(signature){if(y<M+105)next();y-=20;line('________________________________',{center:true});line('Assinatura e carimbo',{center:true});}
 if(page.length||!pages.length)next();
 const objs=[null,'<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>'],kids=[];
 pages.forEach((commands,i)=>{
  const id=objs.length,streamId=id+1;kids.push(id+' 0 R');
  const frame='0.35 w 0.35 0.42 0.39 RG '+M.toFixed(2)+' '+M.toFixed(2)+' '+(W-2*M).toFixed(2)+' '+(H-2*M).toFixed(2)+' re S';
  const footer='BT /F1 9 Tf 1 0 0 1 '+(W-M-76).toFixed(2)+' '+(M+10).toFixed(2)+' Tm '+hex('Página '+(i+1)+' de '+pages.length)+' Tj ET';
  const stream=[frame,'0.10 0.17 0.14 rg',...commands,footer].join('\n');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+streamId+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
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
