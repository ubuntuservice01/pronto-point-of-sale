// Formatting of the actual published revision; no added fiscal claims.
import {normalizeSoftwareMemory} from './software-memory.js';
const TABLES=new Map([
 ['Componente — Função',['Componente','Função']],
 ['Tipo documental — Finalidade prevista',['Tipo documental','Finalidade prevista']],
 ['Relatório — Conteúdo',['Relatório','Conteúdo']],
 ['Saída — Natureza e controlo',['Saída','Natureza e controlo']]
]);
const heading=s=>/^(?:\d+(?:\.\d+)*\.\s+|\d+\.\d+\s+|\d+\s+[A-Z])/.test(s)||s==='IDENTIFICAÇÃO'||s==='Responsabilidade pela apresentação';
export function memoryDocument(raw){
 const r=normalizeSoftwareMemory(raw);
 const lines=r.body.replace(/\r\n?/g,'\n').split('\n');
 const index=lines.filter(s=>/^\d+\.\s+\S/.test(s.trim())).map(s=>s.trim());
 const paragraphs=[
  {text:'UBUNTU SERVICE, LDA.',bold:true},
  'Documentação técnica do Pronto POS — Moçambique',
  'Revisão publicada: '+r.revision,
  'Data da publicação: '+new Date(r.created_at).toISOString().slice(0,10),
  'Documento para apreciação. Não constitui certificação ou autorização fiscal.',
  {pageBreak:true}
 ];
 if(index.length)paragraphs.push({text:'ÍNDICE GERAL',bold:true},...index,{pageBreak:true});
 for(let i=0;i<lines.length;i++){
  const s=lines[i].trim();
  if(!s)continue;
  if(TABLES.has(s)){
   const rows=[];let k=i+1;
   while(k<lines.length&&lines[k].trim()){
    const value=lines[k].trim();
    const cut=s.startsWith('Tipo documental')?value.indexOf(':'):value.indexOf(':');
    if(cut<=0||heading(value))break;
    rows.push([value.slice(0,cut).trim(),value.slice(cut+1).trim()]);k++;
   }
   if(rows.length){paragraphs.push({table:{columns:TABLES.get(s),rows}});i=k-1;continue;}
  }
  paragraphs.push(heading(s)?{text:s,bold:true}:s);
 }
 return {title:r.title,subtitle:'Pronto POS | Memória descritiva',paragraphs};
}
