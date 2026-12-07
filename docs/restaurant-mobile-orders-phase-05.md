# Fase 05 — menu móvel, identificação e pedido pendente

## Âmbito da entrega

Esta fase implementa a linha 05 do plano do PRD Pronto Restaurante Premium:
menu móvel, identificação, carrinho e submissão idempotente. Reutiliza a página
`/mesa/index.html?mesa=<uuid>`, a sessão autorizada da Fase 04, a publicação da
ementa e a comanda já associada à sessão.

O envio cria uma intenção de pedido **pendente de confirmação**. Não acrescenta
linhas à comanda, não reserva nem desconta stock, não cria tarefas de preparação,
vendas, pagamentos ou documentos fiscais. A decisão do balcão e o encaminhamento
para cozinha/bar pertencem à Fase 06. A previsão por fila e capacidade pertence
à Fase 07; acompanhamento completo, chamadas e conta à Fase 08.

A continuação implementada de confirmação, preparação e entrega está descrita
em `restaurant-counter-preparation-phase-06.md`.

## Utilização

1. O cliente lê o QR permanente e consulta/pesquisa a ementa. Antes da autorização,
   não existem controlos activos para enviar pedidos.
2. O balcão confirma a sessão individual, usando o fluxo da Fase 04. O carrinho
   fica disponível no mesmo telemóvel, sem novo scan.
3. O cliente escolhe quantidades, extras e observações. Pode editar/remover linhas
   e consultar os subtotais e o total em MT antes de enviar.
4. Antes do primeiro envio, indica nome e WhatsApp com indicativo internacional
   e aceita o aviso de utilização dos dados para aquele atendimento. Estes dados
   são declarados: não verificam identidade, não autorizam marketing e não dão
   acesso a pontos ou contas de outras pessoas.
5. **Enviar para confirmação do balcão** cria um pedido pendente. O resultado
   mostra os artigos e valores próprios, separados de qualquer conta confirmada.
6. O painel existente de Mesas/Pedidos do balcão recebe uma notificação e mostra
   o pedido, a mesa, a referência, o nome declarado, o contacto mascarado,
   quantidades, extras, observações e o total pendente.

Os botões e a apresentação são optimizados para toque. A pesquisa ignora
diferenças de maiúsculas e acentos. Fotografias e vídeos mantêm as protecções
da Fase 03, incluindo YouTube carregado apenas após toque, sem autoplay.

## Carrinho e valores

O cliente envia escolhas, versão da ementa, chave UUID e total esperado. Não
envia preços confiáveis. O servidor consulta a publicação, o catálogo oficial,
a disponibilidade e os lotes não expirados, recalculando cada linha e o total.
Quantidades do mesmo produto são somadas mesmo quando aparecem em linhas com
extras diferentes. Não há reserva de stock nesta fase; a confirmação futura
terá de voltar a validar a disponibilidade.

Extras são identificados pela posição na publicação e pela revisão imutável.
O seu preço é o definido pelo editor da ementa, por unidade do artigo principal.
Uma revisão diferente, um preço oficial alterado, um artigo indisponível ou
um total diferente bloqueiam o envio e exigem revisão do carrinho.

| Limite | Regra |
| --- | --- |
| Linhas | 20 por pedido |
| Quantidade por linha | Até 20; até 3 casas decimais quando o produto permite |
| Quantidade somada | Até 50 por pedido |
| Extras | Até 15 opções; quantidade inteira entre 1 e 5 por opção |
| Observações | Até 300 caracteres por linha |
| Valor total | Entre 1 e 999 999 999 centavos |
| Pedidos por sessão | Até 10; pelo menos 30 segundos entre novos pedidos |
| Pendentes por filial | Até 500 |

O modelo do carrinho calcula em inteiros com `BigInt`, arredondando cada linha
da mesma forma que o PostgreSQL. Mostra apenas o maior tempo base dos artigos,
com aviso de que a estimativa não inclui a fila de preparação. Não inventa
descontos, benefícios ou uma hora de entrega.

## Recuperação e idempotência

A chave UUID é guardada antes do envio e fica associada à mesa e à sessão.
Uma falha de rede não significa que o servidor rejeitou o pedido. A interface
assinala o estado incerto, consulta o resultado pela mesma chave e impede outro
envio enquanto esse estado não estiver resolvido.

Repetir chave e conteúdo devolve o pedido original. Reutilizar a chave com
conteúdo diferente gera conflito. O servidor normaliza quantidades, extras
e observações antes de calcular a identidade do conteúdo. O total esperado
e a revisão fazem parte dessa identidade.

Após recarregar a página, a aplicação conserva a chave, mas não conserva o
conteúdo pessoal do carrinho. Se a consulta ainda não encontrar o pedido,
o cliente pode recompô-lo explicitamente com a **mesma chave**. Mesmo que um
envio anterior ainda chegue ao servidor, só uma das versões pode criar o pedido.
Não existe envio automático quando a ligação regressa.

Se a sessão terminar durante um envio incerto, fica disponível somente
**Consultar resultado do último envio**, através da chave exacta. Esta vista
mostra uma confirmação genérica, sem artigos, notas ou dados pessoais, e é
limpa quando começa uma nova autorização.

Leituras antigas são descartadas depois de um envio, recuperação, mudança
de sessão ou mudança de filial. Uma falha ao remover a chave do armazenamento
mantém o estado de recuperação e bloqueia a criação de um novo pedido.

## Identidade, privacidade e autorização

- Nome entre 2 e 80 caracteres; WhatsApp internacional normalizado, começando
  por `+` (ou `00` na entrada), com 8 a 15 algarismos.
- Aviso operacional versionado: `restaurant-guest-v1`.
- Nome, contacto, observações e conteúdo do carrinho não são guardados em
  `localStorage` ou `sessionStorage`. O navegador conserva apenas a credencial
  da Fase 04 e a chave de recuperação. Os dados pessoais permanecem em memória
  durante a utilização e nas tabelas privadas do servidor.
- As notificações usam somente mesa e referência. A auditoria regista IDs,
  acção, hora e totais; não contém nomes, contactos, observações ou credenciais.
- A listagem interna exige utilizador autenticado, perfil proprietário/gerente/
  caixa e autorização para a empresa e filial. A cozinha não recebe contactos.
- A leitura do histórico exige prova da própria sessão. Após término, apenas
  a recuperação pela chave exacta pode confirmar um envio anterior, através de
  recibo reduzido sem notas, contacto ou configuração fiscal. Não permite listar
  pedidos nem criar outros.
- Preço e configuração fiscal são preservados no snapshot privado para validação
  futura. A configuração fiscal não é devolvida pelas RPCs desta fase.

Um pedido perde efeito quando a sessão termina ou a comanda fecha. Premium
suspenso, filial indisponível ou conta solicitada impedem novos envios e são
apresentados como bloqueios do atendimento. Reabrir o QR não recupera acesso
apenas pelo telefone declarado.

## Contratos e dados

Migração: `supabase/migrations/20261207112313_restaurant_guest_pending_orders.sql`.
Destino: projecto `prontopos` (`xgtpvszwzvkwysrswkek`).
Instalação definitiva confirmada em 7 de Dezembro de 2026; versão registada
no servidor: `20261207112313`.

Duas tabelas privadas são acrescentadas: `restaurant_guest_profiles` e
`restaurant_guest_orders`. Têm RLS e não concedem acesso directo a `anon` ou
`authenticated`. As relações compostas garantem que empresa, filial, mesa,
comanda e sessão pertencem ao mesmo âmbito.

| RPC | Finalidade |
| --- | --- |
| `pronto_restaurant_guest_catalog` | Catálogo de escolhas para sessão autorizada, com identidade própria quando já declarada |
| `pronto_restaurant_guest_identify` | Declaração de nome/contacto e aceitação do aviso |
| `pronto_restaurant_guest_submit` | Pedido pendente com chave, revisão, itens e total esperado |
| `pronto_restaurant_guest_orders` | Últimos 20 pedidos próprios ou consulta pela chave exacta |
| `pronto_restaurant_guest_order_queue` | Fila interna por empresa e filial, com contacto mascarado |

As RPCs de cliente recebem `p_slug` e `p_secret` no corpo HTTPS, nunca no URL.
Validam POST, prova da credencial trocada após aprovação, estado da sessão,
licença, filial e comanda. As funções privilegiadas têm `search_path=''` e
grants explícitos. Os índices cobrem escopo, chave de repetição e fila por data.
A fila tem prioridade para pendentes, conserva histórico recente e indica
quando o histórico apresentado foi limitado.

## Testes e publicação

```bash
npm run check
npm test
npm run build
npm run verify:build
```

Os testes de navegador requerem Chrome/Chromium funcional no `PATH`.

- `restaurant-cart.test.mjs`: limites, precisão monetária, versão e cotação,
  extras, unidades, identidade internacional e aviso obrigatório.
- `restaurant-order.test.mjs`: armazenamento mínimo, contrato de cliente,
  normalização de respostas e recuperação.
- `restaurant-order-browser.test.mjs`: autorização, pesquisa, toque em larguras
  móveis, identidade, edição, duplo clique, falha de resposta, recarregamento,
  consulta atrasada, falha do armazenamento, modo offline e revogação.
- `restaurant-order-admin.test.mjs`: contacto mascarado, eliminação de campos
  privados, permissões, notificações e RPC autenticada.
- `restaurant-order-admin-browser.test.mjs`: troca de filial com resposta antiga
  suspensa, bloqueio do operador, falha de leitura e apresentação móvel.
- `tests/sql/phase05-restaurant-pending-orders.sql`: papéis reais `anon` e
  `authenticated`, duas empresas, várias filiais e sessões, versão/preço/stock,
  idempotência, revogação, privacidade e ausência de efeitos financeiros.

A validação SQL usa fixtures sintéticas numa transacção com `ROLLBACK`. A suite
passou antes e depois da instalação definitiva, com papéis reais e zero dados
sintéticos persistentes. As duas tabelas têm RLS activa e não concedem acesso
directo a `anon` ou `authenticated`.

A validação local completa passou em 7 de Dezembro de 2026: **754 testes,
754 aprovados, zero falhas e zero ignorados**, incluindo Chromium. Sintaxe,
compilação e inventário de 191 ficheiros também aprovados. Inclui regressões
para texto Unicode e recuperação da fila depois de uma falha durante a
edição do formulário de acesso.

O relatório do PR conserva a revisão integrada, execução de CI e confirmação
do manifesto e dos ficheiros servidos pelo Lovable.

Os advisors foram comparados com o estado anterior. Os avisos de execução de
[`SECURITY DEFINER` por clientes anónimos](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
e [autenticados](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
correspondem às RPCs intencionais: credencial individual trocada após autorização
para o cliente e função/empresa/filial para o balcão. As tabelas privadas sem
políticas são deliberadamente inacessíveis directamente. O índice novo da fila
é conservado, embora ainda não tenha utilização real registada. Não surgiram
chaves estrangeiras sem índice ou índices duplicados nesta migração.

## Recuperação operacional

O atendimento convencional continua disponível. Suspender o Premium ou revogar
a sessão impede novos envios; os pedidos recebidos conservam o histórico e o
estado efectivo. Não apagar pedidos, perfis ou dados de vendas para recuar uma
publicação. Nenhuma licença comercial ou ementa real é activada pelos testes.
