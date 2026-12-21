-- Global product documentation; not a tenant document or fiscal approval.
create table pronto_private.software_memory_revisions(
 revision bigint generated always as identity primary key,
 state text not null check(state in ('draft','published')),
 title text not null check(length(btrim(title)) between 3 and 200),
 body text not null check(length(btrim(body)) between 20 and 100000),
 changed_by uuid,
 created_at timestamptz not null default clock_timestamp()
);
alter table pronto_private.software_memory_revisions enable row level security;
revoke all on pronto_private.software_memory_revisions from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.software_memory_revisions_revision_seq from public,anon,authenticated,service_role;
create trigger software_memory_immutable before update or delete on pronto_private.software_memory_revisions for each row execute function pronto_private.guard_gl_posted();
create trigger software_memory_no_truncate before truncate on pronto_private.software_memory_revisions for each statement execute function pronto_private.guard_gl_posted();
insert into pronto_private.software_memory_revisions(state,title,body) values('published','Memória descritiva',$memory$IDENTIFICAÇÃO
Produto: Pronto POS
Entidade desenvolvedora: Ubuntu Service, Lda.
Documento: MD-PPOS-001
Versão de referência do software: 0.13.1
País: Moçambique

1. Finalidade e âmbito
A Ubuntu Service, Lda. desenvolveu o Pronto POS para registar operações comerciais, controlar mercadorias e acompanhar os recebimentos de cada estabelecimento. Esta memória descreve como se passa de uma venda ao respectivo documento, como se conferem os movimentos de caixa e de stock e que registos permitem reconstituir uma operação.

1.1. Organização da actividade
A empresa identifica as filiais, os balcões e os armazéns. O proprietário escolhe o tipo de estabelecimento, configura os módulos e atribui a cada colaborador um perfil e as filiais em que pode trabalhar. O operador confirma a empresa e a filial antes de iniciar o turno.
Na loja, o catálogo e o carrinho ocupam o ecrã de venda. Na restauração, o atendimento acompanha mesas, pedidos e preparação na cozinha. Na farmácia, a identificação do medicamento, o lote e a validade acompanham o controlo das existências.

1.2. Registos comerciais e fiscais
Uma venda confirmada tem uma referência que permite localizar o pagamento e recuperar o comprovativo. A emissão fiscal tem uma identificação própria. O servidor verifica a autorização da empresa, o perfil do utilizador e a série aplicável antes de atribuir um número.
Esta distinção permite conferir a venda mesmo que o operador precise de imprimir outra via ou que o cliente liquide uma factura mais tarde. A conferência incide sobre o registo de origem e os documentos que lhe estão associados.

2. Arquitectura e funcionamento
O utilizador acede ao Pronto POS pelo navegador ou pela aplicação web progressiva instalada num computador, tablet ou telemóvel. A interface apresenta as opções do perfil activo. Os serviços do servidor verificam cada pedido no contexto da empresa.

Componente — Função
Aplicação web: Apresenta o catálogo, recolhe os dados da operação e mostra a resposta do servidor.
Autenticação e API: Verificam a sessão, a ligação à empresa e as permissões necessárias para executar a operação.
PostgreSQL e Supabase: Conservam as relações entre registos, validam transacções e controlam a numeração e a auditoria.
Armazenamento privado: Mantém imagens, logótipos e ficheiros do processo fiscal sujeitos a permissões de acesso.
Controlo de versões: O Git conserva o histórico do código. A compilação gera a aplicação e o inventário dos ficheiros distribuídos.

2.1. Separação entre empresas
Cada movimento remete para a empresa e, quando aplicável, para a filial. As políticas de segurança ao nível das linhas e as chaves compostas restringem o acesso e as relações entre registos. Por exemplo, uma transferência deve identificar locais de origem e destino pertencentes à mesma empresa.

2.2. Ligação interrompida
Nas operações que admitem trabalho local, o operador pode conservar o carrinho em rascunho. Se perder a resposta após o envio, consulta as vendas recentes e reutiliza a referência do pedido pendente. A emissão fiscal exige ligação ao servidor.

3. Venda, pagamento e caixa
3.1. Abertura e registo da venda
Quando a filial exige abertura de caixa, o operador identifica o terminal e regista o fundo inicial. Em «Vender», pesquisa por nome, referência ou código de barras. Pode usar a câmara do telemóvel ou um leitor compatível. O carrinho mostra os artigos, as quantidades, os preços e os descontos autorizados.
O operador pode guardar uma venda em espera ou preparar uma cotação sem cobrar o cliente. Ao escolher «Pagar», abre o painel de pagamento. O sistema distingue dinheiro, M-Pesa, e-Mola, transferência e pagamento bancário. No pagamento repartido, o operador confere se a soma das parcelas cobre o total.

3.2. Confirmação e comprovativo
Em dinheiro, o operador indica o valor recebido. Numa venda de 75,00 MT paga com 100,00 MT, o troco é de 25,00 MT. Nos pagamentos digitais, o operador verifica o recebimento na conta da loja antes de confirmar a operação.
O ecrã de conclusão apresenta o valor, o troco e a referência. A preparação do recibo decorre em segundo plano. O operador pode iniciar outra venda ou imprimir o recibo. Em «Vendas recentes», a reimpressão recupera a mesma operação.

3.3. Fecho e passagem de turno
A conferência separa o numerário dos recebimentos digitais. O operador conta o dinheiro, verifica os reforços e as retiradas e regista eventuais diferenças. Na passagem de turno, quem entrega e quem recebe confirmam a operação com as respectivas contas.

4. Mercadorias, clientes e estabelecimentos
4.1. Compras e inventário
A ficha do produto reúne a referência, a unidade, o preço, o código de barras e, quando disponível, a fotografia. A recepção de mercadoria associa as quantidades ao local de stock e, quando aplicável, ao lote. As compras permitem acompanhar fornecedores, documentos de origem, valores pagos e saldos em dívida.
A conferência física compara as existências contadas com as registadas. Nas transferências, a expedição reduz o saldo da origem e a recepção confirma a entrada no destino. O histórico distingue transferências, reposições, perdas e ofertas.

4.2. Crédito e devoluções
Na venda a crédito, o operador identifica o cliente e indica o vencimento. Cada cobrança reduz o saldo em dívida. Uma devolução identifica a venda, os artigos e as quantidades. O responsável confere o reembolso, a reposição de stock e a regularização fiscal aplicável.

4.3. Restauração e farmácia
Em restaurantes e bares, o atendimento abre a mesa, regista o pedido e envia os artigos para preparação. A cozinha actualiza o estado do pedido. O pedido de conta e o recebimento são etapas distintas. O sistema também contempla pedidos ao balcão.
Na farmácia, a pesquisa inclui dados dos medicamentos. O controlo por lote permite localizar entradas e saídas, identificar produtos vencidos e dar prioridade aos lotes válidos com prazo mais curto. As operações que exigem conferência de receita seguem o circuito de validação previsto para o profissional habilitado.

5. Emissão e rectificação de documentos
O sistema conserva a ligação entre a operação comercial e o documento fiscal. O enquadramento documental inclui o despacho sobre o processamento informático de facturas publicado pelo Ministério das Finanças de Moçambique (2012).

Tipo documental — Finalidade
FT — Factura: Documenta a venda a crédito e identifica a operação que originou a dívida.
FR — Factura-recibo: Documenta a venda liquidada e o respectivo recebimento.
RC — Recibo: Regista a liquidação de uma factura anterior, sem voltar a liquidar o IVA dessa factura.
NC — Nota de crédito: Reduz o valor do documento de origem. Identifica o motivo e respeita o limite disponível para correcção.
ND — Nota de débito: Aumenta o valor do documento de origem e conserva a referência e o motivo da rectificação.

5.1. Séries e numeração
A empresa identifica a série, o tipo de documento, o exercício e, quando aplicável, a filial. O servidor atribui o número numa transacção e verifica a sua unicidade. A reutilização da mesma chave de pedido impede uma emissão duplicada.

5.2. Dados e conservação do original
O documento conserva os dados das partes, o NUIT e o endereço aplicáveis, a data, o autor, as linhas, os descontos, as bases, as taxas, o imposto e o total. O servidor confere os campos obrigatórios e a soma das linhas. O utilizador não pode editar nem eliminar o documento emitido. A rectificação mantém a ligação ao original.

6. Contabilidade e apuramento do IVA
6.1. Plano de contas e lançamentos
O Pronto POS utiliza como referência o Plano Geral de Contabilidade para as pequenas e demais empresas (PGC-PE), integrado no Sistema de Contabilidade para o Sector Empresarial (Conselho de Ministros de Moçambique, 2009). O contabilista confirma a adequação do plano à empresa. O PGC-NIRF fica fora do âmbito desta versão.
O plano organiza contas e subcontas por empresa. Nos lançamentos por partidas dobradas, o servidor confere as contas movimentáveis e a igualdade entre débitos e créditos. Os montantes são guardados em centavos de metical. Cada lançamento conserva a origem e a data.

Relatório — Conteúdo
Diário contabilístico: Lançamentos do período, com origem, contas, débitos e créditos.
Razão geral: Movimentos por conta, saldo inicial, evolução e saldo final.
Balancete analítico: Saldos de abertura, movimentos, acumulados e saldos de encerramento.
Mapas de IVA: Bases tributáveis, imposto liquidado e dedutível, regularizações e pendências.

6.2. Imposto sobre o valor acrescentado
O cálculo considera o regime, a data de vigência e as regras do produto e da categoria. A regra individual tem prioridade. O sistema regista o motivo de isenção ou de não sujeição quando aplicável. O apuramento inclui FT, FR e ND, deduz NC e evita nova liquidação no RC. A conferência do imposto dedutível considera os lançamentos e os comprovativos das compras e despesas.

7. Conferência, exportação e comunicação
7.1. Fecho do período
O responsável confere as séries, a sequência documental, os recebimentos e as operações por contabilizar. O fecho mensal verifica a reconciliação, a sequência de períodos e a autorização activa. Saldos iniciais, importações, ajustamentos externos, reembolsos e a declaração oficial exigem tratamento complementar.

Saída — Natureza e controlo
PDF e impressão: Apresentam os mapas e relatórios. A referência de integridade dos dados de origem identifica a informação usada na preparação.
Excel e CSV: Permitem conferir linhas e totais por período. Os exportadores aplicam controlos de precisão e de interpretação dos campos de texto.
JSON interno: Conserva os dados de origem preparados pelo servidor para análise e conferência.
XML de referência: Permite comparar linhas, séries, totais e referências. Usa uma estrutura própria inspirada no SAF-T (PT) 1.04_01.

7.2. Comunicação de dados à Autoridade Tributária
O responsável consulta as instruções aplicáveis à comunicação electrónica dos dados de facturação, incluindo o Aviso n.º 40/AT/DGI/2025, de 27 de Março (Ordem dos Contabilistas e Auditores de Moçambique, 2025). Confere o período e utiliza o formato e o canal indicados pela Autoridade Tributária de Moçambique (AT).
A estrutura portuguesa serve apenas de referência técnica (Ministério das Finanças de Portugal, 2016). O XML interno não deve ser submetido como SAF-T (Moz). O responsável conserva o comprovativo oficial de entrega separadamente dos ficheiros gerados.

8. Segurança, auditoria e recuperação
8.1. Acesso e responsabilidades
O utilizador entra com o e-mail ou o número de telemóvel registado e a palavra-passe. O PIN pessoal protege o regresso à sessão bloqueada. O servidor considera o vínculo activo, o estado da empresa, o perfil, o horário e as filiais permitidas.
O proprietário administra o negócio. Gerente, caixa, responsável de stock e financeiro actuam dentro das competências atribuídas. A cozinha e o atendimento de mesas têm áreas próprias. A administração da plataforma dispõe de funções separadas das operações do comerciante.

8.2. Auditoria e integridade
Nas operações abrangidas, o registo de auditoria identifica a empresa, o utilizador, o instante, a entidade e os campos alterados. Os utilizadores comuns não podem modificar nem eliminar o histórico. O registo exclui palavras-passe e PIN.
Cada empresa dispõe de uma sequência de selos SHA-256. A comparação com um comprovativo guardado em separado ajuda a detectar alterações. Os eventos históricos receberam o selo na instalação do mecanismo. Estes controlos não equivalem a uma assinatura digital oficial.

8.3. Continuidade e recuperação
O procedimento de cópia de segurança abrange a base PostgreSQL e os ficheiros armazenados. Prevê inventário, cifragem e conservação independente da chave. A recuperação decorre em ambiente isolado. Antes da retoma, a equipa confere os registos, as permissões, a auditoria e a integridade das cópias.

9. Processo fiscal e fiscalização
9.1. Arquivo do contribuinte
A área «Autoridade Tributária» reúne a documentação do produto e o processo de cada empresa. Em «Meu Processo Fiscal», o responsável acompanha o requerimento, o comprovativo de entrega e a resposta da AT. O arquivo privado mantém as revisões e permite comparar um original com a referência de integridade registada.
O arquivo tem finalidade documental. A autorização para emitir, a activação de séries e a atribuição de números são controlos separados. O registo de um comprovativo conserva o estado desses controlos.

9.2. Consulta por um fiscal
O proprietário pode acompanhar as autorizações temporárias de consulta e a actividade do portal de fiscalização. Cada acesso usa uma conta individual e fica sujeito ao âmbito e à validade da autorização. O fiscal consulta os elementos abrangidos sem utilizar as credenciais do proprietário nem alterar os movimentos da empresa.

9.3. Rastreabilidade das exportações
O histórico de preparação identifica a empresa, o utilizador, a data e a hora do servidor, o período e o formato. Quando disponível, inclui o nome, o tamanho e a referência de integridade do ficheiro. O sistema permite obter comprovativos SHA-256 dos ficheiros XML, JSON, CSV e Excel.
A preparação de um ficheiro, a sua descarga e a entrega à AT são actos distintos. Para reconstituir uma entrega, o responsável associa o ficheiro conservado, o comprovativo de integridade e o recibo do canal de submissão.

10. Versão, documentação e treinamento
10.1. Identificação da versão
O rodapé do Suporte e as definições fiscais apresentam a versão comercial. Em «Suporte» > «Sobre o Pronto POS» > «Informações técnicas», o responsável consulta a compilação, a data em UTC, a revisão Git disponível e a identificação dos ficheiros. A equipa técnica confere em separado o servidor e a base de dados.

10.2. Documentos e impressão
A memória descritiva, o manual técnico e funcional e o manual de procedimentos fiscais e contabilísticos estão disponíveis no Suporte e em «Autoridade Tributária». O dossier reúne ainda o requerimento do contribuinte e seis exemplares com dados fictícios, sem validade fiscal, incluindo o documento de compra.
A documentação institucional utiliza o formato A4. Para os talões, o operador configura a impressora, a largura de 58 ou 80 mm e o modelo adequado ao estabelecimento, incluindo o modelo «Supermercado».

10.3. Aprendizagem em ambiente simulado
No ecrã de entrada, «Conhecer o sistema» permite praticar sem conta. Os exercícios usam dados fictícios e não alteram vendas, stock, caixa ou documentos fiscais. O progresso da visita termina ao sair.
Com sessão iniciada, o módulo «Treinamento» adapta os exercícios ao perfil e à actividade. O servidor confirma as respostas e conserva o progresso por pessoa e empresa. O proprietário consulta o percurso da equipa. A conclusão de todos os exercícios e da avaliação permite obter um certificado de formação em PDF.

11. Actualizações da edição de Dezembro de 2026
A versão 0.13.1 reúne alterações na operação do ponto de venda, no acompanhamento fiscal e no acesso à documentação. A tabela identifica onde se pode observar cada uma delas.

Área — Alteração
Navegação: A pesquisa global abre com Ctrl+K ou Cmd+K. A interface adapta a apresentação de listas, filtros e acções ao espaço disponível no ecrã.
Estabelecimentos: Os menus e o acesso a «Vender» acompanham o tipo de negócio. A loja utiliza o catálogo visual e a restauração dispõe da área de mesas e pedidos.
Venda e caixa: O operador abre o caixa e escolhe o meio de pagamento em janelas próprias. A confirmação da venda mostra o troco sem esperar pela impressão.
Documentos: O carrinho permite preparar cotações. Os talões incluem o modelo «Supermercado». A documentação A4 inclui capa, índice e paginação.
Processo fiscal: A empresa pode acompanhar o pedido, arquivar o comprovativo de entrega e a resposta e conferir os ficheiros originais.
Apoio ao utilizador: O Suporte reúne contactos, assistência por mensagens, manuais e identificação da versão. O bloqueio por PIN identifica a entidade desenvolvedora.
Treinamento: A simulação contempla sete perfis e três tipos de estabelecimento. O proprietário acompanha o progresso da equipa por exercício.
Planos: A página «Consultar planos» distingue o Básico, com dois terminais, e o Comercial, com cinco. A consulta de preços não altera licenças activas.

12. Referências
Conselho de Ministros de Moçambique. (2009, 22 de Dezembro). Decreto n.º 70/2009. Sistema de Contabilidade para o Sector Empresarial em Moçambique. Boletim da República, I Série, n.º 50, 4.º suplemento.
Ministério das Finanças de Moçambique. (2012, 29 de Fevereiro). Despacho sobre a impressão e o processamento de facturas por computador. Boletim da República, I Série, n.º 9, p. 127.
Ministério das Finanças de Portugal. (2016, 2 de Dezembro). Portaria n.º 302/2016. Estrutura de dados e taxonomias do ficheiro SAF-T (PT). Diário da República, 1.ª série, n.º 231, pp. 4273–4379.
Ordem dos Contabilistas e Auditores de Moçambique. (2025, 27 de Junho). Perguntas frequentes sobre a facturação electrónica. https://ocam.org.mz/2025/06/perguntas-frequentes-sobre-a-facturacao-electronica/

13. Identificação e assinatura
A Ubuntu Service, Lda. apresenta à Autoridade Tributária de Moçambique esta memória descritiva do Pronto POS. O documento identifica as funções da versão de referência, os controlos aplicados às operações e os elementos que permitem a sua conferência.

13.1. Documentos complementares
O Manual técnico e funcional descreve os procedimentos de utilização por perfil e por tipo de estabelecimento. O Manual de procedimentos fiscais e contabilísticos reúne as verificações relativas à facturação, aos lançamentos, ao apuramento e ao arquivo.$memory$);
create function pronto_private.software_memory_read(p_admin boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r pronto_private.software_memory_revisions%rowtype; pub bigint;
begin
 if auth.uid() is null then raise exception 'auth_required' using errcode='42501';end if;
 if p_admin is null or (p_admin and not pronto_private.is_ubuntu_super_admin()) then raise exception 'admin_required' using errcode='42501';end if;
 select max(revision) into pub from pronto_private.software_memory_revisions where state='published';
 select * into r from pronto_private.software_memory_revisions where p_admin or state='published' order by revision desc limit 1;
 if not found then return null;end if;
 return jsonb_build_object('revision',r.revision,'state',r.state,'title',r.title,'body',r.body,'created_at',r.created_at,'published_revision',pub);
end $$;
create function pronto_private.software_memory_save(p_expected bigint,p_title text,p_body text,p_publish boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare last_revision bigint;
begin
 if auth.uid() is null or not pronto_private.is_ubuntu_super_admin() then raise exception 'admin_required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(915042601);
 select max(revision) into last_revision from pronto_private.software_memory_revisions;
 if p_expected is distinct from last_revision then raise exception 'memory_revision_conflict' using errcode='40001';end if;
 if p_publish is null or p_title is null or p_body is null or length(btrim(p_title)) not between 3 and 200 or length(btrim(p_body)) not between 20 and 100000 then raise exception 'memory_invalid';end if;
 insert into pronto_private.software_memory_revisions(state,title,body,changed_by) values(case when p_publish then 'published' else 'draft' end,btrim(p_title),p_body,auth.uid());
 return pronto_private.software_memory_read(true);
end $$;
revoke all on function pronto_private.software_memory_read(boolean),pronto_private.software_memory_save(bigint,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function pronto_private.software_memory_read(boolean),pronto_private.software_memory_save(bigint,text,text,boolean) to authenticated;
create function public.pronto_software_memory_read(p_admin boolean default false) returns jsonb
language sql stable security invoker set search_path='' as $$select pronto_private.software_memory_read(p_admin)$$;
create function public.pronto_software_memory_save(p_expected bigint,p_title text,p_body text,p_publish boolean) returns jsonb
language sql security invoker set search_path='' as $$select pronto_private.software_memory_save(p_expected,p_title,p_body,p_publish)$$;
revoke all on function public.pronto_software_memory_read(boolean),public.pronto_software_memory_save(bigint,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.pronto_software_memory_read(boolean),public.pronto_software_memory_save(bigint,text,text,boolean) to authenticated;
