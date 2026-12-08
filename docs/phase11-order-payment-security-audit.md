# Fase 11 — Auditoria de pedidos, preços, quantidades, descontos e pagamentos

Data: 8 de Dezembro de 2026. Base bd6f46fc1293f3b258ccc53fb2352caafe3b3d1f. Inspecção read-only do Supabase instalado. PR #144 excluído. Candidato SQL e testes descartáveis; nenhuma emissão fiscal ou venda real.

## Evidências verificadas

- 87 vendas consultadas por agregados: zero divergências subtotal - desconto = total; zero divergências soma de linhas = subtotal; zero divergências soma de alocações = total nas vendas não a crédito. Zero autorizações fiscais activadas. Estes controlos não comprovam legitimidade de cada recebimento externo, nem ausência histórica de fraude.
- Pedido QR: totais recalculados no servidor; produto e preço de catálogo, extras e menu publicados, identidade e quantidade conferidos; decisão pelo balcão. A função de liquidação com snapshots é privada e revogada para anon/authenticated. A venda pública não pode escolher preço de snapshot. Testes anteriores phase05/06 cobrem manipulação de preço, produto externo, unidade, stock e prazo.
- Checkout: estado dos pedidos de cozinha/balcão e QR pendentes bloqueia pagamento. Fingerprint SHA-256 inclui composição, preços, estado e elementos fiscais; bloqueios tab/cash/product/fiscal e idempotência. Trigger de desconto exige owner/manager e vendedor igual ao actor. Motor verifica soma de alocações e numerário recebido, saldo físico e lotes FEFO. Métodos digitais dependem de confirmação humana, não confirmação do provedor.

## Lacunas e correcções candidatas

1. A função convencional public.pronto_restaurant_action('tab_pay') aceitava novos pagamentos sem quote_fingerprint, mesmo para restaurante. A UI actual de restaurante utiliza pronto_restaurant_checkout, que já exige fingerprint. O candidato exige fingerprint também no caminho convencional de restaurantes e rejeita campos inesperados de pagamento (ex.: desconto). Mantém replays já pagos, e mantém o fluxo antigo para outros tipos de negócio, que ainda o utilizam. Esta mudança obriga dispositivos de restaurante antigos a actualizar antes de efectuar novas cobranças. Não confundir fingerprint (conferência de estado) com assinatura ou autorização.
2. merchant_action_core e credit_action declaravam v_qty numeric(16,3), arredondando antes do teste v_qty<>round(v_qty,3). Candidato valida em numeric sem escala antes de guardar; rejeita precisão efectiva superior a três decimais, em vez de arredondar silenciosamente. Mantém triggers de venda fraccionada e limites de quantidade.
3. Replays de venda normal e crédito verificavam apenas hash/chave e negócio antes da validação de propriedade do caixa. Candidato exige também seller_id e branch_id originais, sem mudar hashes históricos ou criar nova venda.
4. credit_action, venda normal com cliente: retry actualizava os campos de cliente de venda já concluída, inclusive a ligação de um cliente a uma venda inicialmente anónima. Candidato torna retry read-only, só confirma cliente já vinculado e não reescreve snapshot histórico. Alteração posterior legítima de dados fiscais deve seguir fluxo próprio, não retry.
5. Venda com apenas pagamentos digitais podia devolver troco positivo se cash_received_cents fosse positivo. Candidato rejeita numerário recebido sem alocação em numerário, preservando pagamentos mistos.

## Verificação e limites

Candidato em supabase/staged/restaurant_security_phase11_payment.sql, testes novos em tests/sql/phase11-security-payment-full.sql. Regressões existentes de QR e checkout passaram a ser executadas pelo full schema workflow; testes anteriores de pagamento directo recebem quote actual nos casos em que o controlo em teste é outro. A reconstrução histórica do GitHub não inclui todos os scripts de docs/sql aplicados em produção; não afirmar equivalência integral. Não há instalação até aprovação. Manter autorização fiscal bloqueada. Próximas etapas: rever concorrência real entre caixas, pagamentos de dívidas/devoluções e validação de referências externas; investigar gateway/provider antes de afirmar pagamento M-Pesa/e-Mola verificado. Não activar descontos financeiros de Rewards; PR #144 separado.
