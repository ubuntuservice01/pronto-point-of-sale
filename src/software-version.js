import {SOFTWARE_BUILD} from './software-build.js';
export {SOFTWARE_BUILD};
export function softwareVersionLabel(b=SOFTWARE_BUILD){
 return b.product+' '+b.version+(b.build_id?' · '+b.build_id:' · compilação não identificada');
}
export function softwareVersionEvidence(b=SOFTWARE_BUILD){
 return {product:b.product,version:b.version,revision:b.revision,source_sha256:b.source_sha256,build_id:b.build_id,built_at:b.built_at,provenance:b.provenance};
}
export function mountSoftwareVersion(root=document,b=SOFTWARE_BUILD){
 const el=root.querySelector('#pronto-software-version');
 if(!el)return;
 el.textContent=softwareVersionLabel(b);
 el.title='Revisão Git: '+(b.revision||'não confirmada')+' | Compilação UTC: '+(b.built_at||'não identificada')+' | Versão do cliente; não representa certificação fiscal.';
}
