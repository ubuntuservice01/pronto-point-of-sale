# Memória descritiva

IDENTIFICAÇÃO
Produto: Pronto POS
Entidade desenvolvedora: Ubuntu Service, Lda.
Documento: MD-PPOS-001
Versão de referência do software: 0.13.1
País: Moçambique

1. Finalidade e âmbito
O Pronto POS permite gerir vendas, caixa, compras, inventário, clientes e colaboradores. Reúne os dados comerciais, fiscais e contabilísticos de cada empresa e das respectivas filiais.
Esta memória descreve a arquitectura do sistema, as operações disponíveis e os controlos de acesso, numeração e conservação dos registos.

1.1. Utilização por estabelecimento
A empresa selecciona o tipo de estabelecimento, configura os dados fiscais e atribui os perfis de acesso. O operador trabalha na filial seleccionada e identifica a sessão de caixa antes de registar as vendas.

2. Arquitectura e funcionamento
O Pronto POS funciona no navegador e como aplicação web progressiva (PWA). O serviço utiliza autenticação Supabase, uma API de dados e funções PostgreSQL. O repositório Git conserva o histórico do código. O processo de compilação em Node.js gera os ficheiros da aplicação. O modo de demonstração local utiliza dados separados dos registos comerciais.

Componente — Função
Cliente web / PWA: Consulta de dados e registo de operações em computador, tablet e telemóvel.
Autenticação e API: Verificação da sessão, do vínculo à empresa, do perfil e das permissões de acesso.
PostgreSQL / Supabase: Gestão de transacções, validações, numeração, integridade dos dados e auditoria.
Armazenamento privado: Acesso às imagens dos produtos e aos logótipos de acordo com as permissões do utilizador.
Git e distribuição: Histórico do código, identificação da versão e manifesto de cada compilação.

2.1. Organização multiempresa
Uma empresa pode possuir uma ou várias filiais, balcões e armazéns. Os dados operacionais são associados à empresa por identificador próprio (business_id) e, quando aplicável, à filial. O servidor valida as relações entre registos, incluindo referências de vendas, compras, produtos e transferências.
2.2. Módulos de gestão
A loja gere produtos, categorias, lotes, vendas, sessões de caixa, compras, fornecedores, despesas, cobranças, devoluções e transferências. Na restauração, o operador dispõe de mesas, comandas e pedidos à cozinha. Na farmácia, consulta os dados dos medicamentos, lotes, validades e receitas, de acordo com o seu perfil.
2.3. Continuidade da operação
Quando a ligação falha, o operador pode guardar o carrinho como rascunho nas funções que admitem trabalho local. Ao recuperar a ligação, consulta as vendas recentes e sincroniza os movimentos pendentes antes de repetir um pedido. A emissão fiscal requer ligação ao servidor.
2.4. Treinamento e simulação
O módulo «Treinamento» apresenta percursos por perfil e tipo de estabelecimento, com exercícios de vendas, caixa, produtos, crédito, inventário, documentos, relatórios, restauração, cozinha e lotes, conforme o percurso atribuído. Os artigos, valores e operações são fictícios e ficam fora do carrinho, do catálogo e dos movimentos comerciais da loja.
O visitante pratica sem conservar progresso. Na conta autenticada, o código prevê validação e gravação do progresso pela função própria do servidor, consulta da equipa pelo proprietário e certificado apenas após confirmação integral do percurso e da avaliação. A disponibilidade desta gravação na instalação e a emissão do certificado com uma conta real exigem verificação própria; a abertura do simulador não comprova essa configuração.

3. Gestão e emissão de documentos fiscais
A venda e a emissão fiscal têm registos distintos. O comprovativo comercial identifica a venda. Para emitir um documento fiscal, o servidor verifica a autorização de emissão da empresa, as permissões do utilizador, a série activa e os dados da operação. A numeração é atribuída pelo servidor.

Tipo documental — Finalidade
FT — Factura: Documentação de venda a crédito, com referência à operação comercial.
FR — Factura-recibo: Documentação de venda liquidada, com registo dos valores e pagamento.
RC — Recibo: Liquidação de factura anterior, sem duplicação do IVA da factura.
NC — Nota de crédito: Regularização que reduz o valor do documento original, com motivo e controlo de limite.
ND — Nota de débito: Regularização que aumenta o valor do documento original, com motivo e referência.

3.1. Numeração e conservação
As séries são identificadas por empresa, tipo documental e exercício fiscal, podendo estar associadas a uma filial. A numeração sequencial é gerida no servidor e protegida por restrições de unicidade e transacções. A chave de idempotência impede repetição da mesma emissão quando o pedido é reutilizado correctamente. Os documentos emitidos conservam o número, série, data, autor, valores e dados originais.
3.2. Elementos de identificação e validação
O modelo inclui os dados do emitente e do adquirente, NUIT, endereço, descrição, quantidade, preço unitário, desconto, base tributável, taxa, IVA e total. O servidor verifica os campos obrigatórios e a coerência dos totais. O documento indica o motivo de isenção ou de não aplicação do imposto quando aplicável.
3.3. Correcções e imutabilidade
Os utilizadores não podem editar nem eliminar documentos fiscais emitidos. As notas de crédito e de débito identificam o documento original e o motivo da rectificação. O operador reconcilia separadamente os movimentos de stock, caixa e dívida associados.

4. Contabilidade e apuramento do IVA
4.1. Plano de contas e lançamentos
A implementação contempla um plano de contas de referência PGC-PE, associado individualmente à empresa, com contas hierárquicas, distinção de contas movimentáveis e subcontas. A referência normativa é o Sistema de Contabilidade para o Sector Empresarial aprovado pelo Decreto n.º 70/2009, de 22 de Dezembro. A adequação do plano à categoria de cada empresa deve ser confirmada pelo contabilista. O PGC-NIRF não integra o âmbito desta implementação.
Os lançamentos seguem o método das partidas dobradas. O sistema guarda os valores em centavos de metical e conserva a origem, a data, a conta, o débito e o crédito. O servidor verifica o equilíbrio dos totais, o número de linhas e a autorização da empresa. As operações por contabilizar aparecem como pendências.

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
O proprietário consulta e exporta relatórios por empresa e período. Alguns relatórios permitem filtrar por filial ou série. O sistema verifica o âmbito da consulta, as contagens e os valores e bloqueia exportações incompletas ou inválidas.

Saída — Natureza e controlo
PDF / impressão: Relatórios e mapas de gestão. O hash identifica os dados de origem, não os bytes finais produzidos pelo navegador.
Excel / CSV: Registos de documentos e mapas tabulares; controlos de precisão e protecção contra interpretação de texto como fórmula, conforme o exportador.
JSON interno: Dados fiscais de origem, serializados no servidor; não é ficheiro oficial de submissão.
XML de referência: Estrutura inspirada no SAF-T português 1.04_01, adaptada ao NUIT, MZN e dados do sistema; namespace próprio. Não é o SAF-T (Moz) oficial.

5.1. SAF-T (Moz) e comunicação à AT
O responsável pela comunicação fiscal confere os dados do período, utiliza o formato e o canal indicados pela Autoridade Tributária de Moçambique (AT) e conserva o comprovativo de entrega. O Aviso n.º 40/AT/DGI/2025, de 27 de Março, enquadra a comunicação electrónica dos dados de facturação.
O XML de referência permite conferir totais, linhas, séries, referências e lançamentos. A sua estrutura destina-se à análise interna. O ficheiro não deve ser submetido como SAF-T (Moz). A geração do ficheiro e a entrega à AT são operações distintas.
5.2. Integridade e rastreabilidade
Os ficheiros fiscais XML, JSON, CSV e Excel podem ser acompanhados por comprovativo SHA-256 dos bytes gerados. O histórico de preparação conserva empresa, utilizador, instante do servidor, período, formato, nome, hash e tamanho quando aplicável. O hash é calculado no cliente e não prova a conclusão da descarga ou a entrega à AT. O comprovativo deve ser conservado separadamente.
5.3. Apresentação dos documentos institucionais
A memória e os manuais descarregados usam capa institucional Ubuntu Service, Lda., formato A4, margens de 25,4 mm, tipografia legível, títulos hierarquizados, índice e paginação. As tabelas repetem o cabeçalho quando mudam de página e as linhas comuns são mantidas inteiras; os campos de assinatura são preservados num único bloco. A impressão a partir do navegador utiliza o mesmo modelo de conteúdo. A apresentação editorial é inspirada na APA 7 e não representa uma exigência ou certificação da AT.

6. Segurança, auditoria e conservação
6.1. Acesso e isolamento
A autorização no servidor combina identidade autenticada, vínculo activo, disponibilidade da empresa, perfil, horários e filiais permitidas. Proprietários acedem à própria empresa; gerentes, caixas, stock e financeiros operam dentro das competências autorizadas. Cozinha e comanda utilizam fluxos específicos. A administração da plataforma dispõe de funções próprias, distintas das permissões de comerciante.
As políticas de segurança ao nível das linhas (RLS) limitam o acesso aos registos. As chaves estrangeiras compostas associam cada registo à respectiva empresa. Os ficheiros ficam em armazenamento privado e as credenciais privilegiadas permanecem no servidor.
6.2. Registo de auditoria
As alterações críticas abrangidas geram eventos transaccionais de criação, alteração ou eliminação, com empresa, operador, data, entidade, referência e campos alterados. Os valores anteriores e posteriores são limitados a campos autorizados; não se registam palavras-passe, PIN ou conteúdo arbitrário de dados sensíveis. O histórico está protegido contra alteração e eliminação pelos utilizadores normais.
Cada empresa dispõe de cadeia SHA-256 própria, com sequência, hash anterior e referência final. A verificação confronta os eventos de origem e os selos; os eventos anteriores foram selados na instalação, não na data histórica da operação. O comprovativo externo permite comparação independente. O mecanismo não substitui assinatura digital oficial nem impede, sozinho, reescrita integral por administrador privilegiado.
6.3. Cópias de segurança e recuperação
A rotina de cópia de segurança abrange a base PostgreSQL e os objectos armazenados. Inclui um inventário SHA-256 e a cifragem da cópia destinada ao arquivo independente. A equipa técnica confere as execuções, os prazos de conservação e a disponibilidade dos ficheiros no destino configurado.
O procedimento de recuperação prevê a conservação separada da chave de descifragem e a reposição dos dados em ambiente isolado. Antes da retoma, o responsável confere os registos, a auditoria, as permissões e a integridade das cópias.

7. Versões e documentação
7.1. Identificação da instalação
O processo de compilação gera um identificador com base no conteúdo, a data em UTC, o manifesto dos ficheiros e, quando disponível, a revisão Git. A área fiscal e o suporte mostram a versão da aplicação. A equipa técnica confere separadamente a versão do servidor e as alterações da base de dados.

7.2. Documentação do produto
Em «Documentos», na área «Autoridade Tributária», e no suporte, o utilizador consulta a memória descritiva e os manuais técnico e fiscal. Cada documento indica a revisão publicada.
O dossier inclui o requerimento do contribuinte e seis exemplares com dados fictícios. Os exemplares ilustram a factura, a factura-recibo, o recibo, a nota de crédito, a nota de débito e o documento de compra. Não têm validade fiscal.

7.3. Processo fiscal da empresa
Em «Meu Processo Fiscal», o responsável acompanha o requerimento da empresa, o comprovativo de entrega e a resposta da AT. O arquivo conserva o histórico de revisões. O utilizador pode comparar o seu original com a referência de integridade registada.
O arquivo dos comprovativos preserva a autorização de emissão da empresa, as séries e a numeração dos documentos.
7.4. Verificação e pendências
Os testes automatizados verificam regras e modelos isolados; os testes de navegador com respostas simuladas verificam a interação sem utilizar contas ou dados reais. Estas evidências não substituem a validação com a instalação activa, contas autorizadas, impressoras e dispositivos, nem a confirmação das migrações e funções do servidor.
Permanecem externos a esta documentação a certificação ou homologação fiscal, a conformidade do XML com especificação oficial moçambicana, a autorização de emissão de cada empresa, a submissão à AT e os ensaios operacionais de recuperação. Nenhuma destas pendências deve ser apresentada como concluída pela existência do código ou pela geração de um PDF.

8. Referências
• Decreto n.º 70/2009, de 22 de Dezembro — Sistema de Contabilidade para o Sector Empresarial em Moçambique (PGC-PE e PGC-NIRF).
• Despacho de 22 de Dezembro de 2011, publicado no Boletim da República de 29 de Fevereiro de 2012, I Série, n.º 9.
• Aviso n.º 40/AT/DGI/2025, de 27 de Março de 2025 — comunicação electrónica de dados de facturação.
• OCAM, Perguntas frequentes sobre a facturação electrónica, Junho de 2025.
• SAF-T (PT) 1.04_01 — Portaria n.º 302/2016, utilizada exclusivamente como referência de estrutura técnica.

9. Formalização
A Ubuntu Service, Lda. apresenta esta memória como descrição técnica da revisão identificada do Pronto POS, sem declarar certificação, homologação ou autorização fiscal inexistente. Antes da entrega, o representante deve confirmar os dados legais, a versão instalada e os anexos aplicáveis.
Local e data: ____________________________________________________
Nome e cargo do representante: _____________________________________
NUIT e sede da entidade: ___________________________________________
