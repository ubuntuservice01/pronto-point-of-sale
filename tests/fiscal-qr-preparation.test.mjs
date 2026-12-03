import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,constants} from 'node:crypto';
import {prepareFiscalSignature} from '../server/fiscal-signature.mjs';
import {createFiscalQRPreparation,verifyFiscalQRPreparation,renderFiscalQRPreparation} from '../server/fiscal-qr-preparation.mjs';
import qrcode from '../server/vendor/qrcode-generator.mjs';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
const scope={businessId:'11111111-1111-4111-8111-111111111111',documentId:'22222222-2222-4222-8222-222222222222'};
const snapshotText=JSON.stringify({format:'pronto-fiscal-snapshot-v1',document:{id:scope.documentId,business_id:scope.businessId,series_id:'33333333-3333-4333-8333-333333333333',document_type:'FT',document_number:'TESTE/1',customer_snapshot:{name:'Ficticio',nuit:'123456789'},lines_snapshot:[{description:'Teste',qty:1,total_cents:10000}],total_cents:10000}});
const trustedPublicKey=publicKey;
const proof=await prepareFiscalSignature({snapshotText,scope,trustedPublicKey,signBytes:bytes=>sign('sha256',bytes,{key:privateKey,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32})});
const args={snapshotText,scope,trustedPublicKey,proof};
test('reference is deterministic and does not contain personal fields',()=>{
 const x=createFiscalQRPreparation(args);assert.deepEqual(x,createFiscalQRPreparation(args));assert.equal(x.official_fiscal,false);
 assert.match(x.security_reference,/^QA-([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/);
 assert.doesNotMatch(x.payload,/123456789|Ficticio/);
 assert.equal(verifyFiscalQRPreparation({...args,payload:x.payload}),true);
});
test('tampered reference, snapshot, scope or signature is rejected',()=>{
 const {payload}=createFiscalQRPreparation(args);
 assert.equal(verifyFiscalQRPreparation({...args,payload:payload+'X'}),false);
 assert.equal(verifyFiscalQRPreparation({...args,payload,snapshotText:snapshotText.replaceAll('10000','20000')}),false);
 assert.equal(verifyFiscalQRPreparation({...args,payload,scope:{...scope,documentId:scope.businessId}}),false);
 assert.throws(()=>createFiscalQRPreparation({...args,proof:{...proof,signature:'invalid'}}),/signature_invalid/);
});
test('render real QR modules with quiet zone and explicit non-fiscal label',()=>{
 const x=renderFiscalQRPreparation(args);const qr=qrcode(0,'M');qr.addData(x.payload,'Byte');qr.make();
 assert.equal(x.module_count,qr.getModuleCount());assert.ok(x.module_count>=21);
 assert.match(x.svg,/TESTE - NAO FISCAL/);assert.match(x.svg,/viewBox="0 0 /);
 assert.match(x.svg,/M4 4h1v1h-1z/);assert.doesNotMatch(x.svg,/<script|<image|https?:\/\/(?!www\.w3\.org)/);
});
