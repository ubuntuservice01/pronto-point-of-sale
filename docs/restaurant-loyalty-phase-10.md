# Fase 10 — Pronto Rewards (implementação inicial em revisão)

Estado: **branch de desenvolvimento — não instalada, não integrada nem publicada.**

Esta entrega prepara uma base aditiva para fidelização por restaurante. O programa nasce
desligado. Não altera o POS convencional, vendas, recibos ou documentos fiscais.

## Implementado nesta proposta

- Gestão pelo proprietário/gerente: activar ou desligar o programa; criar regras versionadas
  por filial, com consumo mínimo em MT, pontos, prioridade, janela e desafio de visitas.
- Verificação presencial e auditada pelo balcão de uma sessão de mesa já autorizada; o
  WhatsApp digitado pelo cliente é **declarado**, não validado por si.
- Um só cliente verificado por comanda partilhada pode receber pontos automáticos;
  comandas com identidades divergentes exigem revisão, sem crédito automático.
- Uma visita conta apenas após a venda confirmada, com referência à comanda e venda
  existentes; nenhuma atribuição retroactiva sem consentimento e regra explícitos.
- Regras aplicadas pelo servidor em transacção, com série de versões append-only e
  livro de pontos imutável. Um crédito por visita concluída e regra, sem duplicações.
- Devoluções recalculam elegibilidade e lançam reversão compensatória imutável;
  não apagam o histórico.
- Tabelas preparatórias para prémios, reservas, resgates e consentimentos separados,
  **sem conceder acesso público nem activar os benefícios financeiros**.

## Antes de considerar a Fase 10 concluída

As seguintes funcionalidades estão **pendentes** e não podem ser anunciadas como
disponíveis aos clientes: resgate de pontos e descontos integrado no motor de venda,
reserva/libertação FIFO por lote e vencimento, saldo individual verificado pelo QR,
consentimento/revogação no painel, catálogo completo de prémios operacionais,
conciliação de pontos já gastos em reembolsos, e testes SQL integrados em ambiente
isolado com vários pagamentos e devoluções concorrentes.

A migração não deve ser aplicada em produção até haver testes efectivamente executados
na base de dados isolada e autorização específica. Ninguém deve activar fidelização
através de uma função ainda não homologada.

## Referência

PRD Pronto Restaurante Premium v1.0, secções LOY-01 a LOY-11 e DB-01/DB-02.

## Continuação da implementação

- Consulta do saldo individual, últimos 20 movimentos e catálogo informativo no telemóvel apenas com token rodado e identidade verificada no balcão. Após pagamento, leitura disponível por uma janela limitada a 30 minutos, sem permissão para alterar consentimento ou repetir pedidos.
- Preferência de marketing separada, por decisão explícita do cliente e com registo de revogação. Desactivar o marketing não desactiva pontos nem a compra.
- Suspensão individual de campanha: cria versão nova inactiva; preserva créditos históricos e exige a versão esperada para evitar decisões concorrentes.
- Uma falha interna do módulo opcional de pontos gera evento de auditoria para conciliação, sem impedir a venda ou devolução confirmada.
- **Permanecem pendentes:** resgates operacionais/financeiros e respectiva reserva até ao pagamento, expiracão FIFO por lote, testes SQL isolados, investigação de concorrência, ferramentas de conciliação e publicação autorizada. O CI de navegador não comprova essas condições.
