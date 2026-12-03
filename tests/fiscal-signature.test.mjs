import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,constants} from 'node:crypto';
import {prepareFiscalSignature,verifyFiscalSignature,fiscalPublicKeyId} from '../server/fiscal-signature.mjs';
const keys=generateKeyPairSync('rsa',{modulusLength:3072});
const other=generateKeyPairSync('rsa',{modulusLength:3072});
const scope={businessId:'11111111-1111-4111-8111-111111111111',documentId:'22222222-2222-4222-8222-222222222222'};
const snapshotText=JSON.stringify({format:'pronto-fiscal-snapshot-v1',document:{id:scope.documentId,business_id:scope.businessId,series_id:'33333333-3333-4333-8333-333333333333',document_type:'FT',document_number:'2026A/1',lines_snapshot:[{description:'Água',qty:1,total_cents:11600}],total_cents:11600}});
const signBytes=bytes=>sign('sha256',bytes,{key:keys.privateKey,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32});
const args={snapshotText,scope,trustedPublicKey:keys.publicKey,signBytes};
test('ephemeral QA key signs and independently verifies exact bytes',async()=>{
 const proof=await prepareFiscalSignature(args);
 assert.equal(proof.official_fiscal,false);
 assert.equal(proof.key_id,fiscalPublicKeyId(keys.publicKey));
 assert.equal(verifyFiscalSignature({...args,proof}),true);
 assert.equal(verifyFiscalSignature({...args,proof,trustedPublicKey:other.publicKey}),false);
 assert.equal(verifyFiscalSignature({...args,proof,snapshotText:snapshotText.replaceAll('11600','12600')}),false);
 assert.equal(verifyFiscalSignature({...args,proof,snapshotText:snapshotText+' '}),false);
 assert.equal(verifyFiscalSignature({...args,proof,scope:{...scope,businessId:scope.documentId}}),false);
 assert.equal(verifyFiscalSignature({...args,proof:{...proof,official_fiscal:true}}),false);
 assert.equal(verifyFiscalSignature({...args,proof:{...proof,signature:'A'+proof.signature.slice(1)+'A'}}),false);
});
test('reject missing signer, wrong signing key and invalid scope',async()=>{
 await assert.rejects(()=>prepareFiscalSignature({...args,signBytes:null}),/unavailable/);
 await assert.rejects(()=>prepareFiscalSignature({...args,signBytes:bytes=>sign('sha256',bytes,{key:other.privateKey,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32})}),/verification_failed/);
 await assert.rejects(()=>prepareFiscalSignature({...args,scope:{...scope,documentId:scope.businessId}}),/scope/);
});
test('reject weak keys and private key objects in public-key slot',()=>{
 const weak=generateKeyPairSync('rsa',{modulusLength:2048});
 assert.throws(()=>fiscalPublicKeyId(weak.publicKey),/invalid/);
 assert.throws(()=>fiscalPublicKeyId(keys.privateKey),/public_key_required/);
});
