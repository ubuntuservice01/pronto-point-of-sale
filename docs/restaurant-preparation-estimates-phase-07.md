# Fase 07 — previsão de preparação por fila e capacidade

## Resultado funcional

A previsão usa as comandas, os artigos e os estados de preparação existentes.
O cliente vê um intervalo de minutos no carrinho e nos seus pedidos aceites. O
balcão, a cozinha e o atendimento de mesas recebem a previsão nas fichas de
produção. O tempo é calculado no servidor e não marca artigos como prontos.

O responsável configura os postos simultâneos da cozinha e do bar em
**Restaurante → Sectores e tempos de preparação**, para a filial seleccionada.
Até guardar essa configuração, a capacidade efectiva é zero e a interface
informa que não existe previsão. Os valores de dois postos na cozinha e um no
bar são propostas visíveis no formulário, que exigem confirmação do responsável.

É possível definir dias e horas de funcionamento, incluindo turnos que acabam
no dia seguinte, suspender um sector e ajustar as regras de quantidade e
histórico. A hora de funcionamento e as datas apresentadas usam Africa/Maputo.
Cada alteração exige um motivo e a revisão actual da configuração.

## Cálculo

1. Separar a produção da filial por cozinha e bar, incluindo pedidos
   convencionais e digitais já confirmados. Pedidos digitais pendentes não
   ocupam postos.
2. Reservar os postos com o tempo restante dos artigos em preparação. Um artigo
   atrasado continua a ocupar um posto, com a margem de atraso configurada.
3. Ordenar os artigos em espera por prioridade descendente, confirmação e ID.
   Para cada artigo, escolher o posto que fica livre primeiro e acrescentar a
   duração calculada. Uma preparação iniciada conserva o seu lugar.
4. Simular as linhas de um novo carrinho com prioridade normal, sem inserir
   artigos na comanda nem alterar a fila. Artigos deliberadamente adiados com
   prioridade negativa ficam depois de uma nova linha de prioridade normal.
5. Para o pedido completo, usar o máximo das previsões das suas linhas. Cozinha
   e bar trabalham em paralelo.

O cenário T07 do PRD tem dois postos com 8 e 12 minutos restantes. A tarefa de
15 minutos ocupa o primeiro até ao minuto 23. A nova pizza de 20 minutos ocupa
o segundo a partir do minuto 12 e termina no minuto 32. Uma bebida de três
minutos no bar não aumenta esse máximo. A interface apresenta um intervalo,
**28–36 minutos** neste exemplo, e a hora da consulta, sem prometer uma hora
exacta de conclusão.

O intervalo acrescenta uma margem de 20% da duração do artigo, com um mínimo
de dois minutos. O arredondamento é feito para minutos inteiros. Os números
representam a previsão na última consulta; o navegador não transforma um
contador decrescente em confirmação de preparação.

Uma redução da capacidade abaixo do número de artigos já em preparação
conserva todo o trabalho numa previsão conservadora. Não apaga tarefas. Um
sector sem capacidade, suspenso, fora de horário ou cuja tarefa ultrapasse a
janela de funcionamento devolve ausência de previsão, com um motivo.

## Quantidades e histórico

O tempo base vem da publicação da ementa e é conservado no artigo digital
confirmado. Um artigo convencional sem tempo publicado usa o tempo de
referência configurado para o sector; o painel identifica essa origem.

O factor de lote é `1 + (ceil(quantidade / unidades_por_lote) - 1) × acréscimo`.
O acréscimo é uma percentagem configurável. Por exemplo, duas unidades, um
artigo por lote e acréscimo de 100% duplicam a duração. Esta regra trabalha com
a unidade real do artigo; o responsável deve escolher valores coerentes com a
operação. Não são inventadas receitas ou componentes de combos.

Quando há amostra suficiente, o cálculo usa a mediana dos tempos reais recentes
por produto, sector e filial. Os valores propostos são dez preparações nos
últimos trinta dias. Cada observação é normalizada pelo factor de lote gravado
naquela preparação. Cancelamentos, timestamps inválidos e valores fora dos
limites configurados são excluídos. Registos anteriores sem factor conhecido
não são reinterpretados como amostras fiáveis. A consulta considera as mil
conclusões válidas mais recentes do período.

O administrador pode consultar a origem — tempo base, histórico ou referência
do sector — e a dimensão da amostra. As durações dos artigos confirmados ficam
guardadas; alterações posteriores não reescrevem o histórico de preparação.

Limites de configuração: até 32 postos, lote entre 0,001 e 1.000 unidades,
acréscimo de 0–300%, amostra mínima de 3–100, janela de 1–90 dias, duração base
mínima de 1–360 minutos, máxima até 720 minutos e margem de atraso de 1–60
minutos. Valores impossíveis ou incoerentes são rejeitados pelo servidor.

## Prioridade e paginação

O proprietário ou gerente pode alterar a prioridade de um artigo ainda em
espera, entre -10 e 10, indicando o motivo. O servidor verifica empresa, filial,
perfil, estado da linha e revisão. A alteração é auditada.

A fila da cozinha tem paginação própria com estado, prioridade, hora e ID no
cursor. A ordenação acontece antes de limitar a página a cinquenta artigos.
Assim, antecipar um artigo que estava depois da primeira página torna-o
efectivamente visível na posição correcta. O histórico do dia conserva o fluxo
anterior. A cozinha continua a receber apenas os seus sectores e filiais.

## Actualização e concorrência

As consultas visíveis actualizam-se de cinco em cinco segundos. A página do
cliente interrompe as consultas quando fica oculta, perde a ligação ou termina
a sessão, aplica prazo de quinze segundos e espera progressiva após falhas.
Uma resposta antiga é descartada após mudança de sessão, carrinho, submissão,
filial ou bloqueio por PIN. O retorno da ligação nunca envia o carrinho.

As actualizações preservam texto, foco e cursor dos formulários em edição.
Uma falha de consulta remove ou identifica a previsão desactualizada. A
configuração e a prioridade usam revisões optimistas; depois de uma resposta
perdida, o painel consulta o servidor e não repete a alteração automaticamente.

O servidor recalcula a partir dos artigos persistidos. A projecção privada
guarda uma impressão da previsão e emite `restaurant.eta_updated` apenas para
alterações materiais, incluindo alterações do alvo de pelo menos um minuto.
A previsão inicial é guardada na confirmação; para pedidos com várias linhas,
a captura acontece depois de todas as linhas aceites terem sido inseridas.
Os timestamps reais de início e conclusão permitem medir posteriormente o erro.

A posse da projecção usa um bloqueio consultivo não bloqueante. Se houver
contenção ou manutenção exclusiva da filial, a consulta continua a calcular a
previsão a partir dos dados persistidos e adia apenas a actualização da
projecção/evento até à próxima consulta. Isso evita inverter os bloqueios de
auditoria já usados pelo atendimento. A projecção nunca determina o estado
de preparação, a cobrança ou o stock.

Cada sector admite até 1.000 tarefas activas no cálculo. A consulta lê no
máximo 1.001 tarefas para detectar excesso; nesse caso devolve `queue_limit`
para o sector e não calcula uma previsão com parte da fila. Uma linha fora
desse limite conserva a indicação explícita de ausência de previsão inicial.
Este limite não impede o balcão e a equipa de continuarem o atendimento.

## Contratos e segurança

| RPC | Acesso e resultado |
| --- | --- |
| `pronto_restaurant_eta` | Colaborador autorizado da filial; configurações e previsões operacionais; diagnóstico por produto apenas para proprietário/gerente |
| `pronto_restaurant_eta_configure` | Proprietário/gerente; revisão, configuração validada e motivo; devolve o estado confirmado |
| `pronto_restaurant_eta_priority` | Proprietário/gerente; linha em espera, revisão e motivo; devolve o estado confirmado |
| `pronto_restaurant_guest_eta` | Credencial rotacionada da sessão; versão da ementa e escolhas do carrinho; apenas previsões dos próprios pedidos |
| `pronto_kitchen_eta_queue` | Perfil de cozinha e filiais atribuídas; paginação por estado/prioridade; funcionamento convencional preservado |

Os contratos de previsão têm versão 1, `generated_at`, disponibilidade,
motivo, limites inferior e superior em minutos, alvo interno, data e origem.
O alvo interno não é apresentado ao cliente como promessa de hora exacta.
A simulação recebe apenas produto e quantidade, com até vinte linhas e
cinquenta unidades; não envia nomes, contactos ou observações para calcular
tempo. A publicação, produtos, unidades, disponibilidade e licença são
revalidados pelo servidor.

As duas tabelas novas, `restaurant_eta_sectors` e `restaurant_eta_state`, ficam
no schema privado, com RLS e sem acesso directo de `anon` ou `authenticated`.
As funções auxiliares não têm grants aos perfis da aplicação. As RPCs com
privilégios usam `search_path` vazio e validação explícita de autorização. A
consulta do cliente não devolve nomes, contactos, quantidades ou IDs internos
de tarefas de outros clientes. Uma licença expirada bloqueia novas simulações,
mantendo a consulta dos pedidos já aceites de uma sessão ainda válida.

Não há mudança do motor de pagamentos, das tabelas fiscais ou da baixa de stock.
A previsão utiliza o modelo existente de artigos e não cria outra fila de
produção nem outra aplicação administrativa.

## Migrações

1. `20261207140519_restaurant_preparation_eta.sql`: configuração, cálculo,
   histórico, projecção, captura inicial, prioridade e RPCs de previsão.
2. `20261207140534_restaurant_kitchen_eta_queue.sql`: paginação autorizada da
   cozinha por estado e prioridade, mantendo os endpoints anteriores.

São migrações aditivas. A interface anterior continua a funcionar com as novas
colunas e funções. Em recuperação, publicar a versão anterior da interface ou
suspender a previsão pela configuração, preservando os dados novos e a
operação convencional; não apagar previsões ou histórico de atendimento.

## Verificação

Os testes SQL usam identidades e dados sintéticos numa transacção com rollback.
Antes da instalação de produção, a migração foi executada numa instância local
isolada de PostgreSQL/PGlite com o esquema instalado: tabelas, funções, índices,
triggers, RLS e grants, sem copiar dados de clientes. O catálogo fiscal usado nas
regressões é uma referência sintética com os valores do catálogo instalado.

| Evidência | Cobertura |
| --- | --- |
| `tests/sql/phase07-restaurant-eta.sql` | T07, paralelismo, capacidade zero, horários/viragem de dia, atraso, quantidades, mediana, captura de várias linhas, configuração, prioridade, isolamento e sessão |
| `tests/sql/phase07-kitchen-eta-queue.sql` | 61 artigos, prioridade além da primeira página, cursores, continuidade, estados e permissões |
| `tests/restaurant-guest-eta*.test.mjs` | Respostas permitidas, simulação, actualização real do DOM, sessão, falha, reconexão e larguras de 320/390/768 px |
| `tests/restaurant-eta-admin.test.mjs` e `restaurant-eta-staff-browser.test.mjs` | Configuração, inputs reais, horário, prioridade, preservação dos formulários e cozinha |
| `tests/restaurant-eta-integration-browser.test.mjs` | Painel real do balcão: guardar, consulta após resposta perdida, PIN, filial, revisões e prioridades |
| `tests/restaurant-eta-rpc.test.mjs` e `restaurant-kitchen-eta-rpc.test.mjs` | Transporte autenticado, argumentos, limites, respostas e bloqueio por PIN |
| Suites SQL das fases anteriores e suite geral Node/Chromium | Regressão da confirmação, cobrança, comandas, cozinha e restantes módulos |

Os resultados finais de CI, instalação e publicação são registados no Pull
Request desta fase. Uma compilação local ou um push não constitui confirmação
de publicação: a entrega exige conferir o commit sincronizado e os ficheiros
efectivamente servidos pelo endereço publicado.

## Instalação definitiva

As duas migrações foram instaladas no projecto `prontopos` em 7 de Dezembro de
2026, após autorização específica para a instalação de produção, integração do
PR #138 e publicação da Fase 07. Os nomes acima correspondem às versões
registadas pelo servidor; o conteúdo SQL é exactamente o aprovado.

- Motor ETA: SHA-256 `b6e0b98613baa053f888e502655b4121336d7a56b759d57109f572bef08aa950`.
- Fila da cozinha: SHA-256 `5a14c21b9a5786029385fc92aa356e384d96e4b5557f9bf79bff239d18b8dd7a`.

As duas suites SQL da Fase 07 e cinco suites de regressão passaram também no
esquema instalado, com dados sintéticos e rollback. A revisão independente
confirmou as duas tabelas privadas com RLS, os treze auxiliares sem acesso dos
perfis da aplicação, as cinco RPCs com grants explícitos, os três triggers
activos e os índices/constraints válidos. As chamadas HTTP sem autorização
foram rejeitadas nas cinco RPCs. Não ficaram empresas ou planos sintéticos.

Os novos avisos do advisor correspondem às RPCs privilegiadas deliberadas,
às duas tabelas privadas fechadas por RLS sem políticas públicas e aos índices
novos ainda sem utilização normal. Não foram introduzidas chaves estrangeiras
sem índice nem índices duplicados; o advisor de saúde não reportou problemas.
Os avisos preexistentes do projecto permanecem fora desta alteração.

O estado de integração e a verificação do endereço publicado são registados
no PR #138.
