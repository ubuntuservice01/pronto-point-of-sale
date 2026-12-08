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


## Reserva controlada de benefícios não monetários (entrega em desenvolvimento)

A segunda migração `20261207190000_restaurant_loyalty_reservation_phase10.sql`
prepara uma operação **exclusiva da equipa autenticada** que:

1. Exige restaurante Premium activo, programa de pontos ligado, comanda aberta e
   cliente identificado presencialmente.
2. Aceita apenas recompensas de tipo `benefit` (sem desconto, produto,
   alteração de stock ou documento fiscal) enquanto o motor fiscal não
   estiver integrado. As recompensas começam desactivadas e não existe
   ainda interface para activar benefícios financeiros.
3. Reserva pontos com bloqueio da linha do membro e chave de idempotência.
   O saldo disponível subtrai reservas válidas, mas a reserva regista
   apenas um movimento informativo de zero pontos no livro imutável.
4. Permite recuperar o estado pela mesma referência e libertar uma reserva,
   preservando um movimento de auditoria. Uma reserva expirada deixa
   de reduzir a disponibilidade e é reconciliada antes da próxima reserva.
5. Ao pagar a comanda, regista o consumo único e o débito de pontos,
   sem mexer na venda, pagamento, recibo ou stock.
6. Em caso de devolução, a atribuição de pontos recebida na visita é
   revertida por lançamento compensatório. Se o saldo ficar negativo,
   uma nova reserva é bloqueada até haver pontos suficientes.

**Não é uma função publicada para comerciantes.** Ainda falta o catálogo
operacional, a escolha do cliente, confirmação do benefício, integração
da prestação efectiva, FIFO de lotes, expiração dos pontos ganhos e
regulamentação de descontos e brindes. A utilização de benefícios financeiros
na cobrança permanece expressamente bloqueada nesta entrega.

### Evidências reprodutíveis sem custo de branch Supabase

O workflow `Pronto Rewards PostgreSQL Isolated` usa PostgreSQL 16
num contentor temporário do GitHub Actions. Instala os dois ficheiros SQL
contra um conjunto mínimo de contratos das tabelas já existentes e executa:

- `tests/sql/loyalty-phase10-tests.sql`: isolamento de empresas,
  consentimento e revogação, visita paga única, atribuição, devolução,
  auditoria e livro imutável;
- `tests/sql/loyalty-phase10-reservation-tests.sql`: saldo suficiente,
  reserva repetida, bloqueio de saldo negativo, libertação, recuperação,
  consumo apenas após pagamento e devolução subsequente.

Os testes são **descartáveis** e usam `BEGIN … ROLLBACK`. Não substituem
testes de integração no esquema integral de produção, concorrência
com duas transacções reais e validação da cobrança/IVA. O PR continua
em rascunho até essas lacunas estarem resolvidas.


## Continuação: pedido pelo QR, autorização e entrega no balcão

**Estado: implementado no PR #141 em rascunho; não instalado nem publicado.**
As referências a funcionalidades pendentes nas secções anteriores descrevem o
estado das entregas intermédias, não o estado actual do código.

A segunda migração inclui agora a tabela privada
`pronto_private.loyalty_reward_requests`, controlada por uma credencial
rodada de uma sessão já autorizada e **verificada presencialmente**.

Fluxo operacional:
1. O cliente identifica-se pela sessão autorizada e vê no telemóvel os
   benefícios não monetários disponíveis, saldo disponível e saldo reservado.
2. Escolhe **Pedir benefício ao balcão**, gerando uma referência de pedido.
   O pedido não consome nem reserva pontos.
3. O caixa abre **Pedidos de recompensas** em Mesas e pedidos, actualiza a
   fila e confirma presencialmente ou recusa a solicitação.
4. A autorização faz uma reserva atómica e idempotente (15 minutos),
   impedindo a utilização dupla dos pontos.
5. Depois de prestar efectivamente o benefício, o funcionário selecciona
   **Confirmar benefício entregue**. Esta operação é auditada, e é distinta
   da aprovação do pedido.
6. Apenas quando o benefício foi entregue e a comanda foi paga é
   lançado o débito imutável dos pontos.
7. Reserva expirada, comanda cancelada ou comanda paga sem entrega
   confirmada **libertam** os pontos. Pedidos ainda pendentes são
   cancelados automaticamente no encerramento da comanda.
8. Perda de ligação permite consultar os pedidos pela mesma sessão;
   o balcão recupera as autorizações pela lista de pendências.

Os campos, referências e decisões são restritos à empresa, filial e sessão.
A entrada do cliente é a credencial secreta rotacionada, não o QR público.
Não são expostos nomes, números de telefone nem livros de pontos na fila.

### Âmbito e riscos ainda pendentes

- Não foram habilitados descontos em MT, percentagens, brindes com produto,
  alterações de stock ou documentos fiscais; estes casos exigem integração
  explícita com os motores contabilístico e de facturação.
- Não foi implementada a expiração FIFO de **pontos ganhos**, acumulados em
  diferentes visitas, nem a gestão de campanhas de aniversário/regresso.
- Falta conciliação operacional de falhas assinaladas em auditoria,
  simulação de transacções concorrentes reais em duas ligações, aprovação
  formal e validação das migrações no esquema Supabase integral.
- Não se podem apresentar benefícios como certificados pela Autoridade
  Tributária. A Fase 09 publicada não foi alterada.

Este código é submetido a testes PostgreSQL 16 descartáveis do GitHub
Actions e à suite JavaScript do POS. Estes testes são úteis mas não
equivalem a um ensaio fiscal, à validação de RLS no esquema integral,
nem à publicação em produção.


## Fase 10.1 — Processamento periódico de expiração (preparado, NÃO activado)

O motor privado \`pronto_private.loyalty_expire_due_batch(p_limit integer default 100)\` selecciona um conjunto finito de membros cujos pontos já venceram ou cujas reservas caducaram. As linhas de membros são bloqueadas com \`FOR UPDATE SKIP LOCKED\` para reduzir conflitos entre execuções paralelas. A execução chama \`loyalty_expire_member\`, preserva os pontos associados a reservas válidas, regista movimentos imutáveis \`expire\` e pode ser repetida sem voltar a retirar os mesmos pontos.

**Atenção:** a aplicação destas migrações em produção está proibida antes da revisão de integridade, concorrência, RLS e autorização explícita. A instalação do \`pg_cron\` também não é automática. O PR não activa nenhum agendamento.

Após aprovação, num ambiente **isolado** com PostgreSQL/Supabase completo e extensão \`pg_cron\` disponível, verificar primeiro:

\`\`\`sql
select extname from pg_extension where extname = 'pg_cron';
select pronto_private.loyalty_expire_due_batch(100);
\`\`\`

Exemplo de **activação manual e posterior à homologação**, executado exclusivamente pelo administrador da base de dados e apenas depois da publicação autorizada:

\`\`\`sql
select cron.schedule(
  'pronto-rewards-expire-points',
  '*/15 * * * *',
  'select pronto_private.loyalty_expire_due_batch(100)'
);
\`\`\`

Para desactivar:

\`\`\`sql
select cron.unschedule('pronto-rewards-expire-points');
\`\`\`

O job deve ser monitorizado nas execuções Cron; um lote não significa que todos os membros sejam processados numa única passagem. Ajustar a frequência e o limite à capacidade do projecto, sem executar a rotina com privilégios \`anon\` ou \`authenticated\`.

**Validações obrigatórias antes da activação:** executar as migrações do PR sobre uma branch Supabase separada que replique o esquema real; exercitar concorrência com duas ligações; verificar revogação e acesso ao esquema privado; confirmar ausência de alterações fiscais, de caixa e de stock; executar o CI completo e uma reconciliação de saldos, reservas e lotes.
