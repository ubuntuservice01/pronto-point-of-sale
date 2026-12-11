import {createProntoIdentity} from './supabase-identity.js';
import {prontoSupabaseConfig} from './pronto-supabase-config.js';
import {INSPECTION_SECTIONS,normalizeInspectionReport,inspectionExport,inspectionCell} from './fiscal-inspection-model.js';
// Memory-only authentication; independent of the main POS session.
const client=createProntoIdentity({...prontoSupabaseConfig,storage:null});
const $=id=>document.getElementById(id);
const login=$('login'),workspace=$('workspace'),report=$('report'),status=$('status'),query=$('query-form');
let scope=null,revision=0,busy=false,lastDisplay=0;
const date=s=>new Date(s).toLocaleString('pt-MZ',{timeZone:'Africa/Maputo'});
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Maputo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
const day=['year','month','day'].map(k=>today.find(x=>x.type===k).value).join('-');
query.elements.from.value=day.slice(0,7)+'-01';query.elements.to.value=day;
function clear(){report.replaceChildren();report.hidden=true;lastDisplay=0;}
function reset(){revision++;scope=null;clear();workspace.hidden=true;login.hidden=false;$('company').textContent='';$('scope').textContent='';}
function state(message){status.textContent=message;}
function lock(v){busy=v;document.querySelectorAll('button').forEach(b=>{if(b.id!=='logout')b.disabled=v;});}
function element(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
function show(r,data){
 clear();report.hidden=false;lastDisplay=Date.now();
 report.append(element('h2',INSPECTION_SECTIONS[r.section]),element('p',$('company').textContent+' · '+r.from+' a '+r.to+' · MZN · Consulta de registos existentes'));
 const summary=Object.fromEntries(Object.entries(data).filter(([k])=>k!=='rows'));
 if(Object.keys(summary).length){const details=element('details');details.append(element('summary','Resumo e condições da consulta'),element('pre',JSON.stringify(summary,null,2)));details.open=true;report.append(details);}
 if(!data.rows.length){report.append(element('p','Nenhum registo neste âmbito. A ausência de movimentos não comprova homologação.'));return;}
 const columns=[...new Set(data.rows.flatMap(row=>Object.keys(row)))];
 const table=element('table'),head=element('thead'),hr=element('tr'),body=element('tbody');columns.forEach(k=>hr.append(element('th',k)));head.append(hr);table.append(head);
 for(const row of data.rows){const tr=element('tr');for(const k of columns){const td=element('td'),v=row[k];if(v&&typeof v==='object'){const d=element('details');d.append(element('summary','Ver detalhe'),element('pre',inspectionCell(v,k)));td.append(d);}else td.textContent=inspectionCell(v,k);tr.append(td);}body.append(tr);}
 table.append(body);const wrap=element('div');wrap.className='scroll';wrap.append(table);report.append(wrap);
}
$('login-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;const f=new FormData(e.target),rev=++revision;lock(true);state('A validar a identidade e a autorização…');
 try{const a=await client.signIn(String(f.get('email')).trim(),String(f.get('password')));
  e.target.reset();
  if(a.ubuntuAdmin||a.grants.length||a.requiresPasswordChange)throw Error('inspection_dedicated_required');
  const r=await client.inspectionRead('open');
  if(rev!==revision)return;const data=JSON.parse(r.data_json);
  if(typeof data.name!=='string'||typeof data.reference!=='string'||data.expires_at!==r.expires_at)throw Error('inspection_invalid_data');
  scope=r;$('company').textContent=data.name;$('scope').textContent='Autorização: '+data.reference+' · Válida até '+date(r.expires_at)+' (Maputo)';
  login.hidden=true;workspace.hidden=false;state('');
 }catch{e.target.reset();reset();await client.signOut();state('Acesso indisponível ou não autorizado. Confirme a conta e a autorização com a entidade responsável.');}
 finally{lock(false);}
});
async function run(mode){
 if(!scope||busy||!query.reportValidity())return;
 const rev=revision,current=scope,f=new FormData(query),section=String(f.get('section')),from=String(f.get('from')),to=String(f.get('to'));
 clear();lock(true);state('A consultar o servidor…');
 try{if((Date.parse(to)-Date.parse(from))/86400000>366||from>to)throw Error('inspection_period');
  const r=await client.inspectionRead(section,from,to,mode!=='read');
  if(rev!==revision||scope!==current||document.hidden)return;
  const data=normalizeInspectionReport(r,current);
  if(mode==='json'){const url=URL.createObjectURL(new Blob([inspectionExport(r,current)],{type:'application/json'}));const a=element('a');a.href=url;a.download='pronto-fiscalizacao-'+section+'-'+from+'-'+to+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);state('Ficheiro preparado. Proteja a cópia descarregada.');}
  else{show(r,data);state('Consulta registada.');if(mode==='print'){report.querySelectorAll('details').forEach(d=>d.open=true);window.print();}}
 }catch{clear();if(rev===revision)state('Não foi possível consultar. Confirme a validade do acesso, ligação e intervalo (até 367 dias). Se necessário reduza o período.');}
 finally{lock(false);}
}
query.addEventListener('submit',e=>{e.preventDefault();void run('read');});
$('export').addEventListener('click',()=>void run('json'));$('print').addEventListener('click',()=>void run('print'));
$('logout').addEventListener('click',async()=>{reset();state('Sessão terminada.');await client.signOut();});
query.addEventListener('change',clear);
document.addEventListener('visibilitychange',()=>{if(document.hidden){revision++;clear();}});
window.addEventListener('pagehide',reset);
setInterval(()=>{if(scope&&Date.parse(scope.expires_at)<=Date.now()){reset();state('Autorização expirada.');void client.signOut();}else if(lastDisplay&&Date.now()-lastDisplay>120000){clear();state('Consulta ocultada por segurança. Volte a consultar.');}},1000);
