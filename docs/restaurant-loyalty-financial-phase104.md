# Fase 10.4 — Preparação das recompensas financeiras

Este PR em rascunho contém o cadastro bloqueado de descontos em meticais, percentuais e produtos gratuitos, por filial, com pontos, consumo mínimo e validade a contar da criação. Só proprietário/gerente de restaurante Premium activo pode cadastrar. A restrição no banco impede activação até existir integração financeira segura. A lista de produtos apresenta até 500 activos da filial. Nenhum ponto, documento fiscal ou stock é modificado.

O SQL candidato está em `supabase/staged/restaurant_loyalty_financial_phase104.sql`; o CI gera uma migração com a CLI Supabase num ambiente descartável. Ainda não é migração de produção. Não aplicar nem publicar sem revisão e testes aprovados.

Bloqueios restantes: desconto por linha e base tributável, regras fiscais de produtos gratuitos, integração de cotação com reserva/consumo atómico de pontos, reversões e notas de crédito, contabilidade e reconciliação. A função restaurant_complete_tab_sale usa o motor de vendas existente; a cobrança actual envia desconto zero. O trigger loyalty_consume_on_paid captura erros para benefícios não monetários; para descontos financeiros essa tolerância não é suficiente. Não remover a restrição de activação antes de resolver estes pontos.

## Candidate settlement integration

The staged settlement code extends the quote fingerprint with one reserved general discount; only owner/manager may settle it, the canonical sale engine applies VAT and stock, and a private reconciliation checks the sale and consumes points before tab closure. The existing authorized FR accounting workflow checks revenue, tax, settlement and balanced journal against the sale. The UI confirms the authoritative discounted amount. The activation lock is deliberately retained; a disposable test transaction temporarily removes it solely to exercise synthetic settlement, then rolls back. No new fiscal release or real issuance occurs. Free-product line taxation, financial redemption reversal/refund policy, customer request UI, and actual end-to-end fiscal document/GL issuance tests remain outstanding. Do not remove the production activation lock.
