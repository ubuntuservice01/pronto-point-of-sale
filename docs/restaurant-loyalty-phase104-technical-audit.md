# Fase 10.4 — Auditoria técnica e fiscal preliminar

Data: 8 de Dezembro de 2026. PR #144. Base auditada: 61bc870e07971c9081eb27e52ff982bebe2a3ebe. Não constitui certificação da AT.

## Evidências verificadas

- CI isolado 47985186452: aprovado, incluindo propostas fiscais e devoluções.
- CI full schema 47985186445: reconstrução das migrações concluída; teste integrado interrompido em save_gl_config, SQLSTATE 42702, expressão a.code=code. Corrigido no SQL candidato, mantendo permissões e validação de contas.
- Produção: consulta de leitura confirmou zero empresas com fiscal_issue_release.enabled=true. Não foi alterado esse controlo.
- Oferta: a revisão fiscal imutável contém custo/lote, classificação proposta, IVA da aquisição, base/taxa proposta e referência. Toda proposta da API permanece approved=false.
- Código anterior de descontos: cálculo e conferência de venda/IVA/stock/GL no candidato. Falta prova de execução integral de Factura-Recibo e Nota de Crédito no mesmo ambiente.
- Reversões: retorno integral e conferência de snapshots repõem pontos no candidato. O processo não exige Nota de Crédito efectivamente emitida/postada antes de repor pontos; é necessário decidir se isso é exigível e testar a reconciliação final.
- Benefícios: o trigger histórico de consumo captura excepções; o candidato de desconto usa consumo transaccional explícito. O novo guardião impede entrega/consumo e pagamento com oferta pendente sem adaptador fiscal.

## Reserva operacional candidata

Reserva interna de uma unidade indivisível do lote revisto, vinculada à reserva FIFO de pontos. Bloqueios por produto/lote, controlo de quantidade, identidade, filial, autorização fiscal e revisão aprovada. Falhas anulam o movimento de reserva e os pontos. Cancelamentos usam o estado released já existente e libertam o stock. O stock físico não é decrementado na reserva. O mecanismo não está ligado a um botão de resgate: o RPC actual mantém os produtos gratuitos excluídos. A proposta do proprietário não é uma aprovação fiscal. Testes descartáveis simulam os pré-requisitos para verificar o contrato; não são autorização real.

## Bloqueios críticos antes da publicação

1. Tratamento legal: distinguir desconto comercial condicionado de transmissão gratuita, determinar eventual base/IVA e documento fiscal. A Lei 10/2025 alterou o CIVA; a nova regulamentação Decreto 72/2026 entra em vigor em 10/01/2027. Confirmar texto consolidado, limites e tratamento de pontos com a AT. Não usar taxa zero automaticamente.
2. Implementar adaptador de entrega e documento fiscal conforme tratamento aprovado. Não usar ajuste de stock, desperdício ou desconto global como substituto de oferta. Integrar custo contabilístico com contas PGC autorizadas, sem gerar lançamento fictício de receita.
3. Testar corrida real entre reservas de membros distintos e vendas/transferências, expirador, deadlocks e devoluções de ofertas sem pagamento. O guardião de lote pode recusar conservadoramente uma venda que o FEFO convencional tentaria retirar do lote reservado; a selecção de lotes e o stock disponível da UI precisam de integração.
4. Validar alteração de regime/IVA, preço e custo entre revisão, reserva e entrega; fiscalização dos campos de linha, assinaturas e autorização. O candidato não aprova classificação nem emite qualquer documento fiscal.
5. Aprovar os três workflows no mesmo SHA; revisão de segurança, testes de reversão e idempotência integrados. Só depois avaliar migração/publicação. Os SQLs continuam em supabase/staged, não em migrações de produção.

Referências legais para revisão: https://www.pwc.pt/pt/pwcinforfisco/flash/mocambique/mocambique-iva-alteracao-civa.html ; https://www.pwc.pt/pt/pwcinforfisco/flash/mocambique/mocambique-alteracao-republicacao-regulamento-codigo-iva.html.

## Actualização da auditoria

No commit ed78070, os workflows de qualidade (47985803184) e PostgreSQL isolado (47985803207) terminaram com sucesso. O workflow integrado (47985803188) confirmou a correcção da ambiguidade na configuração GL e parou na restrição pronto_gl_posting_config_check1. O cenário fictício usava a mesma conta para banco, M-Pesa e e-Mola. A restrição é correcta e não foi removida; a nova fixture testa a rejeição e utiliza três códigos distintos do catálogo exclusivamente como placeholders de teste. Não há pagamentos móveis neste cenário, nem recomendação de usar depósitos a prazo/pré-aviso como contas de carteiras reais. A prova de FR/NC e lançamento GL ponta-a-ponta continua pendente até passar o workflow integrado.

## Teste adicional de concorrência

Novo cenário dedicado a duas ligações PostgreSQL e dois clientes independentes, cada um com pontos suficientes, a disputar a mesma última unidade. O teste verifica a rejeição da segunda reserva, inexistência de alocações órfãs, bloqueio de uma saída de stock convencional, libertação por cancelamento e depois por expiração usando a rotina existente. A base de teste é separada e descartável, com pré-requisitos sintéticos apenas nessa base. Ainda requer execução CI. Não existe autorização nem entrega real de oferta.

## Nova evidência fiscal integrada

No commit 815f3f0, qualidade (47987880508) e PostgreSQL isolado (47987880452) passaram. O workflow 47987880565 executou a venda sintética com desconto, as verificações da base/IVA, stock, reserva e consumo dos pontos, repetição da cobrança e persistência da identidade fiscal. A execução parou na pré-visualização da FR por erro 42702: sale_id é simultaneamente variável local e coluna de pronto_fiscal_sale_identity. A correcção qualifica essa coluna e os dados da tabela com alias fi, sem alterar o cálculo ou as permissões. A emissão, GL, devoluções e NC do teste completo ainda não foram executados com sucesso. A reserva concorrente das ofertas continua em teste. A correcção está apenas no candidato SQL, não em produção.
