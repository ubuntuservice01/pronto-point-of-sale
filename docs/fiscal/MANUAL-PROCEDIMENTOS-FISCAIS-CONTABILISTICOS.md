# Manual de procedimentos fiscais e contabilísticos — Pronto POS

Ubuntu Service, Lda. | MPFC-PPOS-001 | 02/12/2026 | Versão de referência 0.13.0

Em preparação para avaliação da AT. Exemplos fictícios; emissão oficial bloqueada. As revisões publicadas na aplicação podem ser posteriores a este documento.

## 1. Âmbito, autorização e responsabilidades

Documento: MPFC-PPOS-001 | Revisão inicial: 02/12/2026 | Versão de referência: 0.13.0.
Este manual descreve procedimentos internos de preparação fiscal e contabilística. Não constitui aprovação pela AT, parecer fiscal ou autorização para emissão. Todos os exemplos são fictícios e destinam-se a formação; não devem ser introduzidos no ambiente de clientes.
Responsáveis: proprietário confirma a empresa e autoriza operações internas; contabilista valida enquadramento, contas, imposto e reconciliação; caixa regista a operação e o recebimento real; Super Admin mantém a documentação e controla a publicação. O perfil de contabilista não constitui automaticamente uma conta separada com acesso fiscal: as funções fiscais são actualmente reservadas ao proprietário autorizado.
Antes de utilizar: verificar empresa e filial, período, identificação da versão e estado de autorização em Definições → Fiscal e IVA. A emissão fiscal e os lançamentos efectivos permanecem bloqueados por controlo privilegiado. Não usar os comprovativos comerciais como facturas certificadas, nem alterar configurações para contornar o bloqueio. O contribuinte deve cumprir as suas obrigações por meios legalmente autorizados enquanto o software aguarda avaliação.
Evidência: memória descritiva, versão instalada, autorização da AT quando concedida e identificação do responsável. A publicação deste manual não altera a autorização.

## 2. Configuração fiscal, identificação e séries

1. Em Definições → Personalização, conferir denominação legal/comercial, NUIT, sede, endereço e contactos. Em Definições → Fiscal e IVA, confirmar os dados exigidos pelo modelo fiscal, incluindo NIB quando aplicável a compras do Estado.
2. No enquadramento fiscal, seleccionar o regime aplicável, data de vigência e taxa padrão. Confirmar com o contabilista o enquadramento legal, as taxas e isenções. As regras por categoria e produto devem refletir a legislação vigente; a regra individual tem prioridade. Para taxa zero, isenção ou fora do âmbito, registar a justificação exigida pelo modelo. Não aplicar taxa zero sem fundamento.
3. Conferir o Histórico das regras fiscais: alterações têm efeito nas operações futuras e não reescrevem os dados de vendas anteriores.
4. Em Séries e numeração fiscal, preparar séries por tipo FT, FR, RC, NC e ND e exercício, conforme o âmbito permitido. O contador é atribuído pelo servidor em emissão autorizada. Uma pré-visualização não consome número. Não atribuir números manualmente nem reutilizar série/número de documento emitido. Confirmar com a AT regras de abertura, encerramento e comunicação de séries.
5. Conferir identificação do adquirente e dados reais exigidos pela implementação. Não inventar NUIT, endereço, NIB, certificado ou referência de autorização. Quando o cliente não fornece identificação, o procedimento legal aplicável deve ser confirmado com a AT; o sistema pode bloquear a emissão por falta dos campos requeridos.
Evidência: configuração vigente, histórico de regras, relação de séries, estado de autorização e identificação do emitente.

## 3. Cálculo de preços, descontos e IVA

O sistema utiliza montantes em centavos de metical e taxas em pontos base; o catálogo guarda o preço final com imposto incluído. A opção de introduzir preço sem IVA calcula o preço final. Os descontos são distribuídos pelas linhas; verificar totais e arredondamento, sem recalcular operações antigas com taxas novas.
Exemplo didáctico com taxa hipotética de 16% (não é confirmação da taxa aplicável à sua operação): base de 1 000,00 MT × 16% = 160,00 MT de IVA; total 1 160,00 MT. Se o preço já inclui IVA, base = 1 160 / 1,16 = 1 000,00 MT; imposto = 160,00 MT. Com desconto de 10% sobre esse valor bruto, total 1 044,00 MT, base 900,00 MT e IVA 144,00 MT.
Para um artigo isento, exemplo de 500,00 MT de base, 0,00 MT de IVA e total 500,00 MT, com fundamento de isenção validado. Não confundir isenção com operação fora do âmbito nem com direito automático de dedução.
Procedimento: conferir quantidade, preço, desconto, taxa aplicável, motivo quando exigido, base e IVA por linha. Comparar soma das linhas com os totais; a diferença não deve ser compensada por alteração arbitrária da taxa. Se houver divergência, suspender a emissão e rever dados, versão e arredondamentos.
Evidência: pré-visualização, regras vigentes e reconciliação dos valores. Exemplo não representa documento real.

## 4. Facturas, facturas-recibo e recibos

Em Definições → Fiscal e IVA → Facturas, recibos e notas rectificativas, consultar Vendas por facturar e Pagamentos por emitir recibo. Os limites da consulta recente não significam que o histórico inteiro esteja visível. Emissão só após autorização; os passos de confirmação abaixo são o procedimento previsto, não instrução para activar agora.
FT — venda a crédito: confirmar venda original, dados do cliente e valor a receber. Exemplo: base 1 000,00 + IVA ilustrativo 160,00 = 1 160,00 MT. A FT não regista liquidação.
FR — venda liquidada: confirmar venda, identificação e recebimento efectivo de 1 160,00 MT. A FR reúne venda e pagamento; não emitir FT e FR duplicadas para a mesma operação.
RC — liquidação de FT: localizar pagamento registado e FT original, conferir montante recebido. Exemplo: recebimento parcial de 400,00 MT de FT de 1 160,00 MT; saldo 760,00 MT. RC é liquidação, não nova venda; IVA do RC = 0,00 MT no modelo.
Antes de confirmar qualquer documento autorizado: conferir série activa, data, identificação, linhas, base, IVA, total e referência original quando necessária. Pré-visualizar. O servidor atribui número e preserva o documento. Em caso de falha de resposta, consultar histórico antes de repetir; reutilizar o pedido original quando suportado.
Não imprimir número inventado, não editar/eliminar documento emitido, não emitir novo documento apenas para obter segunda via. Reimprimir a mesma referência. Confirmar requisitos de impressão/assinatura com a AT.
Evidência: documento original, venda ou pagamento de origem, numeração e histórico.

## 5. Notas de crédito, débito e devoluções

Procedimento previsto após autorização fiscal:
1. Localizar a FT/FR original no histórico fiscal. Identificar motivo, linhas e valor a rectificar. A NC reduz o valor original; a ND aumenta-o.
2. Seleccionar a nota adequada e introduzir os montantes brutos por linha no formulário de rectificação. O servidor calcula os valores associados e aplica as validações de referência, motivo e limite de crédito.
3. Conferir a pré-visualização, motivo e montantes. A emissão é definitiva; não usar a nota para substituir ou apagar a factura.
Exemplo NC: rectificação de 232,00 MT brutos, com taxa ilustrativa 16%, corresponde a 200,00 MT de base e 32,00 MT de IVA. Afecta negativamente o registo fiscal. Exemplo ND: aumento de 116,00 MT brutos, base 100,00 MT e IVA 16,00 MT. Afecta positivamente.
4. Separadamente, em Devoluções, confirmar artigos devolvidos, quantidade, condição e reembolso efectivo. A nota fiscal não efectua automaticamente devolução de stock, pagamento ou alteração da dívida. Reconciliar cada movimento e respectiva referência; nunca duplicar a redução.
5. Em período encerrado, não tentar lançar retroactivamente contornando o controlo de datas. Solicitar ao contabilista o procedimento de regularização legal.
Evidência: documento original, nota, motivo, movimento operacional, comprovativo de reembolso se aplicável e mapa de regularizações.

## 6. Plano Geral de Contas e parametrização contabilística

Em Definições → Fiscal e IVA → Contabilidade — Plano Geral de Contas (PGC), consultar o catálogo PGC-PE de referência (Decreto n.º 70/2009, de 22 de Dezembro). A classificação legal da empresa e a adequação do plano devem ser validadas pelo contabilista; PGC-NIRF não está implementado.
1. Inicializar o plano da própria empresa conforme as opções disponíveis. Distinguir contas agregadoras e movimentáveis. Não alterar a designação das contas oficiais. Criar subconta personalizada apenas sob conta oficial adequada.
2. Em Lançamentos contabilísticos — Débito e crédito, conferir as contas de proveitos e meios de pagamento (caixa, banco, M-Pesa, e-Mola) e a configuração de contabilização. Não activar contabilização efectiva sem autorização fiscal privilegiada.
3. Para compras, despesas, custo de inventário e reembolsos, conferir as contas aplicáveis e documentos de origem com o contabilista. Não contabilizar automaticamente custo de mercadoria sem informação de custo validada. O sistema contempla registo de operações específicas, não um ERP contabilístico integral.
4. Assegurar que cada lançamento tem débito igual a crédito e referência única à origem; conferir contas activas e movimentáveis. Não criar lançamentos fictícios para preencher balancetes vazios. Saldos iniciais, importações e outros ajustamentos não suportados exigem solução validada separadamente.
Evidência: plano da empresa, configuração aprovada, mapeamento de contas e registo de alterações.

## 7. Lançamentos contabilísticos e exemplos de partidas dobradas

Todos os exemplos são didácticos, em MT, com taxa ilustrativa de 16%. Usar as contas exactas do plano aprovado da empresa e verificar os movimentos gerados. Os lançamentos efectivos no Pronto POS estão bloqueados até autorização.
Venda a crédito FT de 1 160,00: débito Clientes 1 160,00; crédito Proveitos 1 000,00 e IVA liquidado 160,00. Débitos = créditos = 1 160,00.
Venda liquidada FR de 1 160,00: o modelo pode combinar reconhecimento da venda em Clientes e sua liquidação no mesmo lançamento. Efeito líquido: débito Caixa/Banco 1 160,00; crédito Proveitos 1 000,00 e IVA liquidado 160,00. Conferir as linhas de liquidação; não repetir a receita.
Recebimento RC parcial de 400,00: débito Caixa/Banco 400,00; crédito Clientes 400,00. Não lançar novamente receita ou IVA.
Compra a crédito de 580,00: se mercadoria/custo de 500,00 e IVA de 80,00 legalmente dedutível, débito Inventário/conta apropriada 500,00 e IVA dedutível 80,00; crédito Fornecedores 580,00. Pagamento posterior: débito Fornecedores e crédito Caixa/Banco pelo valor efectivamente pago.
NC de 232,00: reversão exemplificativa de proveitos 200,00 e IVA liquidado 32,00 a débito; Clientes 232,00 a crédito. ND de 116,00: Clientes 116,00 a débito; Proveitos 100,00 e IVA liquidado 16,00 a crédito. A liquidação/reembolso é movimento separado.
Despesa sem imposto dedutível de 300,00 liquidada em caixa: débito conta de despesa 300,00; crédito Caixa 300,00. Se existir imposto dedutível, a classificação deve ser confirmada pelo contabilista.
Rever os últimos lançamentos e o diário. Quando suportada e autorizada, contabilizar movimento revisto com a referência original, sem duplicar lançamento. Não eliminar lançamentos definitivos; divergências requerem procedimento de regularização aprovado.

## 8. Compras, despesas e IVA dedutível

1. Registar fornecedor, documento de suporte, NUIT quando exigido, mercadoria/serviço, data operacional, quantidade, valor líquido, IVA e total, conforme os campos disponíveis em Compras ou Despesas.
2. Distinguir IVA cobrado pelo fornecedor de IVA efectivamente dedutível. Verificar direito de dedução e documento válido com o contabilista. Não preencher imposto dedutível apenas porque o fornecedor cobra IVA. O modelo exige referência documental e NUIT para valores dedutíveis positivos.
3. Conferir se a compra/despesa foi contabilizada na conta correcta e no período adequado; a data de registo pode não corresponder à data fiscal do documento de fornecedor. O modelo de origem ainda não dispõe de data fiscal de fornecedor em todos os fluxos; tratar a diferença antes de fechar/reportar.
4. Registar pagamentos e reversões efectivamente ocorridos, sem duplicar a compra nem criar despesa fictícia. Verificar referências repetidas, montantes e saldo. Reversão deve preservar motivo e origem.
5. Consultar Mapas de vendas, compras e IVA, identificar entradas pendentes, metadados incompletos e diferenças entre IVA declarado e lançado. Não forçar fecho quando existirem pendências.
Evidência: documento do fornecedor, comprovativo de pagamento, registo da compra/despesa, lançamento contabilístico e validação do contabilista.

## 9. Diário, razão geral e balancete analítico

Em Definições → Fiscal e IVA → Diário contabilístico, Razão Geral e Balancete, seleccionar o relatório.
1. Indicar datas inicial/final, respeitando o intervalo máximo implementado; escolher empresa/filial conforme aplicável. Para razão, seleccionar conta movimentável.
2. No diário, conferir cada lançamento, data, descrição, origem, débito e crédito. Somar os valores por lançamento e verificar equilíbrio.
3. Na razão geral, conferir saldo anterior, movimentos da conta e saldo final. O saldo devedor/credor decorre de débitos menos créditos; a apresentação pode separar lados do saldo.
4. No balancete, conferir abertura, movimentos do período, acumulados e encerramento de cada conta. As contas directamente movimentadas são apresentadas sem duplicação de totais das agregadoras. Incluir contas sem movimentos quando necessário pela opção disponível.
Exemplo isolado: FT de 1 160,00 (Clientes D 1 160,00; Proveitos C 1 000,00; IVA C 160,00) e recebimento de 400,00 (Caixa D 400,00; Clientes C 400,00). Movimentos do período: D 1 560,00 e C 1 560,00. Saldos finais: Clientes D 760,00; Caixa D 400,00; Proveitos C 1 000,00; IVA C 160,00. Total de saldos devedores e credores = 1 160,00 cada. Exemplo exclui outros movimentos e saldos.
5. Comparar com os documentos, caixa, bancos, clientes, fornecedores e inventário. Se não houver lançamentos, o relatório não prova ausência de obrigações. Se o limite impedir relatório completo, não usar pré-visualização parcial como total definitivo.
6. Exportar PDF/Excel quando validado e arquivar período, âmbito, versão e evidência de reconciliação.
Evidência: diário, razão, balancete, documentos de suporte e confirmação do contabilista.

## 10. Apuramento mensal do IVA e encerramento

Em Apuramento mensal do IVA, seleccionar o mês fiscal e verificar se a empresa está enquadrada no regime aplicável desde o início do período. O relatório é interno, não uma declaração oficial.
1. IVA liquidado: somar FT/FR e ND, deduzir NC, excluir RC de nova liquidação. 2. IVA dedutível: conferir compras/despesas contabilizadas e reversões, direito de dedução e documentos.
Exemplo: IVA FT/FR 1 600,00 + ND 160,00 - NC 320,00 = 1 440,00 MT. IVA dedutível de compras 800,00 e despesas 160,00, menos reversão de 80,00 = 880,00 MT. Resultado do período = 560,00 MT a pagar, antes de créditos anteriores e ajustamentos. Se o dedutível elegível fosse 1 600,00, resultado preliminar = 160,00 MT de crédito. Crédito preliminar não equivale a direito de reembolso.
3. Conferir reconciliação com razão, documentos não lançados, vendas não facturadas e referências duplicadas. A simulação de crédito anterior, importações e ajustamentos externos não cria lançamento nem declaração.
4. Após autorização e somente para mês completo, encerrar na sequência prevista pelo sistema. Confirmar crédito anterior e referência de entrega quando exigida; o fecho depende de reconciliação, plano de contas e ausência de pendências. O sistema bloqueia novos lançamentos nos períodos encerrados.
5. Conferir o resultado armazenado e a referência do lançamento de apuramento. O fecho não submete Modelo A nem paga imposto. Ajustamentos externos, importações, reembolsos e abertura de saldos exigem tratamento complementar validado.
6. O contabilista confirma prazos, modelos e valores legalmente aplicáveis e usa o canal autorizado da AT.
Evidência: mapa do IVA, reconciliação, fecho autorizado quando aplicável, declaração e comprovativo de entrega/pagamento obtidos pelos meios oficiais.

## 11. Mapas fiscais, SAF-T e comunicação à AT

1. Em Exportação de documentos fiscais, escolher intervalo, série/filial e tipo documental conforme opções. Conferir documentos de vendas, notas e recibos, total de linhas, valores e referências. Em Mapas de vendas, compras e IVA, seleccionar o mês e verificar pendências.
2. Exportar CSV/Excel/PDF apenas quando os controlos de consistência aprovarem o relatório. Os limites explícitos de volume impedem exportação truncada; se o relatório exceder a capacidade, solicitar solução validada, não somar ficheiros sobrepostos.
3. Em SAF-T — modelo de referência PT, gerar JSON de origem ou XML de referência para avaliação interna. O XML possui estrutura própria inspirada no SAF-T PT; NÃO é um ficheiro SAF-T (Moz) validado. Não entregar como ficheiro oficial.
4. O Aviso n.º 40/AT/DGI/2025, de 27/03/2025, enquadra a comunicação mensal de dados de facturas por software certificado e a obtenção de especificações junto da AT. Confirmar directamente com a AT os formatos transitórios, versão oficial, campos, prazos, limites, procedimento de certificação e recepção. A implementação actual não assegura conformidade com o modelo transitório nem com o XSD oficial.
5. Em Validação de integridade dos ficheiros, guardar comprovativo SHA-256 e testar o ficheiro. O PDF de impressão tem hash dos dados de origem, não dos bytes finais. Consultar Histórico de exportações fiscais para referência de preparação e recuperar comprovativo disponível. Hash não é assinatura oficial nem prova de submissão.
6. Conservar ficheiros originais e comprovativos em arquivo independente; depois de aprovação e geração de formato oficialmente aceite, o responsável submete pelos canais autorizados e guarda comprovativo de recepção. Não confundir geração com entrega.
Referência: OCAM, comunicação electrónica de dados de facturação, 27/06/2025 — https://ocam.org.mz/2025/06/ocam-e-at-debatem-implementacao-do-aviso-n-o-40-at-dgi-2025-sobre-comunicacao-eletronica-de-dados-de-faturacao/ . A aplicação não substitui consulta das normas em vigor.

## 12. Conferência diária, fecho mensal, arquivo e avaliação AT

DIARIAMENTE — caixa e responsável:
[ ] Confirmar empresa, filial, operador e sessão.
[ ] Conferir vendas, pagamentos reais, devoluções e movimentos de caixa; investigar duplicações, diferenças e pedidos pendentes.
[ ] Conferir expedição/recepção e entradas/saídas de stock. Sincronizar pendências antes de fechar caixa.
[ ] Conservar comprovativos e motivos de regularização; consultar histórico de vendas e caixa.
MENSALMENTE — proprietário e contabilista:
[ ] Conferir sequência documental e referências originais nos documentos autorizados; investigar lacunas, não preenchê-las artificialmente.
[ ] Conciliar compras, despesas, clientes, fornecedores, caixa/bancos, inventário e lançamentos; rever pendências e IVA dedutível.
[ ] Conferir diário, razão, balancete e mapas fiscais; validar totais e âmbito de empresa/período.
[ ] Rever apuramento e créditos anteriores, submeter declaração pelos meios legais aplicáveis, quando autorizado; arquivar comprovativos oficiais separados dos relatórios internos.
[ ] Verificar integridade da auditoria; guardar checkpoint e comprovativos de exportação fora da base. A retenção documental deve ser confirmada legalmente, não se limitar à política técnica de backup.
ANTES DA HOMOLOGAÇÃO — Ubuntu Service:
[ ] Confirmar versão realmente publicada, manifesto, migrações e testes integrados em ambiente autorizado.
[ ] Obter especificações AT e validar ficheiros, assinatura/certificação, modelo transitório e requisitos legais.
[ ] Demonstrar permissões entre empresas, recuperação de backups externos, numeração e integridade, e resolver pendências.
[ ] Obter aprovação formal da AT e autorização interna documentada antes de activar emissão fiscal; não alterar o bloqueio através deste manual.
Em incidente: suspender fluxo afectado, guardar referência e evidências, informar responsável e suporte. Não apagar histórico, não usar credenciais privilegiadas no cliente, não restaurar ambiente activo sem autorização. Registar decisão, responsável, data e evidência da resolução.
