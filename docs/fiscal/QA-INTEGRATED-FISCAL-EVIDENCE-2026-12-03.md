# 8.13 — Relatório preliminar de evidências técnicas
Data: 03/12/2026. Pronto POS / Ubuntu Service. Não constitui certificado, homologação ou conclusão de conformidade integral. Main observado: efb0374f754ddbff855a4740580ab158d1d4db33; execução https://github.com/ubuntuservice01/pronto-point-of-sale/actions/runs/47053285229 aprovada.

## Evidências verificadas
Consulta de leitura Supabase: 14 empresas, 14 cadeias válidas segundo audit_chain_check_internal, 629 eventos, 0 sem selo, 0 inválidos; zero documentos fiscais, séries e empresas autorizadas. RPC journaling instalada, execução anon negada, authenticated concedida (autorização por empresa dentro da função). RPC de reconciliação dos contadores, tabela ledger de impressão e barreira artigo 10 não instaladas na consulta inicial. Teste SQL artigo 10 em transacção revertida com funções/DDL do PR 111 e tabelas temporárias de fixtures: 6/6 (inserir autorização true, actualizar para true, inserir documento, inserir contador não zero, incrementar contador, preservar autorização false e contador zero). Teste de lógica de trigger, não prova de aplicação definitiva nem integração real. Sem escrita permanente, sem documentos reais, sem exposição de dados de clientes.

## Execuções CI
| PR | Execução | Resultado | Integrado na main |
|---|---|---|---|
|94 X/Z|47036761756|falha|não|
|95 treino|47037123093|falha|não|
|96 originais/cópias|47037482155|falha|não|
|97 journal|47039766015|sucesso|sim|
|102 contadores|47043485769|sucesso|não|
|103 assinatura|47044393569|sucesso|não|
|106 QR|47047447523|sucesso|não|
|107 máquina|47048577569|sucesso|não|
|108 recuperação|47049867040|falha|não|
|110 modelos|47052313762|falha|não|
|111 art.10|47052796908|sucesso|não|

Consultar https://github.com/ubuntuservice01/pronto-point-of-sale/actions/runs/ seguido do ID. As cinco falhas são na etapa Automated tests. Logs 94/95/96/108 mostram customer-loading (texto técnico), fiscal-workbench (expectativas antigas de activação do proprietário e fluxo de emissão), gl-reports (linha contabilística inválida). 96/108/110 mostram ainda expectativa de impressão directa de documento fiscal incompatível com novo bloqueio. Exemplos, não lista exaustiva. Não remover controlos para satisfazer testes antigos; actualizar expectativas apenas após confirmar comportamento requerido, corrigir defeitos reais. Rebase das branches sobre main actual; resolver conflitos e retestar. PR 106 depende de 103; PR 108 depende de 96; 110 sobrepõe impressão de 96.

## Plano de aceitação integrado ainda por executar
1. Integrar branches em ambiente isolado, executar CI e SQL em ordem de dependências, validar permissões e isolamento entre empresas.
2. Fixtures de FT/FR/RC/NC/ND: totais, impostos, descontos, isenção, notas, imutabilidade, numeração por ano, concorrência e rollback, sem dados reais.
3. Validar X/Z, modo treino, originais/cópias, proforma, journaling por talão, exportação de auditoria oficial, assinatura e QR/SCT com formato aprovado.
4. Máquina fiscal/SGMF: protocolo oficial, sandbox, registo, relógio, falhas de energia/papel/rede, memória, resposta incerta e recuperação sem duplicar.
5. Testar restauração de backup, retenção, impressão térmica e A4, evidências de homologação por versão. Validar todos os requisitos de art. 10/11/12 do Diploma 24/2016 e art. 10 do Diploma 52/2021 com AT.
6. Registar ambiente, versão, data, caso, pré-condições, resultado esperado/observado, evidência, responsável e decisão. Não chamar aprovado a caso não executado. Protocolo, hardware, assinatura oficial, emissão e SGMF bloqueados até validação AT. Nenhuma auditoria real de documento fiscal emitido possível porque contagem é zero.

Conclusão: evidências preliminares disponíveis; 6/11 CI aprovadas isoladamente, 5/11 falhadas; teste de trigger 6/6 em rollback. Testes integrados end-to-end e certificação não concluídos. Publicação Lovable não verificada.
