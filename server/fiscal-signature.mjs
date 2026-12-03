// Server-side cryptographic preparation, not an approved fiscal signing service.
// No key generation, secret loading, database client, HTTP route or issuance here.
import {createHash,createPublicKey,verify,constants,KeyObject} from 'node:crypto';
const FORMAT='pronto-fiscal-signature-preparation-v1';
const ALGORITHM='RSA-PSS-SHA256';
const SNAPSHOT='pronto-fiscal-snapshot-v1';
const HEX=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const options=key=>({key,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32});
function publicRSA(input){
 if(input instanceof KeyObject&&input.type!=='public')throw Error('fiscal_public_key_required');
 const key=input instanceof KeyObject?input:createPublicKey(input);
 if(key.asymmetricKeyType!=='rsa'||(key.asymmetricKeyDetails?.modulusLength||0)<3072)throw Error('fiscal_rsa_public_key_invalid');
 return key;
}
export function fiscalPublicKeyId(publicKey){
 return digest(publicRSA(publicKey).export({type:'spki',format:'der'}));
}
function snapshotBytes(text,scope){
 if(typeof text!=='string'||!text.length||Buffer.byteLength(text,'utf8')>8*1024*1024)throw Error('fiscal_snapshot_invalid');
 const bytes=Buffer.from(text,'utf8');
 if(bytes.toString('utf8')!==text)throw Error('fiscal_snapshot_encoding');
 const o=JSON.parse(text),d=o?.document;
 if(o?.format!==SNAPSHOT||!d||!UUID.test(d.id||'')||!UUID.test(d.business_id||'')||!UUID.test(d.series_id||'')||
  !['FT','FR','RC','NC','ND'].includes(d.document_type)||typeof d.document_number!=='string'||!d.document_number||!Array.isArray(d.lines_snapshot)||!d.lines_snapshot.length||
  !scope||scope.businessId!==d.business_id||scope.documentId!==d.id)throw Error('fiscal_snapshot_scope');
 return bytes;
}
// Sign a domain-separated digest of the exact snapshot bytes supplied by the
// trusted database adapter, not a browser-serialized document or arbitrary PDF.
function message(keyId,payloadHash){
 return Buffer.from(FORMAT+'\n'+ALGORITHM+'\n'+keyId+'\n'+payloadHash+'\n','ascii');
}
function decodeSignature(s,key){
 const size=Math.ceil(key.asymmetricKeyDetails.modulusLength/8);
 if(typeof s!=='string'||s.length!==4*Math.ceil(size/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('fiscal_signature_encoding');
 const bytes=Buffer.from(s,'base64');
 if(bytes.length!==size||bytes.toString('base64')!==s)throw Error('fiscal_signature_encoding');
 return bytes;
}
// trustedPublicKey must be obtained independently from the approved registry.
// signBytes is a server-only adapter to an isolated key service (or QA fixture).
export async function prepareFiscalSignature({snapshotText,scope,trustedPublicKey,signBytes}){
 if(typeof signBytes!=='function')throw Error('fiscal_signer_unavailable');
 const key=publicRSA(trustedPublicKey),keyId=fiscalPublicKeyId(key);
 const payloadHash=digest(snapshotBytes(snapshotText,scope));
 const msg=message(keyId,payloadHash);
 const raw=await signBytes(Buffer.from(msg),{algorithm:ALGORITHM,keyId});
 if(!(raw instanceof Uint8Array))throw Error('fiscal_signer_response');
 const signature=Buffer.from(raw).toString('base64');
 const proof={format:FORMAT,official_fiscal:false,algorithm:ALGORITHM,key_id:keyId,payload_sha256:payloadHash,signature};
 if(!verifyFiscalSignature({snapshotText,scope,proof,trustedPublicKey:key}))throw Error('fiscal_signature_verification_failed');
 return Object.freeze(proof);
}
export function verifyFiscalSignature({snapshotText,scope,proof,trustedPublicKey}){
 try{
  const key=publicRSA(trustedPublicKey),keyId=fiscalPublicKeyId(key);
  if(!proof||proof.format!==FORMAT||proof.official_fiscal!==false||proof.algorithm!==ALGORITHM||!HEX.test(proof.payload_sha256||'')||proof.key_id!==keyId)return false;
  const hash=digest(snapshotBytes(snapshotText,scope));
  if(hash!==proof.payload_sha256)return false;
  return verify('sha256',message(keyId,hash),options(key),decodeSignature(proof.signature,key));
 }catch{return false;}
}
