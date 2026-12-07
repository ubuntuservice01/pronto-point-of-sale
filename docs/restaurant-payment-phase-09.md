# Fase 09 — pagamento e encerramento

## Resultado e âmbito

Esta fase consolida a cobrança da comanda no balcão e o encerramento da visita
iniciada pelo QR. Reutiliza as vendas, pagamentos, caixa, turnos, stock, recibos
e permissões existentes. Não acrescenta tabelas financeiras nem outro motor
de cobrança.

Referência: PRD Pronto Restaurante Premium, versão 1.0 de 7 de Dezembro de 2026,
PAY-01 a PAY-04, SUB-02, VIS-03 e Fase 09 do plano de execução.

O percurso novo aplica-se ao tipo de negócio `restaurant`. Os restantes negócios
que já utilizam Mesas e pedidos conservam o seu percurso convencional. As
funções do POS, farmácia e demais sectores mantêm os seus contratos existentes.

## Operação do balcão

1. Abrir **Mesas e pedidos**, seleccionar a comanda e resolver pedidos digitais
   ainda pendentes de confirmação ou rejeição, entregas e cancelamentos.
2. Abrir a cobrança, escolher o meio existente e indicar o dinheiro recebido
   ou confirmar que o recebimento digital foi efectivamente verificado.
3. O servidor devolve a conta actual: artigos, quantidades, valores e total.
   A janela **Conferir conta e recebimento** mostra essa composição e pede a
   confirmação final do operador.
4. **Confirmar pagamento e fechar** exige que a composição ainda corresponda
   à conferência. Uma alteração dos artigos, mesmo mantendo o mesmo total,
   exige nova conferência.
5. Após confirmação do servidor, a interface mostra o pagamento, o troco
   aplicável e o acesso ao recibo guardado. As sessões da ocupação e as chamadas
   activas são encerradas. O mapa de mesas volta a reflectir a disponibilidade.

Conservam-se Dinheiro, M-Pesa, e-Mola e Transferência no fluxo de comanda.
A confirmação digital é feita pelo operador: não há integração de cobrança
autónoma com um prestador externo. A granularidade deste fluxo continua a ser
a liquidação integral de uma comanda; não se acrescentam fraccionamento por
participante nem pagamentos mistos à comanda.

O acesso digital de uma mesa é partilhado por uma comanda, com sessões de
cliente individuais. Os montantes e artigos mostrados ao cliente mantêm o
isolamento por sessão da Fase 08. A conferência integral pertence ao balcão.

## Conferência e bloqueios

O servidor calcula uma impressão SHA-256 da conta, contendo a identidade da
comanda, os artigos reais, estados de entrega e cancelamento, quantidades,
preços confirmados, configuração fiscal relevante e pedido de conta.
`quoted_at` não integra essa impressão. Alterações de stock por outra venda
também não a alteram: o stock é validado novamente pelo motor de cobrança.

O pagamento pela nova RPC exige a impressão recebida na conferência. A
comparação ocorre dentro dos bloqueios da cobrança, antes de criar a venda.
Não basta reenviar o total mostrado pelo navegador.

| Bloqueio | Resolução |
| --- | --- |
| Comanda sem valor ou artigos cobráveis | Conferir o atendimento; cancelar apenas quando permitido pelo fluxo existente |
| Artigos em preparação | Concluir o percurso de preparação |
| Entregas ou revisões de cancelamento pendentes | Concluir a entrega ou decisão autorizada |
| Pedidos QR válidos ainda pendentes | Confirmar ou rejeitar explicitamente no balcão |
| Composição, preço ou fiscalidade alterados | Conferir novamente ou resolver a configuração indicada |
| Stock insuficiente | Resolver o stock; a tentativa não deixa venda ou baixa parcial |

Pedidos de sessões terminadas ou expiradas são avaliados pelo estado canónico
existente e não mantêm um bloqueio artificial. A expiração do Premium continua
a permitir a conclusão convencional dos atendimentos já aceites.

## Resposta perdida e recuperação

Antes do envio, o navegador guarda uma referência composta apenas por
`tabId`, `key` e `createdAt`, numa chave separada por utilizador, empresa e
filial. Usa `sessionStorage` e verifica se a gravação foi bem-sucedida. Sem
essa gravação, não inicia a cobrança. Montantes, contactos, meio, referência
digital, credenciais e recibos não são guardados nessa estrutura.

O painel **Pagamentos e recibos por verificar** permanece disponível mesmo
depois de a comanda sair da lista de abertas. Conserva até vinte referências;
ao atingir o limite, pede ao operador para concluir verificações existentes,
sem eliminar silenciosamente uma tentativa incerta.

**Consultar resultado** é uma leitura. A resposta distingue:

| Estado | Comportamento |
| --- | --- |
| `not_found` | Ainda não há confirmação. Pode repetir os mesmos dados mantidos em memória; após recarregar, confere novamente usando a mesma chave |
| `paid` | A mesma chave e o mesmo operador já produziram uma venda; permite abrir o recibo |
| `paid_elsewhere` | A comanda foi paga por outra operação ou operador; não devolve o recibo dessa tentativa nem oferece nova cobrança |
| `closed` | A comanda foi cancelada; não apresenta confirmação de pagamento |

O reenvio dos mesmos dados recupera a venda original. Alterar os dados de uma
chave já confirmada causa conflito. Uma chave de outra venda não pode fechar
uma segunda comanda. A consulta não depende de a comanda estar entre as vinte
mais recentes nem de o turno que recebeu o pagamento continuar aberto.

O carregamento da página e a recuperação de internet não repetem pagamentos.
Um novo envio ou uma repetição exige acção explícita do operador. As referências
confirmadas ficam disponíveis até **Concluir verificação**.

## Contexto, PIN e leituras lentas

O controlador bloqueia submits concorrentes antes da janela de confirmação.
Empresa, filial, utilizador, perfil, PIN, sessão de caixa e presença do
formulário são novamente verificados antes de enviar. Alterações de contexto
invalidam as respostas em curso e limpam os dados privados em memória.

O bloqueio por PIN emite um evento imediato. A camada de transporte mantém
também uma geração de contexto: bloquear e desbloquear rapidamente não torna
válida uma resposta iniciada antes do bloqueio.

Os formulários conservam valores, expansão e posição do cursor durante as
actualizações. As confirmações digitais são retiradas quando o total muda.

As consultas de pagamento e as leituras posteriores têm prazos. O pagamento
confirmado não volta a ser incerto por uma falha de actualização ou do recibo.
As leituras posteriores aplicam dados apenas enquanto o contexto e o prazo
continuarem válidos; resultados atrasados são descartados. A recuperação do
recibo é independente das outras leituras.

## Recibo e encerramento do cliente

O recibo é reconstruído da venda, linhas e pagamentos efectivamente guardados.
Uma falha de impressão permite imprimir o mesmo recibo, sem reenviar cobrança
ou criar outro documento. A janela de recibo fecha quando o contexto muda ou
o ecrã é bloqueado, mesmo durante uma impressão no computador. Uma falha tardia
da impressão não volta a abrir os dados antigos.

Esta fase conserva a distinção existente entre comprovativo operacional e
documento fiscal. A emissão fiscal continua sujeita às regras, permissões e
estado real de autorização do motor fiscal existente.

O estado do cliente pode incluir exclusivamente:

```json
{"closure":{"kind":"paid","closed_at":"2026-12-07T16:00:00Z"}}
```

Também existe `kind: "cancelled"`. O servidor só devolve esse resumo para a
credencial rotacionada da própria sessão, encerrada pelo ciclo da sua comanda
e ainda válida no momento do fecho. O pagamento exige ligação a uma venda
real da mesma empresa e filial.

O telemóvel mostra **Pagamento confirmado** ou **Atendimento cancelado**, com
a hora de Maputo. Não recebe montantes da mesa, venda, recibo ou dados de outros
participantes. Expiração, revogação, bloqueio e um simples `closed` não são
interpretados como pagamento. Servidores antigos sem `closure` continuam
compatíveis. O QR permanece igual; outra visita exige nova autorização.

## API, base de dados e concorrência

Migração: `20261207154857_restaurant_payment_closure.sql`. Criada pela CLI,
com o nome reconciliado com a versão efectivamente instalada em produção.

`pronto_restaurant_checkout(p_business, p_branch, p_tab, p_action, p_data)` é
uma RPC POST para proprietário, gerente e caixa de restaurante autorizados
na empresa e filial. `quote` e `lookup` consultam; `pay` exige a conferência
e delega a cobrança à acção canónica `tab_pay`.

As funções auxiliares `restaurant_checkout_quote` e `restaurant_payment_result`
são privadas, `SECURITY INVOKER`, com `search_path` vazio e sem execução directa
para `anon` ou `authenticated`. A RPC pública é `SECURITY DEFINER`, tem o mesmo
`search_path` restrito e execução concedida apenas a `authenticated`; a função
verifica o perfil e a filial antes de consultar ou alterar dados.

O `tab_pay` convencional conserva o contrato anterior. A prova de conferência
é obrigatória na nova RPC. As protecções contra chaves reutilizadas e pedidos
QR pendentes aplicam-se também à acção canónica. A ACL existente é preservada.

A ordem da cobrança é comanda, bloqueio da operação, caixa, produtos ordenados
e configuração fiscal. A consulta de resultado espera pelo bloqueio de uma
cobrança em curso na mesma comanda. Venda, pagamento, stock, ligação à comanda,
fecho das sessões e auditoria pertencem à mesma transacção. O evento
`restaurant.payment_closed` é gravado uma única vez.

## Verificação e publicação

As onze suites SQL passaram num PostgreSQL PGlite isolado, com dados sintéticos
e rollback: Fase 09, Fase 08, duas da Fase 07, duas da Fase 06, Fase 05, Fase 04,
mesas/cozinha, atendimento convencional e fila da cozinha. A verificação de
catálogo confirmou as permissões e nenhum dado sintético remanescente.
Também passaram pelos normalizadores do cliente dezanove respostas reais
da RPC no ambiente isolado: dez conferências, três pagamentos e seis
consultas de resultado, incluindo os estados finais e outra operação.

A revisão da ordem dos bloqueios foi estática. Os testes de repetição não
equivalem a ensaios com várias ligações PostgreSQL simultâneas.

Os testes de interface e transporte cobrem resposta perdida, recarregamento,
mesma referência, duplo clique, confirmação digital, formas de pagamento
existentes, PIN, mudança de filial, offline, recibo e respostas tardias. Os
ensaios de navegador usam Chromium real e serviços simulados. O cliente QR é
verificado a 320, 390 e 768 px.

A suite completa passou com **831 testes aprovados**, zero falhas, omissões
ou cancelamentos, incluindo Chromium real. Sintaxe/imports e integridade
do build também passaram: `0.13.0-4f865582627b1a24`, **200 ficheiros**.
A revisão independente aprovou os contratos SQL, o isolamento e as correcções
de compatibilidade e recuperação.

Os resultados de CI e o estado de produção são registados no
Pull Request desta fase. A instalação deve manter o fluxo aprovado no PRD:
validar o esquema isolado e o PR; obter autorização de produção; instalar a
migração compatível; verificar o esquema instalado; integrar com merge commit;
sincronizar e publicar; conferir os ficheiros servidos pelo endereço público.

### Instalação autorizada em produção

Em 7 de Dezembro de 2026, após autorização expressa, foi instalada a versão
`20261207154857`, `restaurant_payment_closure`. O SQL registado no servidor
coincide integralmente com o aprovado: SHA-256
`96f37b74ff78cd23d336face8da143c0a402b894a586179c0ac726008e6bfba5`.
A reconciliação do nome do ficheiro não altera o seu conteúdo.

As **onze suites SQL também passaram no esquema de produção**, todas com dados
sintéticos e rollback. A revisão independente confirmou o corpo das cinco
funções, permissões, `search_path` e triggers de encerramento. Mantêm-se as
111 tabelas da aplicação e as 14 colunas existentes de `restaurant_tabs`.

O ensaio HTTP anónimo recusou os seis pedidos à nova RPC com HTTP 401 / 42501:
conferência, consulta de resultado, pagamento, dois conteúdos inválidos e
pagamento por GET. Os casos inválidos foram recusados na autorização; as
validações autenticadas são exercitadas pelas suites SQL.

As verificações de segurança, desempenho e saúde ficaram completas, sem
incidentes de saúde. A nova função autenticada surge no aviso de inventário
de funções definer; as suas permissões e autorização foram verificadas.
Os avisos anteriores do projecto não são considerados resolvidos por esta fase.

O resultado da integração, CI final e conferência dos 200 ficheiros publicados
fica registado no [Pull Request #140](https://github.com/ubuntuservice01/pronto-point-of-sale/pull/140).
