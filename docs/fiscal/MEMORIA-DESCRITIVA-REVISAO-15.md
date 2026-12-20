> **Arquivo técnico de 11/12/2026** · Consulte a [Memória descritiva em uso](MEMORIA-DESCRITIVA.md).

# Memória descritiva do Pronto POS — proposta de revisão

**Rascunho para validação técnica e revisão pelo Super Admin. Não publicar automaticamente.**

Nota de actualização: revisão técnica de 11/12/2026, anexa à versão histórica de 02/12/2026. O texto histórico abaixo não deve ser apresentado isoladamente como relatório de verificação actual. A versão publicada continua a revisão 1; os resultados e pendências mais recentes encontram-se no anexo H-FISCAL-01.

Base: memória oficial interna de 02/12/2026, conservada sem modificar as evidências históricas. A versão exacta, NUIT, sede, representante, testes de recuperação, SAF-T (Moz) e aprovação da AT continuam sujeitos a confirmação.

MEMÓRIA DESCRITIVA DO SOFTWARE PRONTO POS
Apresentação à Autoridade Tributária de Moçambique
Sistema informático de gestão comercial, facturação, contabilidade e controlo fiscal.

IDENTIFICAÇÃO
Entidade desenvolvedora: Ubuntu Service, Lda.
Produto: Pronto POS
Versão de referência: 0.13.0 — versão de desenvolvimento
Documento: MD-PPOS-001 • Revisão 1.0
Data: 02 de Dezembro de 2026
Destinatário: Autoridade Tributária de Moçambique — Direcção Geral de Impostos
Situação fiscal: Em preparação para avaliação; emissão fiscal oficial bloqueada.
NUIT, sede e representante: A preencher pela entidade antes da assinatura.

1. Finalidade e âmbito
A presente memória descreve o funcionamento, a arquitectura e os controlos técnicos do Pronto POS, para apreciação da Autoridade Tributária. O sistema foi concebido para apoiar a gestão de estabelecimentos comerciais de diferentes sectores, com controlo de vendas, inventário, caixa, colaboradores, contabilidade e informação fiscal.
A documentação identifica os mecanismos disponíveis no código e na base de dados, a evidência técnica recolhida e as condições ainda necessárias para a homologação. Não constitui certificado, licença de facturação ou declaração de conformidade emitida pela AT.

Responsabilidade pela apresentação
Ubuntu Service, Lda. deverá confirmar os dados legais, a versão efectivamente instalada, o âmbito de utilização e os anexos técnicos antes de assinar e submeter este documento.

2. Arquitectura e funcionamento
O Pronto POS é uma aplicação web responsiva, com funcionalidades de aplicação web progressiva (PWA). A arquitectura comercial em avaliação utiliza autenticação Supabase, API de dados e funções PostgreSQL. O código é mantido em repositório Git; a distribuição estática é gerada por processo de compilação Node.js. O modo local de demonstração é distinto do ambiente comercial e não integra o âmbito de homologação.

Componente — Função
Cliente web / PWA: Interface de operação em computador, tablet e telemóvel; apresentação de dados, formulários, relatórios e impressão.
Autenticação e API: Identificação de sessão, verificação de vínculo à empresa, perfil e autorização de operações.
PostgreSQL / Supabase: Registo central de operações, transacções, validações, numeração, controlo fiscal, contabilidade e auditoria.
Storage privado: Conservação de imagens de produtos e logótipos; acesso condicionado por políticas e âmbito da empresa.
Git e distribuição: Histórico de código, migrações, identificação de versão e manifesto de compilação.

2.1. Organização multiempresa
Uma empresa pode possuir uma ou várias filiais, balcões e armazéns. Os dados operacionais são associados à empresa por identificador próprio (business_id) e, quando aplicável, à filial. O servidor valida as relações entre registos, incluindo referências de vendas, compras, produtos e transferências.
2.2. Módulos de gestão
A plataforma contempla cadastro de produtos e categorias, inventário e lotes, vendas, sessões de caixa, despesas, compras e fornecedores, dívidas e cobranças, devoluções, transferências, colaboradores, relatórios e configurações. Para restauração e farmácia existem fluxos específicos, sujeitos a permissões e validações próprias.
2.3. Continuidade da operação
O cliente dispõe de mecanismos locais e de cache para funções específicas. A operação offline deve ser limitada a fluxos previamente validados, com sincronização e reconciliação de pedidos pendentes. A emissão fiscal oficial não deve ser disponibilizada offline sem validação específica pela AT.

3. Gestão e emissão de documentos fiscais
A estrutura de facturação separa a operação comercial do documento fiscal. O servidor é responsável pela autorização de emissão, validação dos dados e atribuição da numeração. A emissão fiscal oficial mantém-se bloqueada; os comprovativos comerciais existentes não devem ser apresentados como facturas certificadas.

Tipo documental — Finalidade prevista
FT — Factura: Documentação de venda a crédito, com referência à operação comercial.
FR — Factura-recibo: Documentação de venda liquidada, com registo dos valores e pagamento.
RC — Recibo: Liquidação de factura anterior, sem duplicação do IVA da factura.
NC — Nota de crédito: Regularização que reduz o valor do documento original, com motivo e controlo de limite.
ND — Nota de débito: Regularização que aumenta o valor do documento original, com motivo e referência.

3.1. Numeração e conservação
As séries são identificadas por empresa, tipo documental e exercício fiscal, podendo estar associadas a uma filial. A numeração sequencial é gerida no servidor e protegida por restrições de unicidade e transacções. A chave de idempotência impede repetição da mesma emissão quando o pedido é reutilizado correctamente. Os documentos emitidos conservam o número, série, data, autor, valores e dados originais.
3.2. Elementos de identificação e validação
O modelo inclui identificação do emitente e do adquirente, NUIT, endereço, descrição, quantidade, preço unitário, desconto, base tributável, taxa, IVA e total, além de referências e motivos quando aplicáveis. O servidor verifica a coerência dos totais e os campos obrigatórios da implementação. As regras de identificação, isenções e situações especiais devem ser confrontadas com os requisitos oficiais aplicáveis.
3.3. Correcções e imutabilidade
Não se prevê a edição ou eliminação directa do documento fiscal emitido pelos utilizadores. As rectificações são registadas por documentos de regularização ligados ao original. A nota de crédito ou débito não substitui, por si só, os movimentos operacionais de stock, caixa ou dívida; estes devem ser reconciliados.

4. Contabilidade e apuramento do IVA
4.1. Plano de contas e lançamentos
A implementação contempla um plano de contas de referência PGC-PE, associado individualmente à empresa, com contas hierárquicas, distinção de contas movimentáveis e subcontas. A referência normativa é o Sistema de Contabilidade para o Sector Empresarial aprovado pelo Decreto n.º 70/2009, de 22 de Dezembro. A adequação do plano à categoria de cada empresa deve ser confirmada pelo contabilista. O PGC-NIRF não integra o âmbito desta implementação.
Os lançamentos utilizam partidas dobradas e valores expressos em centavos de metical. Cada lançamento conserva origem, data, conta, débito e crédito; os totais e número de linhas são sujeitos a verificações. O lançamento contabilístico efectivo está condicionado à autorização fiscal privilegiada. As operações não lançadas são identificadas como pendências; não são inventados saldos ou movimentos.

Relatório — Conteúdo
Diário contabilístico: Lançamentos por período e origem, com contas, valores a débito e crédito.
Razão geral: Movimentos por conta, saldo inicial, evolução do saldo e saldo final.
Balancete analítico: Saldos de abertura, movimentos do período, acumulados e saldos de encerramento, com reconciliação de débitos e créditos.
Mapas de IVA: Bases, imposto liquidado, dedutível e regularizações, com indicação das pendências.

4.2. Regras do IVA
O regime, as taxas e a data de vigência são configuráveis por empresa, categoria e produto, com prioridade da regra individual. O cálculo guarda o enquadramento aplicado às operações e discrimina base, imposto e total. Isenções ou operações fora do âmbito exigem motivo no modelo fiscal. Alterações das regras são registadas em histórico.
O apuramento mensal considera FT/FR e ND, deduz NC e exclui o recibo de nova liquidação de IVA. A dedução de compras e despesas assenta nos movimentos contabilísticos e nos elementos comprovativos registados; a mera introdução de uma despesa não confere automaticamente direito à dedução.
O fecho mensal exige reconciliação, sequência de períodos e autorização activa. Importações, ajustamentos externos, pedidos de reembolso, saldos iniciais e declaração oficial carecem de tratamento complementar. A ferramenta não substitui o contabilista nem a declaração à AT.

5. Exportações e comunicação fiscal
Os relatórios internos podem ser gerados por período, empresa e, consoante o relatório, filial ou série. O proprietário dispõe de consultas e exportações com verificações de escopo, contagens, valores e consistência. O sistema bloqueia exportações detectadas como incompletas ou inválidas.

Saída — Natureza e controlo
PDF / impressão: Relatórios e mapas de gestão. O hash identifica os dados de origem, não os bytes finais produzidos pelo navegador.
Excel / CSV: Registos de documentos e mapas tabulares; controlos de precisão e protecção contra interpretação de texto como fórmula, conforme o exportador.
JSON interno: Dados fiscais de origem, serializados no servidor; não é ficheiro oficial de submissão.
XML de referência: Estrutura inspirada no SAF-T português 1.04_01, adaptada ao NUIT, MZN e dados do sistema; namespace próprio. Não é o SAF-T (Moz) oficial.

5.1. SAF-T (Moz) e comunicação à AT
O Aviso n.º 40/AT/DGI/2025, de 27 de Março de 2025, enquadra a comunicação electrónica de dados de facturação e orienta os produtores de software a obter junto da AT os requisitos de estrutura e certificação. O modelo português é apenas referência técnica, não substitui as especificações moçambicanas. A versão aplicável do XSD, as taxonomias, os formatos de comunicação e os requisitos de assinatura e certificação devem ser obtidos e confirmados com a AT.
A exportação de referência tem limites de volume explícitos e validações de totais, linhas, séries, referências e lançamentos. Não está validada contra o XSD oficial de Moçambique. Não existe autorização de submissão, assinatura fiscal oficial ou número de certificação atribuído no sistema em avaliação.
5.2. Integridade e rastreabilidade
Os ficheiros fiscais XML, JSON, CSV e Excel podem ser acompanhados por comprovativo SHA-256 dos bytes gerados. O histórico de preparação conserva empresa, utilizador, instante do servidor, período, formato, nome, hash e tamanho quando aplicável. O hash é calculado no cliente e não prova a conclusão da descarga ou a entrega à AT. O comprovativo deve ser conservado separadamente.

6. Segurança, auditoria e conservação
6.1. Acesso e isolamento
A autorização no servidor combina identidade autenticada, vínculo activo, disponibilidade da empresa, perfil, horários e filiais permitidas. Proprietários acedem à própria empresa; gerentes, caixas, stock e financeiros operam dentro das competências autorizadas. Cozinha e comanda utilizam fluxos específicos. A administração da plataforma dispõe de funções próprias, distintas das permissões de comerciante.
A protecção por RLS (Row Level Security) restringe linhas acessíveis na API; chaves estrangeiras compostas reforçam a pertença dos registos à empresa. Os depósitos de ficheiros são privados. As credenciais privilegiadas não devem ser distribuídas ao cliente. A verificação das funções privilegiadas e os testes de isolamento autenticado continuam necessários.
6.2. Registo de auditoria
As alterações críticas abrangidas geram eventos transaccionais de criação, alteração ou eliminação, com empresa, operador, data, entidade, referência e campos alterados. Os valores anteriores e posteriores são limitados a campos autorizados; não se registam palavras-passe, PIN ou conteúdo arbitrário de dados sensíveis. O histórico está protegido contra alteração e eliminação pelos utilizadores normais.
Cada empresa dispõe de cadeia SHA-256 própria, com sequência, hash anterior e referência final. A verificação confronta os eventos de origem e os selos; os eventos anteriores foram selados na instalação, não na data histórica da operação. O comprovativo externo permite comparação independente. O mecanismo não substitui assinatura digital oficial nem impede, sozinho, reescrita integral por administrador privilegiado.
6.3. Cópias de segurança e recuperação
Foi preparada uma rotina de cópia lógica da base PostgreSQL e dos objectos de armazenamento, com inventário SHA-256 e cifragem para destino independente. A programação proposta é diária às 02h00 de Moçambique, com conservação de 30 cópias diárias e 12 mensais, sujeita a validação legal e operacional. O objectivo proposto de perda máxima de dados é 24 horas e o de recuperação é quatro horas, ambos condicionados a testes.
O plano de recuperação exige destino autorizado, credenciais protegidas, chave de descifragem conservada separadamente, restauração em ambiente isolado, verificação de dados, auditoria e acessos. A rotina e o temporizador estão preparados, mas o servidor de backups, primeiro arquivo externo verificado e exercício de restauração ainda não estão confirmados.

7. Versão, evidências e aprovação
7.1. Identificação da versão
A versão de desenvolvimento declarada é 0.13.0. O processo de compilação gera identificador por conteúdo, referência Git quando verificável, data UTC e manifesto dos ficheiros distribuídos. A identificação aparece na área fiscal, no suporte, nos relatórios PDF/Excel e em novos comprovativos. A publicação efectiva e a versão do servidor devem ser confirmadas separadamente.
Revisão de referência do repositório: 261fd36127173090ffdda8b8a8b727918496f266.
7.2. Evidência técnica registada em 02/12/2026
Auditoria: 55 tabelas abrangidas; 629 eventos selados; 14/14 cadeias verificadas; 8 verificações criptográficas aprovadas.
Isolamento: 81/81 tabelas públicas/privadas com RLS; 29/29 novas chaves compostas validadas; acesso sem sessão rejeitado em 16/16 filiais.
Exportação e versão: 5 testes unitários de integridade fiscal e 4 de identificação de compilação aprovados; verificação de manifesto em árvore mínima.
Bloqueio de emissão: Zero empresas com autorização fiscal activa nas verificações efectuadas.
7.3. Condições antes da entrada em produção fiscal
Obter e implementar as especificações oficiais SAF-T (Moz), regras de certificação, assinatura e comunicação; validar amostras com a AT.
Executar a bateria integral de testes, incluindo navegador, concorrência, permissões entre empresas, dispositivos, relatórios e fluxos de emissão em ambiente autorizado.
Activar e testar os backups externos, recuperação e conservação legal; rever funções privilegiadas, segurança de palavras-passe e operações não abrangidas pela auditoria.
Confirmar a compilação instalada, arquivar manifesto e anexos, formalizar autorização da AT e só depois permitir emissão fiscal oficial.
A emissão fiscal oficial permanecerá bloqueada até à decisão da autoridade competente e à conclusão dos requisitos aplicáveis.

8. Referências e formalização
8.1. Referências normativas e de enquadramento
• Decreto n.º 70/2009, de 22 de Dezembro — Sistema de Contabilidade para o Sector Empresarial em Moçambique (PGC-PE e PGC-NIRF).
• Aviso n.º 40/AT/DGI/2025, de 27 de Março de 2025 — comunicação electrónica de dados de facturação. Despacho Ministerial de 29 de Fevereiro de 2012, referido no aviso.
• OCAM, Perguntas frequentes sobre a Facturação electrónica, Junho de 2025: https://ocam.org.mz/2025/06/perguntas-frequentes-sobre-a-facturacao-electronica/
• Cegid, Obrigatoriedade de comunicação de faturas e Ficheiro SAF-T (Moz) à AT, 29 de Julho de 2026: https://help.ila.cegid.com/primavera/docs/1744041274
• SAF-T (PT) 1.04_01 — Portaria n.º 302/2016, utilizada exclusivamente como referência de estrutura técnica.
8.2. Anexos técnicos a disponibilizar à AT
Repositório Pronto POS — documentação de referência (docs/fiscal e docs/sql), histórico de versões (CHANGELOG.md) e migrações. Referência de acesso: github.com/ubuntuservice01/pronto-point-of-sale. Fornecer os anexos por meio autorizado, sem credenciais, segredos ou dados de clientes.
Anexar manual do utilizador, diagramas e fluxos de operação, amostras não fiscais de documentos e mapas, relatório de testes, manifesto de compilação da entrega, evidência de recuperação, matriz de permissões e especificações oficiais recebidas da AT. Os anexos devem corresponder à versão submetida.
8.3. Declaração da entidade desenvolvedora
A Ubuntu Service, Lda., por intermédio do seu representante autorizado, apresenta a presente memória descritiva para apreciação técnica da Autoridade Tributária de Moçambique e compromete-se a prestar os esclarecimentos, demonstrações e elementos complementares necessários ao processo de avaliação.
Local e data: ____________________________________________________
Nome e cargo do representante: _____________________________________
Assinatura e carimbo: ______________________________________________
NUIT e sede: ______________________________________________________

## Anexo proposto — documentação e autorização do contribuinte

O módulo Autoridade Tributária, em desenvolvimento na Fase 15, prepara requerimentos em branco ou preenchidos pelo contribuinte, com identificação legal, NUIT, sede, repartição competente, representante, responsável informático, local e data. O PDF A4 é descarregado localmente; não substitui assinatura, carimbo, submissão nem autorização da AT. As revisões publicadas da memória e manuais são consultadas através das interfaces autenticadas existentes. A apresentação A4 adopta margens de 25,4 mm e tabelas com contornos e células delimitados. O estado de emissão fiscal não é alterado por esta funcionalidade.

## Anexos comerciais a validar

| Tipo | Evidência a produzir |
|---|---|
| FT | Exemplar de factura, com emitente, adquirente, série, linhas, impostos e total |
| FR | Exemplar de factura-recibo, com pagamento |
| RC | Exemplar de recibo com referência à factura e liquidação, sem duplicar IVA |
| NC | Exemplar de nota de crédito com motivo e referência ao original |
| ND | Exemplar de nota de débito com motivo e referência ao original |
| Compra | Documento de compra: confirmar modelo implementado e natureza fiscal |

Os exemplares devem ser gerados em ambiente de demonstração, assinalados SEM VALIDADE FISCAL e corresponder aos dados do renderizador. Não inserir números de certificação fictícios.

### Exemplares disponíveis no módulo (Fase 15, por validar)
Os seis exemplares são construídos a partir de dados sintéticos definidos em `src/fiscal-document-samples.js`. A pré-visualização de FT, FR, RC, NC e ND reutiliza o renderizador de documentos fiscais; a compra utiliza o renderizador comercial. O download directo utiliza o motor PDF A4 local, os mesmos valores, margens de 25,4 mm, linhas fechadas e marca SEM VALIDADE FISCAL. O recibo referencia e liquida FT DEMO/0001 sem gerar novo IVA; NC e ND referenciam a mesma factura e contêm motivo. O documento de compra é apenas um exemplo de registo comercial, não uma factura de fornecedor. Validar os exemplares e a impressão antes da publicação da memória. Não existem números de autorização ou dados de clientes reais nestes exemplos.


## Anexo H-FISCAL-01 — actualização de 11/12/2026

Versão de referência auditada: 0.13.0, commit 0d55a1cd9d0416e7387a13f52c00a361c4d69e55 (PR #160, testes e compilação aprovados no GitHub Actions, execução 48758867164). O Lovable reportou a recepção deste commit; confirmar independentemente o manifesto efectivamente servido em produção. Esta é uma fotografia da revisão auditada, não uma declaração de homologação.

A consulta de metadados e contagens do PostgreSQL verificou 128 tabelas da aplicação com RLS, nenhuma sem RLS, 675 registos de selagem de auditoria, sete gatilhos activos na tabela de documentos fiscais emitidos e restrições validadas de unicidade, coerência monetária e moeda MZN. Não existem séries fiscais, documentos fiscais emitidos, lançamentos contabilísticos nem períodos de IVA encerrados na base consultada; zero empresas com libertação de emissão activa. As contagens nulas não provam o funcionamento dos fluxos. O arquivo de comprovativos do processo AT encontra-se instalado, desactivado e vazio. A memória publicada é a revisão 1, de 02/12/2026, e existem 32 capítulos de manuais publicados.

A documentação fiscal deve considerar a Lei n.º 10/2025, de 29 de Dezembro, que alterou os artigos 27 e 31 do Código do IVA, e o Decreto n.º 72/2026, de 11 de Novembro, cuja entrada em vigor está prevista para 10/01/2027. O texto integral do novo regulamento e os procedimentos técnicos actualizados devem ser confirmados junto da AT. O Despacho de 22/12/2011, publicado em 29/02/2012, é referência para os elementos documentais e as capacidades do software, incluindo a menção “processada por computador”. Rever com a AT o âmbito actual das exigências, incluindo talões, identificação dos adquirentes e listagens de facturas pagas/canceladas. As notas de crédito não devem ser tratadas automaticamente como cancelamento integral.

As seis amostras do módulo AT são demonstrativas e nunca documentos emitidos. O registo de compra não substitui factura do fornecedor. A autorização do contribuinte é distinta da avaliação do software. O formato A4 normalizado não constitui requisito de certificação APA nem prova de validade fiscal. O XML de referência PT continua sem validação XSD oficial moçambicana; o ficheiro transitório de comunicação mensal carece de confronto com o modelo AT. A rotina de backup independente não equivale a restauro comprovado; Storage, Auth e configuração exigem cobertura própria.

Consultar docs/fiscal/HOMOLOGACAO-FISCAL-2026-12-11.md para evidências, critérios e bloqueios. Não publicar esta revisão nem declarar conformidade integral antes da revisão técnica e jurídica, identificação e assinatura do fabricante e validação das dependências externas.
