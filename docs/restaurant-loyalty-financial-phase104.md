# Fase 10.4 — Preparação das recompensas financeiras

Este PR em rascunho contém o cadastro bloqueado de descontos em meticais, percentuais e produtos gratuitos, por filial, com pontos, consumo mínimo e validade a contar da criação. Só proprietário/gerente de restaurante Premium activo pode cadastrar. A restrição no banco impede activação até existir integração financeira segura. A lista de produtos apresenta até 500 activos da filial. Nenhum ponto, documento fiscal ou stock é modificado.

O SQL candidato está em `supabase/staged/restaurant_loyalty_financial_phase104.sql`; o CI gera uma migração com a CLI Supabase num ambiente descartável. Ainda não é migração de produção. Não aplicar nem publicar sem revisão e testes aprovados.

Bloqueios restantes: desconto por linha e base tributável, regras fiscais de produtos gratuitos, integração de cotação com reserva/consumo atómico de pontos, reversões e notas de crédito, contabilidade e reconciliação. A função restaurant_complete_tab_sale usa o motor de vendas existente; a cobrança actual envia desconto zero. O trigger loyalty_consume_on_paid captura erros para benefícios não monetários; para descontos financeiros essa tolerância não é suficiente. Não remover a restrição de activação antes de resolver estes pontos.
