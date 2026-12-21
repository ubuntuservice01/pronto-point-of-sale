-- Manual global: capítulos editáveis, revisões imutáveis e publicação independente.
create table pronto_private.software_manual_revisions(
 revision bigint generated always as identity primary key,
 chapter_key text not null check(chapter_key ~ '^[a-z][a-z0-9_]{1,39}$'),
 position integer not null check(position between 1 and 100),
 state text not null check(state in ('draft','published')),
 title text not null check(length(btrim(title)) between 3 and 200),
 audience text not null check(length(btrim(audience)) between 3 and 200),
 body text not null check(length(btrim(body)) between 20 and 30000),
 changed_by uuid,
 created_at timestamptz not null default clock_timestamp()
);
create index software_manual_chapter_revision on pronto_private.software_manual_revisions(chapter_key,revision desc);
alter table pronto_private.software_manual_revisions enable row level security;
revoke all on pronto_private.software_manual_revisions from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.software_manual_revisions_revision_seq from public,anon,authenticated,service_role;
create trigger software_manual_immutable before update or delete on pronto_private.software_manual_revisions for each row execute function pronto_private.guard_gl_posted();
create trigger software_manual_no_truncate before truncate on pronto_private.software_manual_revisions for each statement execute function pronto_private.guard_gl_posted();
insert into pronto_private.software_manual_revisions(chapter_key,position,state,title,audience,body) values
('inicio',1,'published','Primeiros passos e acesso','Todos os utilizadores','1. Entre com o e-mail ou número de telemóvel registado e a palavra-passe. Se recebeu credenciais temporárias, siga a alteração solicitada.
2. Configure ou introduza o PIN pessoal de cinco dígitos. Nunca partilhe a palavra-passe, PIN ou códigos de recuperação.
3. Seleccione o negócio e, quando disponível, a filial onde vai trabalhar. Os menus dependem do perfil e dos módulos activos.
4. Para recuperação de acesso, use «Esqueceu-se da palavra-passe?» no ecrã de entrada. Para recuperar o PIN, utilize a opção do ecrã bloqueado.
5. Proprietários sem negócio podem usar o registo de negócio e o período de teste disponível. Colaboradores devem entrar com a conta que lhes foi atribuída, sem criar outro negócio.
6. No ecrã de entrada, use «Conhecer o sistema» para praticar sem conta. «Consultar planos» apresenta o Básico para dois terminais e o Comercial para cinco.
7. Depois de entrar, abra «Treinamento» no menu ou no Suporte. Escolha um exercício e consulte «Como fazer no Pronto POS». A simulação não regista vendas, movimentos de stock ou documentos fiscais. O servidor guarda o progresso por utilizador e empresa e confirma o percurso e a avaliação antes de disponibilizar o certificado.
8. Se a ligação falhar, use «Tentar novamente» antes de sair. As respostas por guardar ficam disponíveis enquanto a simulação estiver aberta. O proprietário pode abrir «Progresso da equipa».
Se o acesso estiver suspenso ou fora de horário, contacte o responsável. Não utilize credenciais de outra pessoa.'),
('empresa',2,'published','Empresa, filiais e colaboradores','Proprietário / gerente autorizado','1. Em «Definições → Filiais», organize balcões, armazéns e respectivas localizações; indique o armazém principal quando aplicável.
2. Em «Colaboradores» ou «Equipa e acessos», crie a conta, escolha o perfil, atribua as filiais e configure as restrições de acesso.
3. Entregue credenciais em privado. O colaborador deve alterar as credenciais temporárias quando solicitado e configurar o PIN.
4. Confirme o estado da conta e o horário se um colaborador não conseguir entrar.
5. Em «Definições → Módulos do negócio», active as funções do estabelecimento. Em «Ecrã inicial e atalhos», escolha os atalhos por perfil.
Perfis: proprietário administra a própria empresa; gerente supervisiona operações autorizadas; caixa/vendedor regista vendas e caixa; stock gere mercadoria; financeiro consulta e regista operações autorizadas; cozinha e atendimento de mesas têm espaços próprios. As permissões do servidor prevalecem sobre a visibilidade dos menus.'),
('caixa',3,'published','Caixa e passagem de turno','Proprietário, gerente e caixa autorizados','ABERTURA
1. Seleccione a filial e abra «Caixa». Escolha «Abrir caixa», identifique o terminal e declare o fundo inicial em MT (incluindo zero se aplicável).
2. Confirme antes de vender quando a abertura é obrigatória.
MOVIMENTOS
3. Em «Reforço / retirada», escolha a operação, valor e motivo. Registe apenas dinheiro efectivamente movimentado.
FECHO
4. Solicite o fecho da sessão correcta. Sincronize movimentos pendentes antes do encerramento.
5. Conte o dinheiro físico e confirme a contagem. No fecho cego, o valor esperado permanece oculto antes da contagem. Registe a diferença e observação quando solicitada.
PASSAGEM DE TURNO
6. Em «Caixa → Passagem de turno», escolha a sessão encerrada e conte os produtos configurados. Registe a entrega. O próximo operador confirma a recepção com a própria conta e assinala divergências.
Não use o fecho de caixa para apagar vendas ou corrigir valores sem justificação.'),
('vendas',4,'published','Vendas, pagamentos e recibos','Proprietário, gerente e caixa autorizados','1. Confirme a filial e a sessão de caixa. Na loja, «Vender» abre o catálogo e o carrinho em ecrã dedicado. Escolha a categoria, pesquise o produto ou leia o código de barras. Na restauração, consulte o capítulo 11.
2. Confira quantidades, preço, desconto permitido e total no carrinho. Para apresentar um orçamento sem cobrar, escolha «Cotação». Para receber o pagamento, toque em «Pagar».
3. Escolha o meio de pagamento. Em dinheiro, indique o montante recebido e confira o troco. Em M-Pesa, e-Mola ou outro meio digital, confirme o recebimento efectivo antes de registar. O registo do operador não comprova confirmação automática do prestador.
4. Para pagamento repartido, confirme que as parcelas perfazem o total. Conclua a venda uma única vez e aguarde a resposta.
5. Confira a referência e o troco no ecrã de confirmação. Enquanto o recibo é preparado, pode iniciar uma nova venda. Para uma segunda via, abra «Vendas recentes» e seleccione a referência original.
6. Para interromper o atendimento, use «Pôr em espera» e retome em «Vendas em espera». Se falhar a resposta, consulte «Vendas recentes» e use «Repetir o mesmo pedido» quando disponível. Não volte a cobrar sem verificar.
O comprovativo comercial identifica a venda. O proprietário consulta a factura no histórico em «Fiscal e IVA».'),
('clientes',5,'published','Clientes, vendas a crédito e cobranças','Proprietário, gerente, caixa e financeiro autorizados','1. Identifique o cliente e confirme os seus dados em «Clientes».
2. Na venda, seleccione «Vender a crédito», indique o cliente e a data de vencimento quando solicitada. O sistema verifica as restrições e limite de crédito configurados.
3. Consulte «Gestão de dívidas», identifique a dívida e confirme o saldo antes da cobrança.
4. Registe apenas o pagamento efectivamente recebido, com o meio e referência correctos. Confira o saldo restante.
5. Se existir erro ou duplicação, não crie um pagamento fictício para compensar. Comunique ao responsável e utilize a regularização autorizada.
A cobrança de dívida não constitui uma nova venda. O recibo fiscal RC, quando autorizado, liquida uma factura anterior sem duplicar o IVA.'),
('produtos',6,'published','Produtos, lotes e inventário','Proprietário, gerente e stock autorizados','1. Em «Produtos e stock», cadastre nome, unidade, categoria, preço, código/código de barras e fotografia quando exigida.
2. Verifique a filial e o tratamento fiscal aplicável. Se introduzir preço sem IVA pela opção prevista, confira o preço final calculado pelo servidor.
3. Utilize «Receber stock» para registar mercadoria efectivamente recebida, quantidade, lote e validade quando aplicável.
4. Em «Inventário» ou «Conferência física», compare quantidade do sistema e quantidade física; identifique o motivo de diferenças e submeta a correcção permitida.
5. Consulte «Alertas» para stock abaixo do mínimo ou lotes a vencer/vencidos; utilize «Lista de compras» para planeamento.
6. Não altere o stock de outra filial através de cadastro ou ajuste local. Use transferências para movimentação entre localizações.'),
('transferencias',7,'published','Transferências, reposição, perdas e ofertas','Perfis autorizados de stock e operações','TRANSFERÊNCIA
1. Escolha a origem e abra «Transferências». Indique o destino, produtos, quantidades e motivo. Confirme a expedição.
2. O stock sai da origem na expedição. No destino, abra o movimento em trânsito ou o aviso no sininho, confira o recebido e escolha «Confirmar recepção». Só depois se regista a entrada no destino.
REPOSIÇÃO
3. No balcão, abra «Reposição de stock», escolha armazém, produtos e quantidades; envie o pedido.
4. O responsável na origem confere e aprova/expede, ou recusa com motivo. O destino confirma a recepção em «Transferências».
PERDAS E OFERTAS
5. Abra «Perdas e ofertas», seleccione produto, quantidade e motivo. O responsável pode rever a ocorrência; confira o estado antes de repetir.
Não confunda pedido aprovado com mercadoria recebida. A expedição e recepção são operações distintas.'),
('compras',8,'published','Fornecedores, compras e pagamentos','Proprietário, gerente, stock e financeiro conforme permissões','1. Em «Fornecedores», registe a entidade e confirme os dados disponíveis.
2. Em «Compras», escolha a filial e fornecedor; registe artigos, quantidades, custos e lotes/validade, quando aplicável.
3. Confira o documento do fornecedor e os valores da compra. Quando houver pretensão de IVA dedutível, registe os elementos exigidos pela configuração fiscal, incluindo NUIT e referência documental.
4. Registe o pagamento efectuado pelo meio correcto, verificando o saldo a pagar. Não repita o pagamento por falha de rede sem conferir o registo.
5. Para conferência, consulte compras, stock e relatórios disponíveis. A dedução fiscal depende de requisitos legais e reconciliação contabilística; não decorre automaticamente do cadastro da compra.'),
('despesas',9,'published','Despesas e controlo financeiro','Proprietário, gerente e financeiro autorizados','1. Abra «Despesas» e introduza descrição, categoria, valor e meio de pagamento.
2. Confira a filial, sessão de caixa e referência quando aplicáveis. Registe informação do documento de suporte e IVA quando exigido.
3. Confirme apenas uma despesa efectivamente realizada. Para despesas recorrentes, utilize a configuração disponível e confira as ocorrências geradas.
4. Se uma despesa tiver de ser anulada, use a operação de reversão autorizada, com justificação; preserve o histórico.
5. Consulte relatórios por período e reconcilie caixa, pagamentos e despesas. Para fins fiscais, o contabilista deve confirmar a dedutibilidade dos valores.'),
('devolucoes',10,'published','Devoluções e regularizações','Proprietário e gerente autorizados','1. Em «Devoluções», localize a venda original; confira a referência, artigos e quantidades ainda devolvíveis.
2. Seleccione a quantidade devolvida, estado do artigo e meio de reembolso. Indique motivo quando solicitado.
3. Confirme se a mercadoria pode regressar ao stock. Se o reembolso for digital, confirme o pagamento efectivo antes de o registar.
4. Verifique o resultado no histórico e o efeito nos saldos e inventário.
5. Não elimine a venda original. Quando a emissão fiscal estiver autorizada, a regularização por NC ou ND exige referência ao documento original e motivo. A nota fiscal e a devolução operacional são processos distintos que devem ser reconciliados.'),
('restaurante',11,'published','Mesas, comandas, cozinha e balcão','Atendimento de mesas, cozinha, caixa e responsáveis autorizados','ATENDIMENTO
1. Abra «Mesas e pedidos» ou entre no perfil «Atendimento de mesas». Escolha a mesa, abra o atendimento e adicione artigos. Marque os pratos para envio à cozinha; registe observações.
2. Acrescente novos pedidos à mesa aberta. Acompanhe os estados dos itens.
COZINHA E BALCÃO
3. Na fila da cozinha, escolha «Começar preparação» para iniciar o cronómetro e «Marcar como pronto» ao terminar. Consulte «Pedidos de hoje».
4. Em «Pedidos do balcão», confirme as entregas efectivas. Para cancelamentos, use o fluxo de pedido, motivo e aprovação quando aplicável; não apague itens entregues.
PAGAMENTO
5. No atendimento, escolha «Pedir conta». O caixa localiza a mesa que aguarda pagamento, selecciona «Cobrar mesa» e confirma os valores e meio de pagamento.
6. Imprima o comprovativo ou consulte a venda em «Vendas recentes». Verifique se a mesa foi encerrada.
O perfil de atendimento não deve substituir o caixa; a cozinha não deve efectuar cobranças.'),
('farmacia',12,'published','Farmácia, receitas e rastreabilidade','Profissionais e operadores autorizados de farmácia','1. Confirme o tipo de negócio e os módulos de farmácia activos. Registe produtos e lotes com os elementos disponíveis.
2. Em «Receitas médicas», encaminhe as vendas que necessitam validação para profissional habilitado e aprovado.
3. Aguarde a decisão e conserve a referência original se a venda ficar pendente. Não contorne a validação nem repita a venda.
4. Em «Rastreabilidade», consulte lotes, movimentos e informação disponível segundo as permissões.
5. Verifique alertas de validade e bloqueios de lote antes da disponibilização de mercadoria.
A plataforma não substitui a avaliação do profissional habilitado nem os requisitos legais próprios da actividade farmacêutica.'),
('relatorios',13,'published','Relatórios, notificações e painel de operações','Perfis autorizados','1. Abra «Relatórios», escolha o período e âmbito permitido (empresa ou filial conforme o relatório). Confira os resultados antes de exportar.
2. O «Painel de operações» permite aos responsáveis consultar pendências e históricos, com filtros por filial, tipo e período.
3. O sininho mostra alertas associados à filial e ao perfil, como stock, validade, transferências, reposições, fecho de caixa e passagem de turno. Abra o aviso para consultar o movimento correspondente.
4. Em «Auditoria», o proprietário consulta alterações abrangidas, operador, data e referência. Use «Verificar integridade agora» para conferir a cadeia de auditoria; guarde o comprovativo separadamente.
5. Não utilize um relatório parcial ou desactualizado como prova de saldos definitivos. Confira filtros, pendências e reconciliação.'),
('impressao',14,'published','Personalização e impressão','Proprietário e operadores de impressão autorizados','1. Em «Definições → Personalização», configure nome, NUIT, endereço, contactos e logótipo. Confirme os dados antes de guardar.
2. Em «Talões e impressão», seleccione a largura de 58 ou 80 mm e o modelo, incluindo «Supermercado» quando adequado. Ajuste o logótipo e o rodapé ao equipamento.
3. Na aplicação Windows, quando disponível, escolha a impressora térmica instalada e guarde a configuração no computador. Faça uma impressão de teste. No navegador, a impressão utiliza a janela do sistema.
4. Se o talão estiver cortado, confira o formato (por exemplo, 80 mm), alinhamento, driver e preferências da fila da impressora.
5. Depois de vender, use «Imprimir recibo» ou reimprima a mesma operação em «Vendas recentes».
6. Em «Suporte», abra «Sobre o Pronto POS» ou um dos manuais para imprimir em A4. Em «Autoridade Tributária», a área «Documentos» disponibiliza os PDFs e o dossier completo.
Ao reimprimir, confira a referência original. A reimpressão conserva o número do documento e não cria outra venda.'),
('fiscal',15,'published','Fiscalidade, facturação e IVA','Proprietário / contabilista responsável','Consulte o estado da emissão fiscal da empresa em «Definições → Fiscal e IVA». A emissão requer autorização para a empresa e uma série activa para o tipo de documento.
1. Em «Definições → Fiscal e IVA», confirme enquadramento fiscal, data de vigência, taxa padrão e regras por categoria/produto com o contabilista.
2. Confira os dados do emitente e do adquirente, o NUIT, o endereço e as linhas do documento. Seleccione a série do exercício. O servidor atribui o número.
3. FT corresponde à factura; FR à factura-recibo; RC à liquidação de factura anterior; NC e ND à regularização com referência original e motivo. O servidor valida valores e referências e conserva os dados do documento emitido.
4. Consulte mapas mensais, IVA liquidado e dedutível, notas de regularização e pendências de lançamento. O apuramento exclui RC de nova liquidação. O fecho exige autorização, reconciliação e períodos consistentes.
5. Utilize o XML de referência para conferir os dados internos. Para comunicar à AT, siga o formato e o canal indicados para a empresa. O XML de referência não é um ficheiro oficial SAF-T (Moz).'),
('contabilidade',16,'published','Contabilidade, balancete e exportações','Proprietário / contabilista responsável','1. Na área fiscal, consulte o plano de contas PGC-PE de referência e configure as contas de movimentação com o contabilista. A contabilização efectiva permanece condicionada à autorização privilegiada.
2. Consulte diário, razão geral e balancete por período e, quando aplicável, filial e conta. Confira débitos, créditos, saldos iniciais e finais; não considere ausência de movimentos como prova de inexistência de obrigações.
3. Consulte registos de facturas, notas e recibos, mapas de vendas e entradas e apuramento de IVA. Reveja pendências e divergências.
4. Exporte nos formatos disponibilizados por cada relatório (PDF, Excel, CSV). Para dados internos mensais, utilize JSON ou XML de referência quando aplicável. Não force exportações bloqueadas por inconsistência ou volume.
5. Guarde o comprovativo de integridade com o ficheiro, preferencialmente em arquivo independente. Use «Validação de integridade dos ficheiros» para verificar os bytes do original. O hash do PDF de impressão identifica os dados de origem, não os bytes finais.
6. Consulte o «Histórico de exportações fiscais» para recuperar a referência e comprovativo de preparações anteriores. O histórico não prova entrega à AT. O SHA-256 não é assinatura digital oficial.'),
('offline',17,'published','Ligação interrompida, incidentes e suporte','Todos os utilizadores','1. Se perder a Internet antes de confirmar a venda, preserve o carrinho como rascunho protegido quando a função estiver disponível. Guarde a frase de recuperação em privado.
2. Se a confirmação se perder após o envio, consulte «Vendas recentes» antes de repetir o mesmo pedido. Nunca cobre de novo sem conferir.
3. Sincronize os movimentos de caixa pendentes antes do fecho. O funcionamento offline limita-se às funções suportadas e validadas. Não autoriza emissão fiscal oficial.
4. Em caso de acesso bloqueado, verifique a conta, a ligação, a filial e o horário junto do responsável.
5. Em «Suporte», escolha o chat, um dos contactos ou o manual. Pode ainda consultar «Treinamento» para simular operações. Informe módulo, hora, referência e mensagem de erro sem enviar senhas, PIN, códigos, tokens ou dados desnecessários de clientes.
6. Não altere directamente a base de dados nem restaure dados por conta própria. Em incidente grave, interrompa a operação afectada, preserve as evidências e contacte o responsável.'),
('tecnico',18,'published','Manual técnico — arquitectura e segurança','Equipa técnica e administração','1. A aplicação web e a PWA utilizam autenticação Supabase, funções de API e PostgreSQL. O ambiente local de demonstração utiliza dados separados dos registos comerciais.
2. Os registos são associados a business_id e, quando aplicável, filial. O servidor valida vínculo activo, perfil, disponibilidade do negócio e âmbito de filial. Políticas RLS e chaves compostas reforçam o isolamento. Os depósitos de ficheiros são privados. Não distribua credenciais privilegiadas ao cliente.
3. A auditoria transaccional regista operações abrangidas com utilizador, instante, entidade, referência e campos autorizados. Os selos SHA-256 são encadeados por empresa. Preserve comprovativos externos; o mecanismo não impede a reescrita integral por administrador privilegiado.
4. A facturação usa séries, unicidade, idempotência, snapshots e documentos imutáveis. O lançamento contabilístico usa partidas dobradas; os registos fiscais e contabilísticos efectivos dependem de autorização privilegiada.
5. Para alterações de esquema, reveja migrações, permissões, compatibilidade, transacções e validação. Execute testes de acesso entre duas empresas fictícias, por perfil, filial e estado de sessão. Não simule a identidade de clientes reais.
6. Consulte a memória descritiva para identificar os módulos e os controlos técnicos. Mantenha as chaves, as credenciais, os dados pessoais e os procedimentos de acesso privilegiado fora da documentação de consulta geral.'),
('continuidade',19,'published','Manual técnico — versões, backups e recuperação','Equipa técnica e Super Admin','VERSÕES
1. Registe alterações no histórico e atribua versão à entrega formal. Execute verificações de código, testes, compilação e verificação do manifesto. Registe a revisão Git, data, identificador e SHA-256 da distribuição.
2. O rodapé do Suporte indica a versão comercial. Para identificar a compilação, abra «Suporte» > «Sobre o Pronto POS» > «Informações técnicas». Confira a compatibilidade das alterações da base de dados. Guarde os ficheiros da versão e o respectivo manifesto em arquivo controlado.
BACKUP E RECUPERAÇÃO
3. Confira a última execução da cópia de segurança, o inventário, a cifragem e o arquivo independente da base de dados e dos ficheiros. Registe a data e o resultado de cada teste de recuperação.
4. Em recuperação, utilize ambiente novo e isolado, valide contagens, integridade, auditoria, permissões e fluxos fictícios. Preserve chaves em local independente. Nunca restaure automaticamente sobre o ambiente activo.
5. O objectivo proposto é RPO até 24 horas e RTO de quatro horas, condicionado a testes. A retenção deve respeitar as obrigações legais.
6. Em incidente, preserve logs e checkpoints, identifique o ponto de recuperação e obtenha autorização antes da retoma. Não duplique numeração fiscal.
Guarde o relatório de recuperação com a versão utilizada, a data do ensaio, as verificações realizadas e as medidas correctivas.'),
('administracao',20,'published','Super Admin e publicação de documentação','Super Administrador','1. No painel Ubuntu, use as áreas de comerciantes, utilizadores, licenças, planos, auditoria e segurança de acordo com a autorização administrativa.
2. Em «Documentação», consulte e edite a memória descritiva e os capítulos deste manual. Escolha o capítulo, actualize título, público-alvo e conteúdo e guarde como rascunho.
3. Reveja o texto antes de seleccionar «Publicar». A versão publicada torna-se visível aos utilizadores autenticados. O rascunho não substitui a publicação anterior.
4. As revisões registam autor e instante. Em conflito com outra sessão, copie a sua edição e actualize antes de reaplicar; não sobreponha alterações sem revisão.
5. Preserve a confidencialidade das credenciais e dos dados dos clientes. O registo de versões e a publicação de documentação são independentes da emissão fiscal por empresa.');

create function pronto_private.software_manual_read(p_admin boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'auth_required' using errcode='42501';end if;
 if p_admin is null or (p_admin and not pronto_private.is_ubuntu_super_admin()) then raise exception 'admin_required' using errcode='42501';end if;
 with published as (
  select chapter_key,max(revision) as published_revision from pronto_private.software_manual_revisions where state='published' group by chapter_key
 ), chosen as (
  select distinct on(chapter_key) * from pronto_private.software_manual_revisions where p_admin or state='published' order by chapter_key,revision desc
 )
 select coalesce(jsonb_agg(jsonb_build_object('chapter_key',c.chapter_key,'position',c.position,'revision',c.revision,'state',c.state,'title',c.title,'audience',c.audience,'body',c.body,'created_at',c.created_at,'published_revision',p.published_revision) order by c.position,c.chapter_key),'[]'::jsonb) into result
 from chosen c join published p using(chapter_key);
 return result;
end $$;
create function pronto_private.software_manual_save(p_chapter text,p_expected bigint,p_title text,p_audience text,p_body text,p_publish boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare oldrow pronto_private.software_manual_revisions%rowtype; newrow pronto_private.software_manual_revisions%rowtype; pub bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 if p_chapter is null or p_chapter !~ '^[a-z][a-z0-9_]{1,39}$' or p_expected is null or p_publish is null or p_title is null or p_audience is null or p_body is null or length(btrim(p_title)) not between 3 and 200 or length(btrim(p_audience)) not between 3 and 200 or length(btrim(p_body)) not between 20 and 30000 then raise exception 'manual_invalid';end if;
 perform pg_advisory_xact_lock(915042602);
 select * into oldrow from pronto_private.software_manual_revisions where chapter_key=p_chapter order by revision desc limit 1;
 if not found then raise exception 'manual_chapter_missing';end if;
 if oldrow.revision is distinct from p_expected then raise exception 'manual_revision_conflict' using errcode='40001';end if;
 insert into pronto_private.software_manual_revisions(chapter_key,position,state,title,audience,body,changed_by) values(p_chapter,oldrow.position,case when p_publish then 'published' else 'draft' end,btrim(p_title),btrim(p_audience),p_body,auth.uid()) returning * into newrow;
 select max(revision) into pub from pronto_private.software_manual_revisions where chapter_key=p_chapter and state='published';
 return jsonb_build_object('chapter_key',newrow.chapter_key,'position',newrow.position,'revision',newrow.revision,'state',newrow.state,'title',newrow.title,'audience',newrow.audience,'body',newrow.body,'created_at',newrow.created_at,'published_revision',pub);
end $$;
revoke all on function pronto_private.software_manual_read(boolean),pronto_private.software_manual_save(text,bigint,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.software_manual_read(boolean),pronto_private.software_manual_save(text,bigint,text,text,text,boolean) to authenticated;
create function public.pronto_software_manual_read(p_admin boolean default false) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.software_manual_read(p_admin)$$;
create function public.pronto_software_manual_save(p_chapter text,p_expected bigint,p_title text,p_audience text,p_body text,p_publish boolean) returns jsonb language sql security invoker set search_path='' as $$select pronto_private.software_manual_save(p_chapter,p_expected,p_title,p_audience,p_body,p_publish)$$;
revoke all on function public.pronto_software_manual_read(boolean),public.pronto_software_manual_save(text,bigint,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pronto_software_manual_read(boolean),public.pronto_software_manual_save(text,bigint,text,text,text,boolean) to authenticated;
