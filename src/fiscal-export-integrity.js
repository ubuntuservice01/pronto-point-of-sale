import {softwareVersionEvidence} from './software-version.js';
// Local, byte-exact integrity verification. A digest is not an AT signature.
const utf8=new TextEncoder();
const validHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export async function fiscalSHA256(data,cryptoProvider=globalThis.crypto){
 if(!cryptoProvider?.subtle)throw Error('SHA-256 indisponível. Utilize uma ligação HTTPS segura.');
 const bytes=typeof data==='string'?utf8.encode(data):data instanceof Uint8Array?data:new Uint8Array(await data.arrayBuffer());
 const hash=await cryptoProvider.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function fiscalIntegrityManifest(file,metadata,cryptoProvider=globalThis.crypto){
 const filename=String(metadata?.filename||'');
 if(!/^[a-zA-Z0-9._-]+\.(csv|xlsx|xml|json)$/.test(filename)||!metadata?.businessId||!metadata?.kind||!metadata?.from||!metadata?.to)throw Error('Metadados de exportação inválidos.');
 if(!(file instanceof Blob)||file.size===0)throw Error('Ficheiro fiscal vazio.');
 return {format:'pronto-fiscal-integrity',version:1,algorithm:'SHA-256',business_id:metadata.businessId,kind:metadata.kind,from:metadata.from,to:metadata.to,filename,byte_length:file.size,sha256:await fiscalSHA256(file,cryptoProvider),created_at:new Date().toISOString(),software_build:softwareVersionEvidence(),official_signature:false};
}
export async function verifyFiscalFile(file,manifest,cryptoProvider=globalThis.crypto){
 if(!manifest||manifest.format!=='pronto-fiscal-integrity'||manifest.version!==1||manifest.algorithm!=='SHA-256'||!validHash(manifest.sha256)||!Number.isSafeInteger(manifest.byte_length)||manifest.byte_length<=0||manifest.official_signature!==false)throw Error('Comprovativo de integridade inválido.');
 if(!(file instanceof Blob)||file.size===0)throw Error('Seleccione um ficheiro não vazio.');
 const hash=await fiscalSHA256(file,cryptoProvider);
 return {matches:file.size===manifest.byte_length&&hash===manifest.sha256,sha256:hash,byte_length:file.size};
}
export function validateJournalLedger(r){
 if(!r||!['journal','ledger'].includes(r.kind)||r.complete!==true||!Array.isArray(r.rows)||r.rows.length!==r.row_count)throw Error('Diário ou razão incompleto.');
 const integer=(x,signed=false)=>{if(typeof x!=='string'||!(signed?/^-?\d+$/:/^\d+$/).test(x))throw Error('Montante contabilístico inválido.');return BigInt(x);};
 const ledger=r.kind==='ledger',seen=new Set(),entries=new Map();
 let debit=0n,credit=0n,balance=ledger?integer(r.opening_cents,true):0n;
 if(ledger&&!r.account)throw Error('Conta do razão em falta.');
 for(const x of r.rows){
  if(!x.entry_id||!Number.isSafeInteger(x.line_no)||x.line_no<1||!x.code||x.date<r.from||x.date>r.to)throw Error('Linha contabilística inválida.');
  const key=x.entry_id+'|'+x.line_no;
  if(seen.has(key))throw Error('Linha contabilística duplicada.');
  seen.add(key);
  const d=integer(x.debit_cents),c=integer(x.credit_cents);
  if((d>0n)===(c>0n))throw Error('Linha sem débito ou crédito exclusivo.');
  debit+=d;credit+=c;
  entries.set(x.entry_id,(entries.get(x.entry_id)||0n)+d-c);
  if(ledger){balance+=d-c;if(x.code!==r.account||integer(x.balance_cents,true)!==balance)throw Error('Saldo acumulado inconsistente.');}
 }
 if(debit!==integer(r.debit_cents)||credit!==integer(r.credit_cents)||entries.size!==r.entry_count)throw Error('Totais contabilísticos inconsistentes.');
 if(ledger){if(balance!==integer(r.closing_cents,true))throw Error('Saldo final inconsistente.');}
 else if(debit!==credit||Array.from(entries.values()).some(x=>x!==0n))throw Error('Diário com lançamento desequilibrado.');
 return true;
}
