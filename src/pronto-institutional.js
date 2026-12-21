// Institutional publications use the same measured A4 sheets in print and PDF.
// All coordinates are points, from the top left. Text stays selectable.
const accent='#006448',ink='#15231f',muted='#43554e',line='#b6c4bd';
const months='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const longDate=value=>String(value||'').replace(/^(\d\d)\/(\d\d)\/(\d{4})$/,(_,d,m,y)=>Number(d)+' de '+months[Number(m)-1]+' de '+y);
const tableTitles={
 'Componente':'Componentes e respectivas funções','Tipo documental':'Documentos fiscais e ligação à operação de origem',
 'Relatório':'Elementos de conferência contabilística','Saída':'Formatos de exportação e controlos',
 'Área':'Alterações funcionais por área'
};

export function paginatePublication(doc,{W,H,M,wrap,textWidth}){
 const {cover,paragraphs}=doc,manual=!!cover.manual;
 const width=W-2*M,right=W-M,limit=H-M+1,top=M+11,step=24;
 const sheets=[],contents=[],front=[];
 let page,y,tableNo=0;
 const start=target=>{page=[];target.push(page);y=top;};
 const row=(text,x,baseline,size=12,bold=false,colour=ink,italic=false)=>{
  page.push({kind:'text',text:String(text),x,y:baseline,size,bold,colour,italic});
 };
 const centre=(text,baseline,size,bold=false,colour=ink)=>row(text,(W-textWidth(text,size,bold))/2,baseline,size,bold,colour);
 const end=(value,baseline,size=12,bold=false,colour=ink)=>row(value,right-textWidth(String(value),size,bold),baseline,size,bold,colour);
 const rule=(baseline,weight=.55,colour=line,x=M,to=right)=>page.push({kind:'rule',y:baseline,x,to,weight,colour});
 const strip=(baseline,h)=>page.push({kind:'strip',y:baseline,x:M,width,h,colour:'#edf3f0'});
 const fit=(height,target=sheets)=>{if(y+height>limit&&page.length)start(target);};

 // The title page identifies the publication once. No logos of public bodies.
 start(front);
 page.push({kind:'mark',x:M,y:86,colour:accent});
 row(cover.product,M+43,110,23,true);
 rule(141,1,accent);
 const titleLines=wrap(cover.title,width,22,true);
 const titleSize=titleLines.length>3?16:22;
 y=244;
 for(const s of wrap(cover.title,width,titleSize,true)){centre(s,y,titleSize,true);y+=29;}
 if(cover.subtitle){
  for(const s of wrap(cover.subtitle,width,13)){centre(s,y,13,false,muted);y+=24;}
 }
 y+=27;
 centre(cover.organisation,y,14,true);
 centre('Moçambique',y+24,12);
 if(cover.recipient){
  y+=88;centre('Destinatário',y,11,false,muted);
  centre(cover.recipient,y+25,13,true);
 }
 rule(628,.75,accent);
 const meta=[['Versão do software',cover.version],['Referência',cover.reference],[manual?'Conteúdo':'Edição',cover.revision],['Data',longDate(cover.date)]].filter(([,v])=>v);
 meta.forEach(([k,v],i)=>{
  const x=M+(i%2)*(width*.5+8),base=652+Math.floor(i/2)*60;
  row(k,x,base,10,false,muted);
  const lines=wrap(v,width/2-10,12,true);
  if(lines.length>3)return row('Ver identificação do produto',x,base+18,11,true);
  lines.forEach((s,j)=>row(s,x,base+18+j*14,12,true));
 });

 // Lay out the body before numbering the index. Long headings and long fields
 // are wrapped. A heading always reserves room for subsequent content.
 const next=()=>start(sheets);
 const heading=(value,level=1)=>{
  const lines=wrap(value,width,12,true);
  if(level===1&&page.length)next();
  fit(lines.length*24+32);
  if(level>1&&y>top)y+=4;
  for(const s of lines){
   if(level===1)centre(s,y,12,true);else row(s,M,y,12,true);
   y+=24;
  }
 };
 const paragraph=(value,{hanging=false,list=false,notes=false}={})=>{
  const checkbox=list&&value.startsWith('[ ] ');
  if(checkbox)value=value.slice(4);
  const size=notes?10.5:12,leading=notes?16:checkbox?19:step;
  const inset=hanging?36:list?18:0,first=checkbox?inset:hanging||list||notes?0:36;
  // Measure the first line separately to preserve the APA half-inch indent.
  const words=value.trim().split(/\s+/);
  let intro='';
  while(words.length){
   const s=(intro?intro+' ':'')+words[0];
   if(textWidth(s,size)>width-first)break;
   intro=s;words.shift();
  }
  const lines=intro?[intro]:[];
  if(words.length)lines.push(...wrap(words.join(' '),width-inset,size));
  if(!lines.length)return;
  if((lines.length-1)*leading<=limit-top)fit((lines.length-1)*leading);
  for(let i=0;i<lines.length;i++){
   fit(i===lines.length-2?leading:0);
   if(!i&&checkbox)page.push({kind:'box',x:M,y:y-9,colour:ink});
   row(lines[i],M+(i?inset:first),y,size,false,notes?muted:ink);
   y+=leading;
  }
 };
 const table=model=>{
  const [a,b]=model.columns;
  const left=width*(model.widths?.[0]||.315);
  const widths=[left-12,width-left-12];
  const caption=tableTitles[a]||a+' e '+b.toLowerCase();
  const rows=model.rows.map(r=>r.map((s,i)=>wrap(s,widths[i],11)));
  const heights=rows.map(r=>Math.max(...r.map(c=>c.length))*14+10);
  const tableHeight=82+heights.reduce((t,h)=>t+h,0);
  fit(tableHeight<limit-top?tableHeight:82+heights[0]);
  const number=++tableNo;
  const header=continued=>{
   row('Tabela '+number+(continued?' (continuação)':''),M,y,12,true);y+=23;
   row(caption,M,y,12,false,ink,true);y+=12;
   strip(y,25);rule(y,.8,ink);
   row(a,M+6,y+16,11,true);row(b,M+left+6,y+16,11,true);
   y+=25;rule(y,.55,ink);
  };
  header(false);
  rows.forEach((cells,i)=>{
   const depth=Math.max(...cells.map(c=>c.length));
   if(y+heights[i]>limit&&heights[i]<limit-top-83){next();header(true);}
   for(let j=0;j<depth;){
    let room=Math.floor((limit-y-10)/14);
    if(room<1){next();header(true);room=Math.floor((limit-y-10)/14);}
    const n=Math.min(room,depth-j);
    for(let k=0;k<n;k++)cells.forEach((cell,col)=>{
     if(cell[j+k])row(cell[j+k],M+6+(col?left:0),y+15+14*k,11);
    });
    y+=n*14+10;j+=n;
    if(j<depth){rule(y);next();header(true);}
   }
   if(i<rows.length-1)rule(y,.32,line);
  });
  rule(y,.8,ink);y+=24;
 };

 const indexAt=paragraphs.findIndex(p=>p?.text==='ÍNDICE GERAL');
 const info=paragraphs[0]?.table?.columns?.[0]==='Identificação'?paragraphs[0].table:null;
 let from=indexAt<0?0:paragraphs.findIndex((p,i)=>i>indexAt&&p?.pageBreak)+1;
 if(indexAt<0&&info)from=2;
 // Older free-form revisions contain a generated imprint before the body.
 if(!manual&&!info&&indexAt<0&&paragraphs[2]?.pageBreak)from=3;
 if(!info&&paragraphs[from]?.text==='IDENTIFICAÇÃO'&&/^\d+\.\s+/.test(paragraphs[from+1]?.text||''))from++;
 let refs=false,forceBreak=false;
 next();
 for(const raw of paragraphs.slice(from)){
  const item=typeof raw==='string'?{text:raw}:raw;
  if(item.pageBreak){forceBreak=true;continue;}
  if(forceBreak&&page.length)next();
  forceBreak=false;
  if(item.table){table(item.table);continue;}
  const value=item.text.trim();
  if(!value)continue;
  if(item.bold){
   const major=/^\d+\.\s+\S/.test(value);
   heading(value,major?1:2);
   if(major){
    contents.push([value,sheets.length]);
    refs=/^\d+\.\s+Referências/i.test(value);
   }
   continue;
  }
  if(item.meta){paragraph(value,{notes:true});y+=10;continue;}
  for(const s of value.split(/\r?\n/).map(t=>t.trim()).filter(Boolean)){
   if(manual&&/^[A-ZÁÉÍÓÚÇÃÕ][A-ZÁÉÍÓÚÇÃÕ\s/]+(?: — .*)?:?$/.test(s))heading(s,2);
   else paragraph(s,{hanging:refs,list:manual&&/^(?:\d+\. |\[ \] )/.test(s)});
  }
 }
 if(doc.signature){
  const sign=doc.signatory||{};
  const records=[['Entidade',cover.organisation],['NUIT',sign.nuit],['Sede',sign.address],
    ['Representante',sign.name],['Cargo',sign.role],['Local e data',sign.placeDate]];
  const fields=records.map(([label,value])=>[label,value?wrap(value,width-115):[]]);
  fit(312+fields.reduce((h,[,lines])=>h+Math.max(0,lines.length-1)*17,0));
  y+=12;rule(y,.75,accent);y+=27;
  for(const [label,lines] of fields){
   row(label,M,y,11,true);
   if(!lines.length)rule(y+3,.45,muted,M+115);
   for(const [j,value] of lines.entries()){
    if(j)y+=17;
    fit(5);
    row(value,M+115,y,12);
   }
   y+=31;
  }
  y+=51;rule(y,.65,ink,M,M+213);
  row('Assinatura',M,y+18,11,false,muted);row('Carimbo',M+301,y+18,11,false,muted);
 }

 // Institutional details and index share the same page when space allows.
 if(contents.length||info){
  start(front);
  if(info){
   row('Identificação do produto',M,y,13,true);y+=16;
   for(const [name,value] of info.rows){
    const labels=wrap(name,175,11,true),values=wrap(value,width-191,12);
    const count=Math.max(labels.length,values.length);
    for(let j=0;j<count;j++){
     fit(21,front);
     if(!j)rule(y);
     if(labels[j])row(labels[j],M,y+16,11,true);
     if(values[j])row(values[j],M+191,y+16,12);
     y+=j===count-1?25:17;
    }
   }
   rule(y);y+=38;
  }
  if(contents.length){
   const indexHeader=()=>{
    row('Índice geral',M,y,13,true);end('Página',y,11,true);y+=13;rule(y,.8,accent);y+=22;
   };
   fit(68,front);indexHeader();
   const anchors=[];
   for(const [label,section] of contents){
    const lines=wrap(label,width-43,12);
    if(y+24*(lines.length-1)>limit){start(front);indexHeader();}
    anchors.push({target:page,base:y,section});
    for(const s of lines){row(s,M,y);y+=25;}
   }
   for(const anchor of anchors){
    page=anchor.target;end(String(front.length+anchor.section),anchor.base);
   }
  }
 }
 const pages=[...front,...sheets.filter(s=>s.length)];
 const running=cover.running||'PRONTO POS';
 pages.forEach((items,i)=>{
  page=items;
  row(running,M,40,11,false,muted);
  end(String(i+1),40,12);
  if(i){
   rule(H-51,.5,line);
   row(cover.organisation,M,H-34,10,false,muted);
   const imprint=[cover.reference,cover.version&&'v'+cover.version].filter(Boolean).join('   ·   ');
   if(textWidth(imprint,10)<width-140)end(imprint,H-34,10,false,muted);
  }
 });
 return pages;
}
