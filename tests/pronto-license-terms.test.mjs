import test from 'node:test';
import assert from 'node:assert/strict';
import {LICENSE_TERMS,licenseTermsDocument,renderLicenseTerms} from '../src/pronto-license-terms.js';
import {textDocumentPDF} from '../src/pronto-formal-pdf.js';
import {renderTaxAuthority} from '../src/tax-authority.js';
test('versioned original draft has no effective date, no acceptance and all clauses',()=>{
 assert.equal(LICENSE_TERMS.status,'draft');
 assert.equal(LICENSE_TERMS.clauses.length,18);
 assert.ok(LICENSE_TERMS.clauses.every(([heading,text],i)=>heading.startsWith((i+1)+'. ')&&text.length>30));
 const doc=licenseTermsDocument();
 assert.equal(doc.watermark,'RASCUNHO - SEM VIGÊNCIA');
 assert.match(doc.subtitle,/RASCUNHO/);assert.match(JSON.stringify(doc),/Sem data de entrada em vigor/);
 const html=renderLicenseTerms();
 assert.match(html,/data-license-draft-download/);assert.match(html,/SEM VIGÊNCIA/);
 assert.doesNotMatch(html,/type="checkbox"|data-accept|data-publish/);
 assert.match(renderLicenseTerms({admin:true}),/Antes da publicação/);
});
test('draft produces multi-page A4 PDF and watermark on every page',()=>{
 const doc=licenseTermsDocument(),pdf=new TextDecoder().decode(textDocumentPDF(doc));
 const pages=Number(pdf.match(/\/Type \/Pages \/Count (\d+)/)[1]);
 assert.ok(pages>=3);assert.match(pdf,/\/MediaBox \[0 0 595.28 841.89\]/);
 const marker='52415343554e484f202d2053454d20564947ca4e434941';
 assert.equal(pdf.split(marker).length-1,pages*2);
});
test('merchant authorized roles can consult draft; no change to dossier or cashier access',()=>{
 for(const role of ['owner','manager','finance']){
  const html=renderTaxAuthority({grant:{role,name:'Empresa'}});
  assert.match(html,/data-license-draft-download/);assert.match(html,/10 PDFs/);
  assert.match(html,/Não integra o dossier oficial da AT/);
 }
 assert.equal(renderTaxAuthority({grant:{role:'cashier'}}),'');
});
