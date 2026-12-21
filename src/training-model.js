// The simulator only deals in fictional items, quantities and whole meticais.
// No commercial API, store data, customer identifiers or payment providers.
export const sectors={general:'Loja',restaurant:'Restaurante e bar',pharmacy:'Farmácia'};
export const roles={owner:'Proprietário',manager:'Gerente',cashier:'Caixa / Vendedor',stock:'Stock',finance:'Financeiro',comanda:'Atendimento de mesas',kitchen:'Cozinha'};
export function trainingSector(value){
 return value==='pharmacy'||value==='restaurant'?value:'general';
}

const choose=(prompt,options,answer,hint,rows=[])=>({kind:'choice',prompt,options,answer,hint,rows});
const enter=(prompt,label,answer,hint,rows=[],unit='MT')=>({kind:'number',prompt,label,answer:String(answer),hint,rows,unit});
const basket=(prompt,items,amounts,hint)=>({kind:'basket',prompt,items,answer:amounts.join(','),hint});
const lesson=(title,summary,icon,steps)=>({title,summary,icon,steps});
const exam=steps=>lesson('Avaliação prática','Resolva um novo caso sem seguir o guia.','audit',steps);
const drinks=[['Água 500 ml',25],['Coca-Cola 330 ml',50],['Pão',10]];
const payment=[['cash','Dinheiro'],['mpesa','M-Pesa'],['emola','e-Mola']];
const saleRows=[['Água 500 ml','25 MT'],['Coca-Cola 330 ml','50 MT'],['Total','75 MT']];

export const lessons={
 start:lesson('Primeiros passos','Escolha a filial certa e encontre as áreas de trabalho.','home',[
  choose('Vai trabalhar na filial Mercado. Qual deve seleccionar antes de começar?',
   [['central','Central'],['market','Mercado'],['station','Estação']],'market','Confira o nome da filial no topo do ecrã. O turno de hoje é no Mercado.'),
  choose('Precisa de consultar as instruções do Pronto POS. Onde encontra os manuais?',
   [['profile','Perfil'],['support','Suporte'],['branch','Filial']],'support','Abra Suporte e consulte Manuais e informações.'),
  choose('Vai afastar-se do terminal por alguns minutos. Como protege a sessão?',
   [['leave','Deixar o ecrã aberto'],['share','Partilhar o PIN'],['lock','Bloquear o ecrã']],'lock','Use Bloquear e mantenha o seu PIN em segredo.')
 ]),
 sale:lesson('Registar uma venda','Adicione produtos, receba o pagamento e calcule o troco.','sell',[
  basket('O cliente pediu uma Coca-Cola e uma água. Adicione os dois artigos à venda.',drinks,[1,1,0],'Use + ou − até ter uma água e uma Coca-Cola. Retire os artigos a mais.'),
  choose('O cliente entregou uma nota de 100 MT. Escolha o meio de pagamento.',payment,'cash','Para notas e moedas, escolha Dinheiro.',saleRows),
  enter('Que valor recebeu do cliente?','Valor recebido',100,'Registe o valor da nota que recebeu, antes de dar o troco.',[...saleRows,['Nota entregue','100 MT']]),
  enter('Quanto deve devolver ao cliente?','Troco a entregar',25,'Subtraia os 75 MT da venda aos 100 MT recebidos.',[['Total','75 MT'],['Recebido','100 MT']])
 ]),
 cash:lesson('Abertura e fecho de caixa','Conte o fundo, confira o numerário e passe o turno.','cash',[
  enter('Conte as notas para abrir o caixa.','Fundo de abertura',500,'Some as três notas do fundo inicial.',[['2 notas de 200 MT','400 MT'],['1 nota de 100 MT','100 MT']]),
  enter('Não houve retiradas nem entradas adicionais. Quanto dinheiro espera encontrar no caixa?','Numerário no fecho',850,'Junte ao fundo apenas as vendas em dinheiro. O M-Pesa não entra na gaveta.',[['Fundo de abertura','500 MT'],['Vendas em dinheiro','350 MT'],['Vendas por M-Pesa','200 MT']]),
  choose('A conferência terminou e outro operador vai assumir o caixa. Que opção deve usar?',
   [['handover','Passagem de turno'],['expense','Registar despesa'],['pin','Alterar o PIN']],'handover','Use a passagem de turno para registar a troca de operador.')
 ]),
 products:lesson('Produtos e preços','Registe um artigo, a unidade e o preço de venda.','products',[
  choose('Vai vender água em garrafas individuais. Escolha a unidade de venda.',
   [['box','Caixa'],['kg','Quilograma'],['un','Unidade']],'un','Cada garrafa é vendida à unidade.',[['Produto','Água 500 ml'],['Referência','AG-500']]),
  enter('Preencha o preço que o cliente vai pagar por garrafa.','Preço de venda',25,'O custo é o que a loja pagou. Use o preço indicado na etiqueta.',[['Custo por unidade','18 MT'],['Preço na etiqueta','25 MT']]),
  enter('Recebeu 3 caixas com 12 garrafas cada. Registe a entrada em unidades.','Quantidade de garrafas',36,'Multiplique o número de caixas pelas garrafas em cada caixa.',[],'un.')
 ]),
 credit:lesson('Clientes e vendas a crédito','Associe uma dívida ao cliente e registe um pagamento parcial.','customers',[
  choose('A Celina quer pagar mais tarde. A venda a crédito está autorizada. Seleccione o cliente.',
   [['walkin','Cliente ocasional'],['celina','Celina Mussa'],['celso','Celso Mate']],'celina','Associe a venda à ficha da Celina para guardar a dívida no cliente certo.'),
  choose('Escolha como registar esta venda de 300 MT, ainda sem pagamento.',
   [['paid','Dinheiro'],['credit','Vender a crédito'],['mpesa','M-Pesa']],'credit','Uma venda por pagar deve ficar associada à dívida da cliente.'),
  enter('Depois de registar o pagamento parcial, quanto fica por receber?','Saldo em dívida',180,'Retire apenas o valor que a cliente já pagou.',[['Dívida de Celina Mussa','300 MT'],['Pagamento recebido','120 MT']])
 ]),
 inventory:lesson('Inventário e transferências','Confira a contagem física e mova stock entre filiais.','inventory',[
  enter('Contou 23 pacotes de arroz na prateleira. Registe a quantidade física.','Quantidade contada',23,'Registe o que contou, mesmo quando difere da quantidade no sistema.',[['Stock no sistema','25 un.'],['Contagem física','23 un.']], 'un.'),
  choose('A diferença foi conferida. A filial Estação pediu 4 pacotes à filial Mercado. Escolha o movimento correcto.',
   [['loss','Registar uma perda'],['in','Transferir da Estação para o Mercado'],['out','Transferir do Mercado para a Estação']],'out','O Mercado é a origem. A Estação é o destino.'),
  enter('A transferência foi concluída. Quantos pacotes ficaram no Mercado?','Stock na origem',19,'Retire os 4 pacotes enviados das 23 unidades conferidas.',[['Antes da saída','23 un.'],['Quantidade enviada','4 un.']], 'un.')
 ]),
 fiscal:lesson('Documentos fiscais','Distinga factura, recibo e nota de crédito em exemplos simulados.','tax_authority',[
  choose('O cliente pretende a factura dos artigos adquiridos. Seleccione o documento.',
   [['rc','Recibo'],['ft','Factura'],['nc','Nota de crédito']],'ft','Escolha Factura para identificar os artigos facturados e os respectivos valores.'),
  choose('A factura já existe e o cliente acaba de pagar. Qual é o comprovativo do recebimento?',
   [['rc','Recibo'],['ft','Nova factura'],['quote','Cotação']],'rc','O recibo comprova o pagamento recebido.',[['Factura de exemplo','300 MT'],['Valor recebido','300 MT']]),
  choose('Uma devolução foi aceite. Que documento permite reduzir o valor da factura original neste exercício?',
   [['delete','Apagar a factura'],['nc','Nota de crédito'],['nd','Nota de débito']],'nc','Associe a nota de crédito à factura original. Preserve o documento emitido.')
 ]),
 reports:lesson('Relatórios','Leia as vendas por meio de pagamento e confira as despesas.','reports',[
  enter('Qual foi o total das vendas registadas hoje?','Vendas de hoje',1250,'Some as vendas dos dois meios de pagamento. As despesas são apresentadas à parte.',[['Dinheiro','800 MT'],['M-Pesa','450 MT'],['Despesas','150 MT']]),
  enter('Restaram quantos meticais das vendas em dinheiro depois de pagar o transporte?','Dinheiro restante',650,'Subtraia o transporte ao valor recebido em dinheiro.',[['Vendas em dinheiro','800 MT'],['Transporte pago em dinheiro','150 MT']])
 ]),
 tables:lesson('Mesas e pedidos','Abra a mesa, registe o pedido e envie para a cozinha.','restaurant',[
  choose('Os clientes estão na mesa 4. Abra a mesa correcta.',[['t2','Mesa 2'],['t4','Mesa 4'],['t6','Mesa 6']],'t4','Confira o número da mesa antes de lançar o pedido.'),
  basket('A mesa 4 pediu duas refeições e uma água.',[['Refeição do dia',180],['Água',25],['Sumo',60]],[2,1,0],'Adicione duas refeições e uma água. Confira as quantidades.'),
  choose('O cliente confirmou o pedido. O que deve fazer para iniciar a preparação?',
   [['send','Enviar à cozinha'],['remove','Cancelar o pedido'],['close','Fechar a mesa']],'send','Envie o pedido à cozinha e deixe a conta da mesa aberta.')
 ]),
 kitchen:lesson('Cozinha','Acompanhe o pedido desde a fila até à entrega ao balcão.','kitchen',[
  choose('Vai começar a preparar o pedido da mesa 4. Seleccione o estado.',
   [['ready','Marcar como pronto'],['prepare','Começar preparação'],['cancel','Cancelar pedido']],'prepare','Marque o início da preparação. Ainda não está pronto.',[['Mesa 4','2 refeições'],['Estado','Na fila']]),
  choose('As duas refeições estão prontas para sair. Actualize o estado.',
   [['ready','Marcar como pronto'],['waiting','Na fila'],['cancel','Cancelar pedido']],'ready','O balcão precisa de saber que já pode levantar o pedido.')
 ]),
 lots:lesson('Lotes e validades','Confira a validade e dê prioridade ao lote que expira primeiro.','pharmacy',[
  choose('Hoje é 15/03/2026 nesta simulação. Qual é o lote já expirado?',
   [['a','Lote A · 30/06/2026'],['b','Lote B · 28/02/2026'],['c','Lote C · 31/12/2026']],'b','Compare cada validade com 15/03/2026. Separe o lote já expirado.'),
  choose('O lote B foi separado. Dos lotes disponíveis, qual tem prioridade pela regra FEFO?',
   [['c','Lote C · 31/12/2026'],['a','Lote A · 30/06/2026']],'a','Entre os lotes válidos, dê prioridade ao que expira primeiro.')
 ]),
 exam_sale:exam([
  basket('Registe duas águas e três pães.',drinks,[2,0,3],'Confira o pedido e retire qualquer artigo a mais.'),
  enter('O cliente tem um desconto autorizado de 10 MT. Quanto deve cobrar?','Total com desconto',70,'Confira as quantidades e retire o desconto apenas uma vez.',[['2 águas','50 MT'],['3 pães','30 MT'],['Desconto','10 MT']]),
  enter('O cliente entregou 100 MT em dinheiro. Conclua a simulação.','Troco',30,'Use o total já com desconto.',[['Recebido','100 MT']])
 ]),
 exam_stock:exam([
  enter('Há 18 unidades. Entraram 2 caixas de 6 unidades e saíram 5 unidades. Qual é o saldo?','Stock final',25,'Converta as caixas em unidades e confira os movimentos.',[],'un.'),
  choose('Contou menos duas unidades do que o sistema indica. O que deve fazer primeiro?',
   [['sale','Registar uma venda'],['count','Recontar e conferir os movimentos'],['transfer','Transferir duas unidades']],'count','Confirme a diferença antes de registar um movimento.')
 ]),
 exam_reports:exam([
  enter('Qual foi o total recebido por meios digitais?','Recebimentos digitais',950,'Considere apenas as carteiras móveis.',[['M-Pesa','550 MT'],['Dinheiro','650 MT'],['e-Mola','400 MT']]),
  enter('Foram facturados 2.000 MT. Recebeu 1.500 MT. Qual é o saldo pendente?','Por receber',500,'Confira os valores da factura e do recebimento.')
 ]),
 exam_tables:exam([
  basket('A mesa 3 pediu um prato do dia e dois sumos.',[['Prato do dia',150],['Sumo',40],['Água',25]],[1,2,0],'Verifique cada quantidade na comanda.'),
  enter('Qual o total da comanda desta mesa?','Total da mesa',230,'Some os valores dos três artigos.',[['Prato do dia','150 MT'],['Sumo','40 MT cada']])
 ]),
 exam_kitchen:exam([
  choose('O pedido 17 entrou agora. O pedido 16 já está confeccionado. Qual deve marcar como pronto?',
   [['17','Pedido 17'],['both','Os dois'],['16','Pedido 16']],'16','Reveja qual pedido está terminado.'),
  enter('O pedido 17 inclui duas sopas e três pratos do dia. Quantos artigos vai preparar?','Quantidade',5,'Conte todos os artigos do pedido.',[],'un.')
 ])
};

const paths={
 owner:['start','sale','cash','products','credit','inventory','fiscal','reports'],
 manager:['start','sale','cash','products','credit','inventory','fiscal','reports'],
 cashier:['start','sale','cash','credit'],
 stock:['start','products','inventory'],
 finance:['start','credit','fiscal','reports'],
 comanda:['start','tables'],
 kitchen:['start','kitchen']
};
export function trainingPath(role,sector){
 if(!Object.hasOwn(paths,role))return [];
 const list=[...paths[role]];
 if(sector==='restaurant'&&['owner','manager','cashier'].includes(role))list.push('tables','kitchen');
 if(sector==='pharmacy'&&['owner','manager','cashier','stock'].includes(role))list.push('lots');
 list.push(({stock:'exam_stock',finance:'exam_reports',comanda:'exam_tables',kitchen:'exam_kitchen'})[role]||'exam_sale');
 return list;
}

export function answerFor(step,value){
 const text=String(value).trim();
 if(step.kind!=='number')return text;
 if(!/^\d{1,7}([,.]0{1,2})?$/.test(text))return null;
 return String(Number(text.replace(',','.')));
}
export function basketTotal(items,counts){
 return items.reduce((sum,[,price],i)=>sum+price*counts[i],0);
}
