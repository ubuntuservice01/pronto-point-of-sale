// Internal QA only. Never use this format as SCT or Article 12 fiscal QR.
import {createHash} from 'node:crypto';
import qrcode from './vendor/qrcode-generator.mjs';
import {verifyFiscalSignature} from './fiscal-signature.mjs';
const FORMAT='PRONTO-QA-QR-V1';
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HEX=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function base32(bytes){
 let buffer=0,bits=0,out='';
 for(const byte of bytes){buffer=(buffer<<8)|byte;bits+=8;while(bits>=5){bits-=5;out+=ALPHABET[(buffer>>>bits)&31];}buffer&=(1<<bits)-1;}
 if(bits)out+=ALPHABET[(buffer<<(5-bits))&31];
 return out;
}
function reference(keyId,hash){
 // Short QA fingerprint, not a proof of authenticity, not an official SCT.
 const digest=createHash('sha256').update(FORMAT+'\n'+keyId+'\n'+hash+'\n','ascii').digest();
 return base32(digest.subarray(0,10)).match(/.{4}/g).join('-');
}
export function createFiscalQRPreparation({snapshotText,scope,proof,trustedPublicKey}){
 if(!verifyFiscalSignature({snapshotText,scope,proof,trustedPublicKey}))throw Error('fiscal_qr_signature_invalid');
 // A QR lookup reference to an already signed QA snapshot. The actual signed
 // tax fields required by Article 12 must be encoded by a separate approved codec.
 const code=reference(proof.key_id,proof.payload_sha256);
 const payload=[FORMAT,scope.documentId,proof.key_id,proof.payload_sha256,code].join('|');
 return Object.freeze({format:FORMAT,official_fiscal:false,security_reference:'QA-'+code,payload});
}
export function verifyFiscalQRPreparation({payload,snapshotText,scope,proof,trustedPublicKey}){
 try{
  if(typeof payload!=='string'||payload.length>256||!/^[\x20-\x7e]+$/.test(payload))return false;
  const parts=payload.split('|');
  if(parts.length!==5||parts[0]!==FORMAT||!UUID.test(parts[1])||!HEX.test(parts[2])||!HEX.test(parts[3])||!/^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/.test(parts[4]))return false;
  return createFiscalQRPreparation({snapshotText,scope,proof,trustedPublicKey}).payload===payload;
 }catch{return false;}
}
// Real QR encoder; integer modules and 4-module quiet zone for test printing.
// Fixed label outside the code to avoid confusion with a certified fiscal mark.
export function renderFiscalQRPreparation(args){
 const data=createFiscalQRPreparation(args),qr=qrcode(0,'M');
 qr.addData(data.payload,'Byte');qr.make();
 const n=qr.getModuleCount(),size=n+8;
 let path='';
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+(size+9)+'" width="'+(size*4)+'" height="'+((size+9)*4)+'" role="img" aria-label="QR de teste sem validade fiscal" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="black" d="'+path+'"/><text x="'+size/2+'" y="'+(size+3)+'" text-anchor="middle" font-size="2.7" font-family="monospace">TESTE - NAO FISCAL</text><text x="'+size/2+'" y="'+(size+7)+'" text-anchor="middle" font-size="2.5" font-family="monospace">'+data.security_reference+'</text></svg>';
 return {...data,svg,module_count:n};
}
