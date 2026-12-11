export const INSPECTION_SECTIONS=Object.freeze({documents:'Documentos fiscais',series:'Séries e numeração',journal:'Diário contabilístico',ledger:'Movimentos por conta (razão)',trial_balance:'Balancete analítico',vat:'IVA — períodos encerrados',audit:'Auditoria e integridade'});
export function normalizeInspectionReport(r,scope){
 if(!r||!scope||r.business_id!==scope.business_id||r.expires_at!==scope.expires_at||r.read_only!==true||r.currency!=='MZN'||Date.parse(r.expires_at)<=Date.now()||!Object.hasOwn(INSPECTION_SECTIONS,r.section))throw Error('inspection_scope_changed');
 const data=JSON.parse(r.data_json);
 if(!data||!Array.isArray(data.rows)||data.rows.length>10000||data.rows.some(row=>!row||Array.isArray(row)||typeof row!=='object'))throw Error('inspection_invalid_data');
 return data;
}
// Preserve the exact serialized server values, including nested bigint numbers.
export function inspectionExport(r,scope){
 normalizeInspectionReport(r,scope);
 const {data_json,...metadata}=r;
 return JSON.stringify(metadata).slice(0,-1)+',"data":'+data_json+'}';
}
export function inspectionCell(value,key){
 if(value===null||value===undefined)return '—';
 if((/_cents$/.test(key)||/^(opening|period|accumulated|closing)_(debit|credit)$/.test(key))&&/^-?\d+$/.test(String(value))){
  const n=BigInt(String(value)),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString()+','+(a%100n).toString().padStart(2,'0')+' MT';
 }
 if(typeof value==='boolean')return value?'Sim':'Não';
 if(typeof value==='object')return JSON.stringify(value,null,2);
 return String(value);
}
