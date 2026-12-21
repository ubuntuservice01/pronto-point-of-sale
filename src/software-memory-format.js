// Formatting of the actual published revision; no added fiscal claims.
import {normalizeSoftwareMemory} from './software-memory.js';
const TABLES=new Map([
 ['Componente — Função',['Componente','Função']],
 ['Tipo documental — Finalidade',['Tipo documental','Finalidade']],
 ['Tipo documental — Finalidade prevista',['Tipo documental','Finalidade']],
 ['Relatório — Conteúdo',['Relatório','Conteúdo']],
 ['Saída — Natureza e controlo',['Saída','Natureza e controlo']]
]);
const heading=s=>/^(?:\d+(?:\.\d+)*\.\s+|\d+\.\d+\s+|\d+\s+[A-Z])/.test(s)||s==='IDENTIFICAÇÃO';
export function memoryDocument(raw){
 const r=normalizeSoftwareMemory(raw);
 const lines=r.body.replace(/\r\n?/g,'\n').split('\n');
 const index=lines.filter(s=>/^\d+\.\s+\S/.test(s.trim())).map(s=>s.trim());
 const revisionDate=new Date(r.created_at).toLocaleDateString('pt-PT',{timeZone:'Africa/Maputo'});
 const revision='Revisão '+r.revision+' · '+revisionDate;
 const paragraphs=[];
 // Only promote a complete identification block. Preserve free-form revisions verbatim.
 const end=lines.findIndex(s=>!s.trim());
 const details=lines[0]==='IDENTIFICAÇÃO'&&end>1?lines.slice(1,end):[];
 let reference='MD-PPOS-001';
 if(details.length&&details.every(s=>/^[^:]+:\s*\S/.test(s))){
  const rows=details.map(s=>[s.slice(0,s.indexOf(':')).trim(),s.slice(s.indexOf(':')+1).trim()]);
  reference=rows.find(([label])=>label==='Documento')?.[1]||reference;
  paragraphs.push({table:{columns:['Identificação','Dados do produto'],rows:rows.filter(([label])=>label!=='Documento'),widths:[.4,.6]}},{pageBreak:true});
  lines.splice(0,end+1);
 }else{
  paragraphs.push({text:'Ubuntu Service, Lda.',bold:true},'Moçambique',{pageBreak:true});
 }
 if(index.length)paragraphs.push({text:'ÍNDICE GERAL',bold:true},...index,{pageBreak:true});
 for(let i=0;i<lines.length;i++){
  const s=lines[i].trim();
  if(!s)continue;
  if(TABLES.has(s)){
   const rows=[];let k=i+1;
   while(k<lines.length&&lines[k].trim()){
    const value=lines[k].trim();
    const cut=value.indexOf(':');
    if(cut<=0||heading(value))break;
    rows.push([value.slice(0,cut).trim(),value.slice(cut+1).trim()]);k++;
   }
   if(rows.length){paragraphs.push({table:{columns:TABLES.get(s),rows}});i=k-1;continue;}
  }
  paragraphs.push(heading(s)?{text:s,bold:true}:s);
 }
 return {title:r.title,subtitle:'Pronto POS · '+revision,signature:true,paragraphs,
  cover:{organisation:'Ubuntu Service, Lda.',product:'Pronto POS',title:r.title,subtitle:'Memória descritiva do software',
   recipient:'Autoridade Tributária de Moçambique',reference,revision:'Revisão '+r.revision,date:revisionDate,
   notice:'Documento técnico institucional. Não constitui certificação, homologação ou autorização fiscal.'}};
}
