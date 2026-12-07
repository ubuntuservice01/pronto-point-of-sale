# Fase 08 — acompanhamento, chamadas e pedido de conta

## Resultado e integração

Esta fase implementa o acompanhamento dos pedidos no telemóvel, chamadas à
equipa e solicitação da conta. A página continua a ser a ligação permanente
`/mesa/index.html?mesa=<uuid>`, com a credencial individual aprovada pelo balcão.
As solicitações usam a mesa, a filial, a sessão e a comanda já existentes.

O cliente vê os seus próprios artigos e as suas chamadas. O balcão, o dono,
o gerente e o perfil de atendimento `comanda` recebem a fila da filial nos
painéis existentes. O sino agrega solicitações activas e abre o painel de
atendimento. O som é activado por um gesto do colaborador.

Referência de requisitos: PRD Pronto Restaurante Premium, versão 1.0 de
7 de Dezembro de 2026, CLI-04/05/06, BAL-05, SUB-02, API-02 e Fase 08.

## Acompanhamento e valores do cliente

Cada artigo apresenta os estados confirmados pelo servidor: em espera,
em preparação, pronto, entregue ou cancelado. A previsão da Fase 07 conserva
a sua função de estimativa. O estado de entrega depende da acção da equipa.

O acompanhamento consulta os pedidos a cada três segundos em primeiro plano,
independentemente da existência de uma previsão. Um pedido pronto continua a
actualizar até à entrega. A consulta de previsão tem o seu próprio ciclo;
uma previsão lenta não impede a actualização dos estados.

O resumo separa o consumo confirmado desta sessão dos pedidos ainda pendentes
de confirmação. Artigos cancelados depois da aceitação deixam de integrar o
consumo confirmado actual; o detalhe conserva o valor inicialmente aprovado.
O motivo e a hora do cancelamento vêm do registo existente da linha.

Os valores apresentados referem-se aos pedidos desta sessão. A cobrança e o
encerramento usam o fluxo existente do balcão. A Fase 09 trata especificamente
da validação do pagamento e encerramento; este acompanhamento não constitui
um comprovativo de pagamento ou documento fiscal.

## Chamadas e conta da mesa

O cliente autorizado pode chamar o empregado, pedir talheres, guardanapos ou
assistência. Cada solicitação tem referência persistente e os estados
`pending`, `acknowledged`, `resolved` ou `cancelled`. A equipa pode assumir
o atendimento, concluir a solicitação ou cancelá-la com motivo.

A conta corresponde à comanda partilhada actualmente usada pela mesa. O botão
**Solicitar conta da mesa** abre uma confirmação que explica o efeito:
novos pedidos digitais da mesa ficam suspensos enquanto o balcão prepara a
conta. Depois da confirmação, o servidor actualiza o campo canónico
`restaurant_tabs.bill_requested_at`; os pedidos já aceites continuam o seu
fluxo de preparação e entrega.

**Conta apresentada**, no painel da equipa, regista que a solicitação foi
atendida. O pagamento continua a ser processado pelo balcão. A retoma do
atendimento usa a acção existente `bill_resume`; ela remove o bloqueio e
cancela solicitações de conta ainda activas. O encerramento da comanda termina
as solicitações activas da mesma ocupação.

Uma chamada activa do mesmo tipo e sessão é reutilizada. A conta tem uma
solicitação canónica por ciclo de fecho da comanda. Outro dispositivo autorizado
que peça a mesma conta recebe o seu próprio recibo, sem identidade ou contacto
do primeiro solicitante. O histórico do cliente contém apenas solicitações
em que participou.

## Ligações instáveis e repetição segura

As consultas param quando a página fica oculta ou sem ligação. Em falha,
o cliente mantém os últimos estados recebidos e informa que precisam de
actualização. A recuperação usa consultas com espera progressiva e limite de
tempo, conservando os campos em edição e a posição do cursor.

Cada envio recebe uma chave UUID antes do pedido HTTP. A mesma chave com o
mesmo conteúdo recupera o resultado original; outro conteúdo causa conflito.
Depois de uma resposta perdida, o navegador consulta o recibo antes de
oferecer a repetição com a mesma chave. Voltar a ter internet desencadeia
consultas; o envio de uma nova operação exige uma acção explícita.

O navegador guarda referências de operações pendentes por mesa, sessão e
tipo, separadas da credencial. Os dados da conta e os contactos ficam em
memória. Após a sessão terminar, uma chave já conhecida permite consultar
somente o recibo original da tentativa; o contexto actual da mesa fica fechado.

Mudanças de empresa, filial, perfil ou sessão, bloqueio por PIN e respostas
atrasadas invalidam o contexto anterior da interface. A equipa consulta a fila
actual após recuperar um recibo, porque esse recibo conserva o resultado da
operação original.

## Dados, API e autorização

Migração: `20261207144522_restaurant_guest_followup_service.sql`.

| Elemento | Responsabilidade |
| --- | --- |
| `pronto_private.restaurant_service_requests` | Solicitações e evolução do atendimento |
| `pronto_private.restaurant_service_receipts` | Chaves e resultados originais do cliente |
| `pronto_private.restaurant_service_decisions` | Chaves e resultados originais da equipa |
| `pronto_restaurant_guest_service` | Consulta, solicitação e recuperação com credencial do cliente |
| `pronto_restaurant_service_queue` | Fila e contagens da filial, com páginas de 50 solicitações |
| `pronto_restaurant_service_decide` | Transição validada com revisão, chave e motivo |
| `pronto_restaurant_service_lookup` | Recuperação da decisão do colaborador autenticado |

As três tabelas são privadas, têm RLS e não têm permissões directas para
`anon` ou `authenticated`. As relações compostas impedem referências a outra
empresa, filial, mesa, comanda ou sessão. As funções auxiliares têm acesso
restrito e `search_path` vazio. As quatro RPCs validam a autorização no
servidor; só a RPC do cliente aceita `anon`, mediante prova da credencial
rotacionada da sessão.

Os perfis `owner`, `manager`, `cashier` e `comanda` usam as permissões e filiais
já atribuídas. A fila da cozinha continua dedicada à preparação. Os dados da
fila de atendimento limitam-se à mesa, referência, tipo, estado e horários,
sem contacto do cliente, credencial ou valores financeiros.

Com Premium expirado, a sessão válida continua a consultar o acompanhamento
e a pedir conta. As chamadas de apoio continuam disponíveis para uma sessão
com pedidos aceites ainda relevantes. Novas operações respeitam o estado
actual da ocupação, QR, sessão e empresa.

Limites iniciais: uma solicitação activa por sessão e tipo, trinta segundos
entre novas solicitações, vinte solicitações distintas por sessão e cem chaves
de recibo por sessão. Repetições de chaves já registadas são verificadas antes
dos limites. As contagens e a paginação da equipa usam o estado persistido.

As escritas seguem a ordem de bloqueio das operações existentes. A decisão da
equipa exige a revisão observada. Os eventos de solicitação, decisão e
encerramento ficam no registo de auditoria existente.

## Validação e publicação

Em PostgreSQL isolado (PGlite), passaram a migração e oito suites SQL: a nova
suite `phase08-restaurant-followup.sql`, as duas suites ETA da Fase 07, as duas
de decisões/cobrança da Fase 06 e as suites de comandas, atendimento e fila da
cozinha. O inventário confirmou três tabelas com RLS e sem grants directos,
dezassete índices válidos, vinte e duas constraints validadas, nenhuma chave
estrangeira sem índice e nenhum dado sintético remanescente.

| Evidência | Cobertura |
| --- | --- |
| `tests/sql/phase08-restaurant-followup.sql` | Licença, sessões, empresa/filial/perfil, conta partilhada, recibos originais, retoma, limites, paginação e encerramento |
| `tests/restaurant-service-rpc.test.mjs` | Autenticação, PIN, escopos, confirmação explícita, DTOs mínimos e recuperação |
| `tests/restaurant-guest-service-browser.test.mjs` | Respostas perdidas, reconexão, sessão terminal, estados independentes do ETA, conta e página pública real |
| `tests/restaurant-service-staff-browser.test.mjs` | Sino, balcão/comanda, paginação, decisão concorrente, mudança de filial e campos em edição |
| `tests/restaurant-order.test.mjs` | Normalização do histórico próprio e cancelamento com motivo |

Os testes de navegador usam Chromium real, incluindo larguras de 320, 390 e
768 píxeis. A página `/mesa/index.html` foi testada com o compositor e o
transporte reais, usando respostas de teste: abrir a página não escreve
solicitações; confirmar a conta faz uma única operação e a consulta seguinte
da sessão bloqueia a adição e o envio de novos artigos.

As evidências finais de execução, revisão, integração e publicação ficam no
Pull Request desta fase. O estado de produção só pode ser declarado depois
da instalação validada da migração, CI do commit final, integração e verificação
dos ficheiros efectivamente servidos pelo endereço publicado.

## Instalação definitiva

A migração foi instalada no projecto `prontopos` em 7 de Dezembro de 2026,
após autorização para instalar, integrar o PR #139 e publicar a Fase 08.
A versão `20261207144522` corresponde ao registo efectivo do servidor.
O SQL conserva exactamente o conteúdo revisto e testado, com SHA-256
`f88bbd66e041fa085570806e42b9c36ed95861ca459f4da50cc34aeb51d537a1`.

As oito suites SQL passaram novamente no esquema de produção, com dados
sintéticos e rollback. As quatro RPCs rejeitaram chamadas HTTP sem autorização
com `401 / SQLSTATE 42501`. A revisão independente confirmou no servidor as
três tabelas com RLS e sem grants directos, as funções e permissões previstas,
os dezassete índices válidos, as vinte e duas constraints validadas e o trigger
activo. Nenhuma empresa ou plano sintético da Fase 08 permaneceu na base.

O CI do commit final e a prova de publicação são registados no PR #139.

## Recuperação operacional

Em indisponibilidade, o balcão e o empregado continuam o atendimento
convencional. Uma operação sem resposta deve ser consultada pela referência
antes de ser repetida. Uma conta já paga segue os procedimentos existentes de
consulta e reimpressão do documento.

Uma recuperação técnica preserva os registos das solicitações e os recibos
de idempotência. A reversão da interface deve manter o esquema aditivo para
conservar a auditoria. O campo de conta e os fluxos de cobrança existentes
permanecem a fonte de estado operacional.
