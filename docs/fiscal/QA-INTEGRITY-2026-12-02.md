# Evidência de QA — fase 4.5 — 02/12/2026

## Executado
Commit analisado: 45af0829b6f764bba5f34f1b563675b3b1a636dd. Node v22.16.0. Os dois ficheiros foram reproduzidos localmente e os identificadores Git confirmados:
- src/fiscal-export-integrity.js: 78d5a1dac37c313efc0e58a07e8ec2a20f1dccc6
- tests/fiscal-export-integrity.test.mjs: 88a29aca19ce926f9586ad747eeaad4361fd4c6d

Comando: node --test tests/fiscal-export-integrity.test.mjs
Resultado: 5 testes, 5 aprovados, 0 falhas. SHA-256 conhecido; original/alteração/truncagem; comprovativo inválido; diário; razão.

## Browser: não aprovado nem reprovado funcionalmente
Chromium 144.0.7559.96 iniciou. A navegação local de QA foi bloqueada com ERR_BLOCKED_BY_ADMINISTRATOR, antes do carregamento da página. A clonagem directa do GitHub também falhou por resolução DNS. Não foi possível testar a integração autenticada, o fluxo de impressão ou o ambiente publicado. Não se contornaram estes bloqueios. O novo harness não foi executado com sucesso.

## Reproduzir em ambiente autorizado
Executar node --test tests/fiscal-export-integrity.test.mjs. Instalar Playwright e o Chromium numa estação de QA, executar python tests/fiscal-integrity-browser.py. O harness usa o módulo real de integridade, o gerador XLSX real e dados fictícios; não efectua chamadas ao Supabase. Catorze verificações previstas. Para QA integrada, usar conta de testes autorizada e dados fictícios: abrir Fiscal e IVA, gerar relatórios de cada tipo, descarregar ficheiro e comprovativo, verificar original e cópia alterada, testar troca de empresa, acesso de caixa, sessão bloqueada e PDF. Guardar resultados efectivos, capturas e versão. Não activar emissão fiscal oficial para testar.

## AT — dependência externa
O Aviso 40/AT/DGI/2025 orienta fornecedores a obter requisitos técnicos e procedimentos de certificação da AT. Referência: https://ocam.org.mz/2025/06/perguntas-frequentes-sobre-a-facturacao-electronica/ e https://help.ila.cegid.com/primavera/docs/1744041274.
O modelo de referência PT não é o XSD oficial moçambicano. Obter especificações, validar ficheiros e preparar memória descritiva, evidências de testes e demonstração para apreciação da AT. Apenas a autoridade competente pode homologar. Não há certificado ou decisão de homologação confirmado.
