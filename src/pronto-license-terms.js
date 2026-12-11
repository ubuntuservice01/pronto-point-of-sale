// Original contractual draft. No acceptance, enforcement or publication is performed by this module.
import {textDocumentPDF,downloadDocumentPDF} from './pronto-formal-pdf.js';
export const LICENSE_TERMS=Object.freeze({
 version:'0.1',
 preparedAt:'2026-12-11',
 status:'draft',
 title:'Condições Gerais de Licenciamento do Pronto POS',
 clauses:Object.freeze([
  [
    "1. Identificação e objecto",
    "A Ubuntu Service, Lda. (Fornecedor) disponibiliza o Pronto POS como serviço de gestão comercial, sujeito às condições específicas contratadas. O Cliente é a pessoa singular ou colectiva identificada na proposta comercial e no registo da empresa, representada por pessoa com poderes suficientes. O contrato definitivo deverá identificar a sede, NUIT, contactos oficiais e demais elementos legalmente necessários das partes. Estas condições são uma minuta para análise e não substituem o contrato vigente."
  ],
  [
    "2. Âmbito da licença",
    "Propõe-se um direito de utilização não exclusivo, limitado ao prazo, estabelecimentos, utilizadores e funcionalidades do plano contratado, sem transmissão da propriedade intelectual do software. A atribuição de contas a colaboradores autorizados da própria empresa não constitui sublicenciamento. A revenda, disponibilização a terceiros ou exploração do serviço em nome de terceiros dependerá de autorização contratual específica. Nenhuma cláusula deve restringir direitos imperativos previstos na lei."
  ],
  [
    "3. Contratação, planos e pagamentos",
    "O preço em meticais, impostos aplicáveis, funcionalidades incluídas, limites, duração, condições de teste e modalidades de renovação devem constar de proposta ou pedido aceite pelas partes. A atribuição administrativa de licença não comprova o recebimento de um pagamento. O Fornecedor deve indicar os meios de pagamento autorizados e emitir os documentos devidos. Não se presume renovação automática, débito recorrente, encargo adicional ou perda de montante pago sem base contratual e legal. As condições de alteração de plano, cancelamento e reembolso devem ser comunicadas de forma clara antes da contratação."
  ],
  [
    "4. Contas e responsabilidades do Cliente",
    "O Cliente deve fornecer dados correctos da sua empresa, designar utilizadores com competências adequadas, proteger as credenciais, revogar os acessos de colaboradores que deixem de estar autorizados e comunicar suspeitas de utilização indevida. Deve verificar a exactidão dos registos, configurações fiscais, inventário, pagamentos e documentos antes de os utilizar. O Cliente responde pela sua própria actividade comercial nos termos aplicáveis, sem prejuízo da responsabilidade do Fornecedor por falhas que lhe sejam imputáveis."
  ],
  [
    "5. Responsabilidades do Fornecedor",
    "O Fornecedor deve disponibilizar as funcionalidades expressamente contratadas, manter procedimentos de segurança, corrigir defeitos confirmados segundo a sua gravidade e comunicar alterações relevantes, limitações conhecidas e incidentes nos termos aplicáveis. Não deve apresentar funcionalidades ainda em avaliação como certificadas, nem prometer resultados fiscais ou contabilísticos que não tenham sido verificados. As condições específicas do serviço e os níveis de assistência serão definidos no contrato definitivo."
  ],
  [
    "6. Requisitos técnicos e funcionamento offline",
    "A utilização depende de equipamentos compatíveis, energia, configuração, ligação de rede e requisitos técnicos descritos na documentação. As funcionalidades offline podem ter limitações; o Cliente deve confirmar a sincronização e os estados das operações antes de repetir transacções. O Fornecedor deve documentar quais as operações suportadas sem ligação e as condições de recuperação. A disponibilidade offline não equivale a autorização para emissão fiscal fora das condições legais."
  ],
  [
    "7. Facturação e Autoridade Tributária",
    "A licença comercial do Pronto POS não equivale à aprovação do software ou à autorização fiscal do contribuinte pela Autoridade Tributária. O Cliente deve obter as autorizações que lhe sejam aplicáveis e cumprir as obrigações de facturação, conservação e comunicação de dados. O Fornecedor deve cooperar na documentação técnica do software e manter os controlos de emissão aplicáveis. O requerimento, a memória descritiva, os exemplares demonstrativos e a conferência administrativa de comprovativos não substituem uma decisão da AT. Os exemplares sem validade fiscal não podem ser utilizados como facturas ou recibos emitidos."
  ],
  [
    "8. Integridade e conservação de registos",
    "As operações fiscais e contabilísticas devem respeitar os controlos de numeração, rectificação, auditoria e conservação aplicáveis. Não é permitido utilizar o serviço para falsificar documentos, ocultar operações ou alterar indevidamente registos. As partes devem preservar os documentos legalmente exigidos e utilizar os mecanismos de rectificação próprios. As limitações técnicas, formatos de exportação e responsabilidades de conservação devem ser explicitadas na contratação."
  ],
  [
    "9. Confidencialidade e tratamento de dados",
    "As partes devem manter confidenciais os dados comerciais, pessoais e técnicos a que acedam no âmbito do serviço. O Cliente deve tratar os dados de trabalhadores, clientes e fornecedores de forma lícita. O Fornecedor deve utilizar os dados necessários à prestação do serviço, segurança, assistência e cumprimento de obrigações aplicáveis, limitando o acesso às pessoas autorizadas. Os papéis no tratamento de dados, finalidades, categorias, subcontratantes, localização do alojamento, transferências, prazos de conservação, direitos dos titulares e procedimento de incidentes devem constar de aviso de privacidade e, quando aplicável, de acordo de tratamento próprios, antes da entrada em vigor. Não se concede autorização genérica para divulgação de dados a terceiros."
  ],
  [
    "10. Segurança e acesso de assistência",
    "O Fornecedor e o Cliente devem adoptar medidas proporcionais ao risco para proteger contas e dados. O acesso de assistência a dados do Cliente deve ter fundamento, âmbito e duração definidos, limitar-se ao necessário e ser registado quando aplicável. O acesso administrativo não confere direito de alterar arbitrariamente registos fiscais. Suspeitas de incidente devem ser comunicadas pelos canais oficiais e tratadas de acordo com a legislação e o procedimento aprovado."
  ],
  [
    "11. Assistência, actualizações e manutenção",
    "A assistência é prestada pelos canais oficiais indicados no contrato ou na plataforma. Horários, cobertura, tempos de resposta, custos de serviços adicionais e manutenção programada devem ser definidos e comunicados na proposta específica. As actualizações devem preservar, na medida aplicável, a integridade dos dados e a rastreabilidade das versões. Não se fixa nesta minuta um SLA, disponibilidade percentual ou prazo garantido de resolução."
  ],
  [
    "12. Cópias de segurança, recuperação e exportação",
    "O Fornecedor deve documentar a política de cópias de segurança, a sua conservação e as condições de recuperação, incluindo limitações conhecidas. O Cliente deve conservar cópias dos documentos e exportações necessários às suas obrigações. O contrato deve definir formatos, prazos e condições de disponibilização de dados, inclusive após cessação, sem contrariar deveres legais de conservação. Não se presume que uma rotina de backup preparada tenha sido testada ou que exista garantia de recuperação integral."
  ],
  [
    "13. Propriedade intelectual e dados do Cliente",
    "Os direitos sobre o software, marca e documentação própria permanecem com os respectivos titulares, sem prejuízo das licenças de componentes de terceiros. Os dados e documentos do Cliente permanecem sob os direitos e responsabilidades que lhes sejam aplicáveis. A licença não transfere para o Fornecedor a titularidade dos dados comerciais do Cliente, nem autoriza a sua exploração para finalidades alheias ao serviço sem fundamento adequado."
  ],
  [
    "14. Utilização proibida e suspensão",
    "Não é permitido utilizar o serviço para fraude, acesso não autorizado, disseminação de código malicioso, violação da confidencialidade ou outros actos ilícitos. As causas de suspensão, aviso, oportunidade de regularização e procedimento de contestação devem ser definidos no contrato, respeitando a lei e a urgência de incidentes. A expiração ou cancelamento de licença pode limitar o acesso operacional; a preservação, consulta ou exportação de dados legalmente necessários exige procedimento próprio. A suspensão não legitima a destruição de registos fiscais obrigatórios."
  ],
  [
    "15. Prazo, cessação e transição",
    "A duração e renovação são as que constarem da contratação aceite. A cessação não extingue obrigações vencidas, deveres de confidencialidade ou conservação legal. Os procedimentos de aviso, exportação, assistência de transição, restituição ou eliminação de dados, respectivas excepções legais e eventuais reembolsos devem ser acordados expressamente. Nenhuma condição de fidelização ou penalidade é estabelecida nesta minuta."
  ],
  [
    "16. Responsabilidade e eventos externos",
    "Cada parte responde pelos actos e omissões que lhe sejam imputáveis, nos termos da legislação e do contrato válido. Falhas de terceiros, energia, telecomunicações ou outros acontecimentos externos devem ser avaliadas segundo as circunstâncias, o dever de prevenção e as medidas de mitigação. Não se estabelece exclusão geral de responsabilidade, renúncia a direitos legais ou limite indemnizatório sem revisão jurídica específica."
  ],
  [
    "17. Alterações, aceitação e resolução de litígios",
    "As alterações contratuais relevantes devem ser identificadas por versão e comunicadas em suporte acessível, com aceitação expressa quando necessária. A consulta ou descarga desta minuta não constitui aceitação. O contrato definitivo deve identificar a lei aplicável, os canais de reclamação e o mecanismo de resolução de litígios, preservando os direitos imperativos e a competência legalmente estabelecida. A redacção final será submetida a revisão jurídica em Moçambique."
  ],
  [
    "18. Disposições finais",
    "Estas condições propostas devem ser lidas com a oferta comercial aceite, documentação técnica, aviso de privacidade e demais anexos aplicáveis. Em caso de divergência, a hierarquia dos documentos deve ser estabelecida expressamente no contrato definitivo e respeitar a legislação imperativa. A presente versão é exclusivamente para revisão; não possui data de entrada em vigor e não substitui condições anteriormente contratadas."
  ]
].map(Object.freeze))
});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function licenseTermsDocument(){
 const d=LICENSE_TERMS;
 return {title:d.title,subtitle:'Ubuntu Service, Lda. | Versão '+d.version+' | RASCUNHO PARA REVISÃO JURÍDICA',
 watermark:'RASCUNHO - SEM VIGÊNCIA',
 paragraphs:[
  {text:'ESTADO DO DOCUMENTO',bold:true},
  'Minuta de '+d.preparedAt+'. Sem data de entrada em vigor. Não constitui proposta vinculativa, aceitação ou alteração de contrato existente.',
  ...d.clauses.flatMap(([title,body])=>[{text:title,bold:true},body])
 ]};
}
export function renderLicenseTerms({admin=false}={}){
 const d=LICENSE_TERMS;
 return '<section class="'+(admin?'pronto-admin-panel':'shop-box')+'" data-license-draft><h3>'+esc(d.title)+'</h3>'+
 '<p><strong>RASCUNHO PARA REVISÃO JURÍDICA — SEM VIGÊNCIA</strong> · Versão '+esc(d.version)+'</p>'+
 '<p>Minuta original da Ubuntu Service, Lda. A consulta ou descarga não representa aceitação de condições nem substitui o contrato vigente. Não integra o dossier oficial da AT.</p>'+
 '<details><summary>Consultar minuta completa ('+d.clauses.length+' cláusulas)</summary>'+
 d.clauses.map(([title,body])=>'<h4>'+esc(title)+'</h4><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(body)+'</p>').join('')+'</details>'+
 '<button type="button" data-license-draft-download>Descarregar minuta em PDF</button>'+
 (admin?'<p><strong>Antes da publicação:</strong> confirmar identificação legal, política comercial, assistência, dados pessoais, alojamento, retenção e exportação, obrigações regulatórias e revisão jurídica. A publicação e aceitação contratual exigem intervenção própria.</p>':'')+
 '<p role="status" aria-live="polite" data-license-draft-status></p></section>';
}
export function mountLicenseTerms(root,{isCurrent}){
 const panel=root.querySelector('[data-license-draft]');if(!panel||panel.dataset.licenseMounted)return;
 panel.dataset.licenseMounted='true';
 const status=panel.querySelector('[data-license-draft-status]'),button=panel.querySelector('[data-license-draft-download]');
 button.addEventListener('click',e=>{
  e.stopPropagation();if(!panel.isConnected||!isCurrent())return;
  try{
   const bytes=textDocumentPDF(licenseTermsDocument());
   if(!panel.isConnected||!isCurrent())return;
   downloadDocumentPDF(bytes,'pronto-pos-condicoes-licenciamento-rascunho-v'+LICENSE_TERMS.version+'.pdf');
   status.textContent='Minuta preparada. Sem vigência contratual.';
  }catch{status.textContent='Não foi possível preparar o PDF da minuta.';}
 });
}
