# Fase 04 — QR permanentes, sessões e autorização presencial

## Entrega

Esta fase acrescenta o acesso digital às mesas e comandas existentes. A leitura
do QR abre a ementa publicada. O cliente toca em **Pedir acesso** para criar uma
solicitação; a página e as pré-visualizações de ligações não criam notificações
através de GET. O balcão confirma presencialmente cada navegador antes de o
associar a uma comanda.

O carrinho, a identificação por nome/contacto e a submissão de pedidos digitais
pertencem à Fase 05. A interface desta fase informa que os pedidos continuam a
ser feitos junto do empregado. Nenhuma RPC pública de cliente cria artigos,
vendas, pagamentos ou movimentos de stock. A implementação posterior do carrinho
e do envio pendente está descrita em `restaurant-mobile-orders-phase-05.md`.

## Operação

1. Com Restaurante Premium activo, abrir **Mesas** ou **Pedidos do balcão**.
2. O proprietário/gerente escolhe **Gerar QR das mesas** ou gera uma mesa.
   Repetir esta operação conserva o endereço e não reactiva QR desactivados.
3. Descarregar o PNG de uma mesa, imprimir individualmente, seleccionar várias
   ou imprimir todos os QR activos. No diálogo de impressão, escolher A4 e
   **Guardar como PDF** para descarregar o PDF.
4. O cliente lê o QR, consulta a ementa e toca em **Pedir acesso**. A referência
   curta apresentada identifica visualmente aquela solicitação; não é um PIN.
5. No painel, comparar a referência no telemóvel com a solicitação, verificar
   fisicamente a mesa e marcar a confirmação presencial. **Autorizar** cria ou
   reutiliza, atomicamente, a comanda convencional daquela mesa.
6. Cada novo telemóvel exige uma aprovação própria. O balcão pode rejeitar,
   bloquear ou revogar uma sessão, registando o motivo. O cliente também pode
   cancelar a solicitação ou terminar o próprio acesso.
7. O pagamento ou cancelamento convencional da comanda invalida as sessões
   autorizadas e as solicitações pendentes associadas à ocupação. O QR permanece
   utilizável para consulta e uma nova visita exige nova aprovação.

Os pedidos pendentes aparecem na campainha existente e nas mesas, sem alterar
o estado livre/ocupada. A fila mostra mesa, estado real da ocupação, hora, espera,
referência e uma indicação genérica do navegador. O operador activa o som por
um gesto; pedidos já observados não repetem o alerta. O polling ocorre a cada
três segundos em condições normais, com pausa em segundo plano e espera crescente
quando há falhas. As decisões ficam bloqueadas sem confirmação actual do servidor.

## QR e apresentação pública

- Endereço público fixo: `https://pronto-pos-ubuntu.lovable.app/mesa/index.html?mesa=<uuid>`.
- O caminho inclui `index.html`: o alojamento publicado serve esse ficheiro,
  mas não resolve automaticamente `/mesa/` para o índice da pasta. A geração
  e a descodificação dos QR são verificadas com o endereço publicado completo.
- O UUID opaco identifica a mesa; não contém conta, contacto ou credenciais.
- O nome, preço, fotografia e vídeos vêm da publicação da ementa da mesma filial.
- A página usa CSP, `no-referrer`, conteúdo textual escapado e fotografias
  obtidas segundo o controlo da Fase 03. O YouTube é criado após toque do cliente,
  com `autoplay=0`, no domínio `youtube-nocookie.com`.
- O encoder ZXing já existente no repositório gera os QR localmente, com correcção
  média e margem branca de quatro módulos. Nenhum serviço de QR externo é usado.
- PNG: 1400 × 1800 píxeis, com restaurante, filial e mesa. PDF/impressão: etiquetas
  A4; cinco etiquetas foram verificadas em duas páginas.
- **Substituir QR** é uma acção explícita e confirma a invalidação do endereço
  antigo e das sessões. Exige reimpressão e uma revisão actual para evitar que
  a repetição de uma resposta incerta rode o endereço novamente.

## Sessões e permissões

O navegador gera 32 bytes aleatórios através de Web Crypto. A credencial fica
em `sessionStorage`, por mesa, e é enviada apenas no corpo HTTPS. A base guarda
o SHA-256. O servidor devolve somente o estado da sessão cuja credencial foi
comprovada. QR, URLs, impressão e auditoria não contêm a credencial.

Depois da aprovação, o cliente troca a credencial inicial por outra. A proposta
de substituição é guardada antes da chamada e a recuperação testa o resultado
antes de repetir, incluindo respostas perdidas. A credencial antiga deixa de
funcionar. `can_claim` indica a possibilidade desta troca; `digital_enabled`
depende também da rotação concluída, validade, Premium, QR e comanda sem fecho.

O alojamento estático utiliza `sessionStorage`; não emite cookie HttpOnly. Fechar
a sessão do navegador ou perder a credencial exige nova aprovação presencial.
Não se recupera acesso pelo QR, por um telefone declarado ou pelo nome. Não há
fingerprint invasivo nem tentativa de identificar o número do telemóvel.

| Controlo | Regra implementada |
| --- | --- |
| Solicitação pendente | Validade de 5 minutos; mesma credencial devolve a mesma solicitação |
| Acesso aprovado | Validade máxima de 4 horas; fecho/revogação pode terminar antes |
| Fila da mesa | Até 12 solicitações pendentes simultâneas |
| Frequência por mesa | Até 60 novas solicitações numa hora |
| Frequência por filial | Até 300 novas solicitações numa hora |
| Sessões por filial | Até 500 pendentes/autorizadas simultâneas |
| Geração/activação/rotação de QR | Proprietário ou gerente, Premium activo |
| Consulta/impressão | Proprietário, gerente ou caixa autorizado à filial |
| Aprovação | Proprietário, gerente ou caixa; Premium activo e confirmação presencial |
| Revogação/desactivação | Continua disponível quando o Premium fica inactivo |
| Sessões anteriores à expiração Premium | Estado consultável; novas operações digitais bloqueadas |

Os limites são impostos no servidor, com locks por filial e por QR. Repetir uma
credencial nunca cria outra solicitação. Trocar de credencial representa uma
nova sessão e continua sujeito aos limites da mesa/filial. Não se aceita um IP
fornecido pelo cliente como identidade fiável; um limite adicional por IP na
infraestrutura de entrada pode ser acrescentado na fase de protecção contra
abuso. Os limites operacionais acima ficam versionados nesta migração.

## Base de dados

Migração: `supabase/migrations/20261207104521_restaurant_table_qr_guest_sessions.sql`.
Projecto de destino: `prontopos` (`xgtpvszwzvkwysrswkek`).
Aplicada definitivamente em 7 de Dezembro de 2026; versão registada
`20261207104521`. O nome do ficheiro corresponde à versão confirmada no servidor.
O índice complementar `20261207104933_restaurant_guest_scope_index.sql`
também está instalado e cobre as duas chaves estrangeiras compostas das sessões.
A validação SQL voltou a passar depois da instalação, com zero fixtures
residuais e acesso directo às duas tabelas negado a `anon` e `authenticated`.

São acrescentadas duas tabelas privadas: `restaurant_table_qr` e
`restaurant_guest_sessions`. Ambas têm RLS e não concedem acesso directo aos
papéis `anon`/`authenticated`. As chaves estrangeiras compostas garantem que
empresa, filial, mesa e comanda pertencem ao mesmo âmbito. Reutiliza-se
`pronto_audit_events`, sem duplicar tabelas, comandas, vendas ou stock existentes.

| RPC | Utilização e autorização |
| --- | --- |
| `pronto_restaurant_table_qr` | Lista ou gere QR; papel e filial validados no servidor |
| `pronto_public_restaurant_table` | Consulta pública mínima pelo UUID; não revela ocupação, conta ou sessões |
| `pronto_restaurant_guest` | POST de request/status/claim/leave; prova da credencial e limites |
| `pronto_restaurant_guest_queue` | Fila privada do balcão, autorizada por papel e filial |
| `pronto_restaurant_guest_decide` | Decisão com revisão esperada, presença e motivo quando aplicável |

As funções privilegiadas usam `search_path=''`, relações qualificadas e grants
explícitos. Os avisos do advisor sobre RPCs `SECURITY DEFINER` são intencionais
nestas fronteiras: há duas entradas públicas por capacidade e três entradas
de balcão com validação de identidade/papel/filial. Nenhum aviso é resolvido
abrindo acesso directo às tabelas. Os avisos preexistentes do projecto ficam
separados desta alteração.

## Testes reproduzíveis

```bash
npm run check
npm test
npm run build
npm run verify:build
```

Validação em 7 de Dezembro de 2026: **727 testes aprovados, 0 falhas,
0 ignorados**. `npm run check`, build e verificação dos 187 ficheiros
do build também passaram.

Os testes de navegador utilizam um Chrome/Chromium funcional no `PATH`.

- `tests/restaurant-guest.test.mjs`: geração/validação de credenciais, isolamento,
  persistência mínima, expiração e recuperação de respostas perdidas.
- `tests/restaurant-guest-browser.test.mjs`: largura 320/390/768, solicitação por
  gesto, refresh sem duplicação, dois dispositivos, aprovação/troca, bloqueio,
  renovação com resposta perdida, XSS, ementa actualizada e vídeo sem autoplay.
- `tests/restaurant-guest-admin.test.mjs`: normalização sem segredos, presença,
  notificações por perfil, estado livre da mesa e RPCs autenticadas.
- `tests/restaurant-guest-admin-browser.test.mjs`: integração das decisões e
  notificações no painel existente, com controlos de contexto.
- `tests/restaurant-qr.test.mjs` e `tests/restaurant-qr-browser.test.mjs`: origens
  HTTPS, papéis, QR realmente descodificável, PNG, PDF e disposição responsiva.
- `tests/sql/phase04-restaurant-qr-sessions.sql`: fixtures sintéticas de duas
  empresas, três filiais e vários perfis, executadas em transacção com rollback.

A validação SQL executa os papéis reais `anon` e `authenticated`. Inclui
GET sem efeitos, isolamento, idempotência, licença, troca de credencial,
rejeição/bloqueio/revogação, rotação de QR, limites e o fecho convencional por
cancelamento e por pagamento. Repetir o pagamento conserva uma única venda.
O resultado é `phase04 QR/session authorization and isolation assertions passed`.
As fixtures e os seus eventos são eliminados pelo rollback da transacção.

## Publicação e recuperação

A migração é aditiva. O fecho da comanda mantém o seu fluxo normal e apenas
acrescenta a invalidação dos acessos. Para interromper uma utilização indevida,
desactivar o QR ou suspender o complemento; conservar sessões e auditoria.
Não remover estas tabelas nem restaurar dados sobre vendas novas para recuar.

A integração em `main` sincroniza código com o projecto Lovable. A publicação
do site é uma etapa própria: verificar o `build-manifest.json`, a rota `/mesa/index.html`
e o acesso ao balcão na versão publicada. Não activar entitlements comerciais
nem publicar ementas reais durante testes. A disponibilidade em produção só
deve ser anunciada depois da verificação do alojamento.
