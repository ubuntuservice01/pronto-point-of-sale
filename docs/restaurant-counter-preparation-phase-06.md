# Fase 06 — confirmação, cozinha/bar e entrega

## Funcionamento

A fila de pedidos digitais existente passa a permitir decisões pelo proprietário,
gerente ou caixa da empresa e filial autorizadas. O operador confere o pedido com
o cliente, selecciona as linhas que aceita e confirma presencialmente. Uma linha
é aceite com a quantidade original completa. Para rejeitar todo o pedido ou uma
parte, é obrigatório indicar um motivo entre 3 e 180 caracteres.

A decisão aceite acrescenta os artigos à **mesma comanda** da sessão da mesa.
Uma restrição única por pedido/linha, a revisão e os bloqueios transaccionais
impedem duplicações. Um pedido misto gera linhas de cozinha e de bar segundo o
sector configurado na publicação da ementa. O pedido pendente não vai para
produção e a decisão não cria venda nem desconta stock.

O cliente recebe o resultado na página da mesa: valor solicitado, valor histórico
confirmado, linhas aceites/rejeitadas, motivo e estado de cada artigo. Terminar
uma sessão bloqueia o acesso e novos pedidos; uma decisão já aceite conserva
o seu efeito na comanda. A consulta terminal de um envio incerto continua a
mostrar somente uma confirmação genérica, sem artigos ou dados pessoais.

## Preparação e entrega

| Estado | Acção e autorização |
| --- | --- |
| Na fila | Criado pelo balcão ao aceitar o artigo |
| Em preparação | Início explícito pelo operador autorizado; hora do servidor |
| Pronto | Conclusão explícita; hora do servidor e aviso no balcão |
| Entregue | Confirmação pelo balcão ou atendimento de mesas, apenas após pronto |
| Cancelado | Responsável e motivo, seguindo as regras da comanda |

As credenciais da cozinha só consultam e alteram artigos do seu sector e das
filiais atribuídas. A preparação do bar fica no painel existente do balcão.
As fichas de produção mostram mesa/referência, produto, quantidade, extras e
observação; não mostram nome/contacto do cliente nem preços. O perfil de
atendimento de mesas ganha apenas a entrega de artigos digitais prontos,
através de uma RPC específica, sem acesso a cobrança.

A campainha já existente agrupa artigos prontos por pedido. A notificação visual
permanece enquanto há artigos prontos por entregar. O som depende da opção
activada pelo operador, é agrupado por leitura e não se repete para o mesmo
evento. A primeira leitura dos artigos prontos é silenciosa.

O cancelamento digital antes de pronto exige proprietário/gerente. Depois de
entregue, o fluxo existente permite pedir revisão, decidir devolução/perda ou
recusar o cancelamento. Um cancelamento mantém o histórico da decisão, mas
retira o artigo do total actual a cobrar. A interface actualiza estados e
controlos sem apagar um motivo que o operador esteja a escrever.

## Revalidação e stock

Antes de aceitar, o servidor volta a verificar a sessão, comanda, filial,
Premium, publicação, produto, unidade, extras, preço, classificação fiscal e
disponibilidade. Também considera as quantidades já pendentes nas comandas
abertas da filial. As confirmações digitais são serializadas por filial.

Uma alteração relevante da cotação exige reconfirmação: o balcão deve comunicar
o motivo, rejeitar o pedido antigo e o cliente actualiza o carrinho antes de
enviar novamente. O servidor nunca substitui silenciosamente o valor pedido.

Não é criada uma reserva física nem uma ficha técnica de ingredientes. O stock
é novamente validado na cobrança e baixado pelo motor existente, com lotes FEFO
e movimentos atómicos. Extras continuam componentes do preço do produto; o
mapeamento a ingredientes/stock de extras pertence à fase de fichas técnicas.

## Integração com a caixa existente

As linhas digitais preservam preços, extras, nomes e arredondamento por linha
confirmados no servidor. Linhas convencionais conservam a regra anterior de
agregação por produto e preço actual. Ambas podem coexistir na mesma comanda.
A cobrança usa o mesmo motor de venda, lotes, pagamentos e fiscalidade.

O motor privado foi extraído para `merchant_action_core(text,jsonb,jsonb)`.
O método existente de dois argumentos continua a ser a entrada habitual; não
aceita preços fornecidos pelo navegador. Só um adaptador privado, sem permissão
de execução para clientes, fornece linhas valorizadas a partir das tabelas da
comanda e do pedido. Não se criam produtos artificiais nem se alteram quantidades
para representar extras.

Uma alteração posterior do preço não altera a linha digital confirmada. Uma
alteração da unidade, da possibilidade de fraccionamento ou da configuração
fiscal bloqueia a cobrança até o responsável resolver a configuração. Uma
verificação fiscal e um bloqueio partilhado curto das tabelas de configuração
evitam que uma alteração concorra com o cálculo do IVA. O operador recebe uma
mensagem específica; nenhuma venda parcial ou baixa de stock fica gravada.

Várias variantes podem gerar linhas de venda para o mesmo produto. A devolução
existente continua por produto e proporcional ao seu valor vendido. A consulta
de devoluções agrega a quantidade dessas variantes, e a detecção de devolução
integral compara as quantidades totais, impedindo fechar prematuramente a venda.
O recibo de venda conserva as linhas e nomes dos extras confirmados.

A migração inclui as definições de cálculo fiscal cumulativo de devoluções já
existentes no servidor e utilizadas pelos ensaios. Isto torna essas dependências
explícitas também para instalações a partir do repositório, sem mudar a fórmula
fiscal que já se encontra em produção.

## Recuperação, isolamento e dados

- Cada decisão usa uma chave UUID e a revisão do pedido. Repetir a mesma chave
  com o mesmo conteúdo devolve o resultado; alterar conteúdo ou revisão gera
  conflito. Uma decisão concorrente só pode ter um vencedor.
- O navegador guarda apenas pedido, revisão e chave, por operador/empresa/filial.
  Nome, contacto, motivo e conteúdo da decisão ficam em memória, sem storage.
- Depois de uma resposta perdida, a interface consulta a chave exacta antes de
  repetir. Uma ausência de resultado não prova que uma chamada antiga nunca
  chegará. Após recarregar, uma nova decisão exige confirmação explícita e nova
  chave; a comparação de revisão continua a impedir decisões duplicadas.
- Leituras/respostas antigas são descartadas após mudança de filial, sessão,
  revisão ou bloqueio por PIN. Um total desactualizado não é cobrado em silêncio.
- As tabelas continuam privadas, com RLS e sem acesso directo de `anon` ou
  `authenticated`. Os novos helpers são revogados; as RPCs de funcionários
  exigem POST, utilizador, função e âmbito autorizado.
- As notificações mostram mesa/referência. Os contactos completos não são
  enviados à cozinha/bar. A configuração fiscal fica no servidor.

## Contratos

| RPC | Finalidade |
| --- | --- |
| `pronto_restaurant_guest_order_decide` | Decisão única com revisão, chave, índices aceites, motivo e confirmação presencial |
| `pronto_restaurant_guest_order_lookup` | Resultado exacto da decisão, independente da paginação da fila |
| `pronto_restaurant_guest_order_queue` | Pedidos pendentes e decisões recentes da filial |
| `pronto_restaurant_guest_item_deliver` | Entrega idempotente de artigo digital pronto |
| `pronto_restaurant_snapshot` | Comandas existentes, sectores e totais correctos com extras |
| RPCs existentes de cozinha/comanda | Preparação, revisão de cancelamentos e cobrança |

`total_cents` é o valor solicitado; `accepted_total_cents` é `null` antes de
decidir, zero quando rejeitado, ou o valor histórico aceite. O total vivo da
comanda é separado e exclui cancelamentos. `decision_key`, dados de funcionário
e identificadores internos de produção não pertencem ao DTO público do cliente.

## Migrações e validação

As migrações de decisões/produção e de integração financeira são instaladas por
esta ordem. A primeira não permite aceitar enquanto a segunda não disponibilizar
a capacidade de cobrança com snapshots; rejeição e consulta permanecem seguras.

```bash
npm run check
npm test
npm run build
npm run verify:build
```

Os testes de navegador usam Chrome/Chromium real. As suites SQL executam fixtures
sintéticas com `BEGIN`/`ROLLBACK`, papéis reais e várias empresas/filiais:

- `tests/sql/phase06-restaurant-decisions.sql`: decisões, reconfirmação,
  isolamento, idempotência, sectores, entrega e ausência de efeitos prematuros.
- `tests/sql/phase06-restaurant-checkout.sql`: extras, variantes, fraccionamento,
  comanda mista, preço confirmado, stock, IVA, cobrança única e devoluções.
- As regressões convencionais de mesas, cozinha, caixa, cliente e devoluções
  continuam a integrar a validação da entrega.

O PR conserva os resultados finais, as versões de migração instaladas, a revisão
integrada e a comparação do manifesto e ficheiros publicados. O acompanhamento
completo, chamadas, conta e a previsão por capacidade continuam nas fases
seguintes do PRD; esta entrega não inventa uma hora estimada de conclusão.

### Estado desta revisão — 7 de Dezembro de 2026

A validação local completa passou: **770 testes, 770 aprovados, zero falhas e
zero ignorados**, incluindo Chromium. Sintaxe, compilação e integridade dos
192 ficheiros da publicação também passaram. O detector final de foco foi
verificado novamente no teste de serviço com os dashboards reais.

As duas suites novas de SQL e a regressão convencional de comanda passaram com
as migrações numa transacção revertida. A revisão independente alinhou depois
a aquisição do bloqueio do caixa antes dos produtos nas devoluções em dinheiro,
para coincidir com a ordem da cobrança. Essa alteração final deve integrar a
reexecução das suites SQL na instalação autorizada.

**Migrações ainda não instaladas em produção:**

- `20261207114403_restaurant_guest_order_decisions.sql`
- `20261207114835_restaurant_guest_snapshot_checkout.sql`

A revisão automática rejeitou um pacote posterior de ensaio com DDL, por
considerar insuficientemente explícita a autorização de produção para mudanças
de cobrança/devoluções e exigir o fluxo próprio de migrações. A chamada não foi
repetida. Uma leitura posterior confirmou ausência das novas colunas/RPCs e de
empresas/produtos sintéticos persistentes. A regressão clássica
`tests/sql/restaurant-tabs-kitchen.sql` permanece por executar nesse estado.

A integração e a publicação dependem da autorização das duas migrações e da
validação final da instalação. Não publicar a interface nova sobre o contrato
anterior da base de dados.

## Recuperação operacional

Não apagar pedidos, decisões ou vendas para reverter uma publicação. Suspender
novos acessos digitais mantém as comandas aceites tratáveis pelos operadores.
A migração é aditiva quanto às tabelas operacionais. O atendimento convencional
e as suas permissões continuam disponíveis; os testes não activam licenças nem
alteram a ementa de um restaurante real.
