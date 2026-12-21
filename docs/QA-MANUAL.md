# Pronto POS — Roteiro de validação manual (versão 0.5)

## Objectivo
Validar a aplicação em dispositivos reais **sem** confundir o modo de demonstração local com o modo autenticado Node/SQLite. Registar falhas e não avançar para produção enquanto os fluxos de venda, caixa e permissões críticas não estiverem aprovados.

| ID | Cenário | Critério de aprovação | Resultado |
|---|---|---|---|
| QA-01 | Android 360 px — entrada, menus, navegação Mais | Todas as páginas permitidas são alcançáveis, sem cortes ou botões sobrepostos | Pendente |
| QA-02 | Desktop e tablet — gestão comercial | Clientes, compras, despesas e relatórios abrem e guardam sem erros | Pendente |
| QA-03 | Caixa real autenticado | Abertura, entrada, retirada, fecho e reabertura persistem após reload | Pendente |
| QA-04 | Venda sem caixa aberto | Sistema impede a venda e indica como abrir o turno | Pendente |
| QA-05 | Venda cash e pagamento repartido | Troco, stock, subtotal, desconto autorizado e recibo estão correctos | Pendente |
| QA-06 | Stale cart | Produto inactivo/sem stock não provoca crash nem venda indevida | Pendente |
| QA-07 | Devolução integral | Só proprietário/gerente pode processar, com confirmação do reembolso manual | Pendente |
| QA-08 | Isolamento entre comerciantes | Nenhum negócio recebe dados ou registos de outro | Pendente |
| QA-09 | Operador de caixa | Não vê custo de aquisição nem altera descontos, despesas ou stocks | Pendente |
| QA-10 | Responsável de stock | Regista compras, mas não vê caixas ou movimentos financeiros | Pendente |
| QA-11 | Filtros de histórico | Pesquisa e datas não afectam o registo original | Pendente |
| QA-12 | Exportação CSV no Excel | Acções não executam fórmulas; textos com aspas ficam correctos | Pendente |
| QA-13 | Impressão/PDF no computador | Comprovativo e relatório não fiscal têm margens, total e nomes legíveis | Pendente |
| QA-14 | Impressora térmica 58 mm e 80 mm | Texto não corta e valores não desaparecem | Pendente |
| QA-15 | Leitura de código físico | Teclado/leitor e câmara identificam artigo uma única vez por leitura | Pendente |
| QA-16 | Internet desligada durante venda autenticada | Não confirma venda local sem servidor nem apresenta falso sucesso | Pendente |
| QA-17 | Dois operadores em simultâneo | Não vendem mais quantidade do que o stock real | Pendente |
| QA-18 | Repetição da mesma operação após falha de rede | Idempotência evita duplicar vendas, compras e despesas | Pendente |
| QA-19 | Instalação PWA e reabertura | Sem erro de cache, conteúdo actualizado e demonstração acessível | Pendente |
| QA-20 | Sessão expirada e logout | Pede novo login sem divulgar dados privados no navegador | Pendente |

## Procedimento
Em cada execução, registar data, perfil, dispositivo, browser, ID do cenário, resultado (aprovado/reprovado), passos para reproduzir e capturas de ecrã quando relevantes.

## Limites funcionais conhecidos
- Modo autenticado exige acesso à API; não há sincronização offline autenticada.
- A demo IndexedDB não oferece segurança de autenticação nem separação forte de utilizadores.
- Reembolsos M-Pesa/e-Mola e documentos fiscais não são efectuados automaticamente.
- Alguns endpoints de edição de produto e membros permanecem pendentes.
- O relatório de margem é parcial e não equivale a lucro líquido.
- O fluxo de venda suspensa não persiste após fechar a aba.

## Gates para produção
1. `npm run check`, `npm test` e `npm run build` sem falhas, preferencialmente com GitHub Actions verde no commit a implantar.
2. Concluir cenários QA-01 a QA-20 e documentar quaisquer excepções aceites.
3. Confirmar backups, HTTPS, retenção, recuperação operacional e política de permissões.
4. Validar exigências legais e fiscais aplicáveis antes de vender o serviço como sistema de facturação.


## Novos cenários Super Admin — Fase 0.8
| ID | Cenário | Critério | Resultado |
|---|---|---|---|
| QA-21 | Super Admin edita nome e contactos de um negócio | Dados são guardados após reload, sem alterar o login do proprietário | Pendente |
| QA-22 | Super Admin suspende negócio com duas sessões do proprietário e um operador | Todos deixam de operar e não conseguem voltar a entrar até à reactivação | Pendente |
| QA-23 | Suspensão com negócio com stock e vendas | Inventário e histórico permanecem intactos | Pendente |
| QA-24 | Reactivação de negócio suspenso | Contas podem iniciar novas sessões com palavras-passe existentes | Pendente |
| QA-25 | Utilizador de outro negócio tenta alterar ou suspender empresa | A API devolve 403/404 e não altera registos | Pendente |
| QA-26 | Dois administradores editam simultaneamente | O segundo pedido desactualizado obtém conflito 409 e actualiza o ecrã | Pendente |
| QA-27 | Filtrar negócios activos/suspensos no telemóvel | Filtros e botões não ficam ocultos nem sobrepostos | Pendente |


## Novos cenários de licenciamento — Fase 0.9
| ID | Cenário | Critério de aprovação | Resultado |
|---|---|---|---|
| QA-28 | Criar plano gratuito de avaliação e plano pago | Ambos guardam preço e dias definidos pelo administrador | Pendente |
| QA-29 | Atribuir plano a comerciante sem licença | A licença é activada e apresentada na ficha do comerciante | Pendente |
| QA-30 | Expirar licença durante uma sessão aberta | API impede imediatamente novas operações; aviso de licença permite contactar Ubuntu | Pendente |
| QA-31 | Renovar licença activa, expirada e cancelada | Validade é estendida correctamente e acesso restaurado | Pendente |
| QA-32 | Repetir renovação depois de perda de rede | Não duplica os dias comprados | Pendente |
| QA-33 | Desactivar plano com licenças existentes | Impede novas atribuições, sem cortar as licenças já concedidas | Pendente |
| QA-34 | Negócio legado sem plano | Não é bloqueado sem decisão explícita da Ubuntu | Pendente |
| QA-35 | Tentar renovar com perfil de proprietário/caixa | API recusa sem alterar licença | Pendente |
| QA-36 | Dois Super Admins renovam simultaneamente | Pedido desactualizado recebe conflito e informa o administrador | Pendente |
| QA-37 | Suspensão administrativa e licença activa coexistem | Reactivação administrativa não permite acesso se licença estiver expirada | Pendente |


## Cenários de lotes — Fase 0.10
| ID | Cenário | Critério | Resultado |
|---|---|---|---|
| QA-38 | Receber dois lotes do mesmo produto, com validades diferentes | Ambos aparecem em Lotes com quantidades e datas correctas | Pendente |
| QA-39 | Vender produto com dois lotes válidos | Quantidade é descontada primeiro do lote que vence mais cedo (FEFO) | Pendente |
| QA-40 | Vender quando só existe lote vencido | Venda é bloqueada, sem afectar o stock | Pendente |
| QA-41 | Corrigir lote depois de venda simultânea | Conflito detectado e saldo não fica negativo | Pendente |
| QA-42 | Devolver integralmente venda de vários lotes | Stock regressa aos lotes usados originalmente | Pendente |
| QA-43 | Testar artigo anterior à versão de lotes | Saldo aparece como stock legado sem número inventado | Pendente |
| QA-44 | Registar compra com lote e validade | Compra aumenta stock total e saldo do lote | Pendente |

| QA-45 | Corrigir validade ou número de lote já registado | Saldo permanece igual, histórico guarda antes/depois e lote vencido deixa de poder ser vendido | Pendente |


## Gestão de Dívidas — cenários manuais
| ID | Cenário | Critério | Resultado |
|---|---|---|---|
| QA-46 | Autorizar 500 MT de crédito a cliente com limite inicial zero | Proprietário/gerente consegue; operador de caixa não | Pendente |
| QA-47 | Vender a crédito sem cliente e sem data de vencimento | O checkout recusa e apresenta mensagem em PT-MZ | Pendente |
| QA-48 | Vender a crédito a cliente cujo saldo ultrapassaria o limite | A venda é recusada sem alterar stock nem caixa | Pendente |
| QA-49 | Receber metade de uma dívida em dinheiro | Saldo reduz e valor aparece no caixa em dinheiro, sem criar nova venda | Pendente |
| QA-50 | Registar pagamento pelo M-Pesa após confirmação externa | Registo e reconciliação electrónica; não há cobrança automática | Pendente |
| QA-51 | Tentar pagar acima do saldo por dois caixas diferentes | Apenas operação válida é gravada; sem saldo negativo | Pendente |
| QA-52 | Vender a cliente com dívidas vencidas | Nova venda a crédito é recusada até regularizar | Pendente |
| QA-53 | Premir lembrete WhatsApp para cliente com número moçambicano | Abre mensagem pronta, sem envio automático | Pendente |
| QA-54 | Devolução integral sem pagamentos e com pagamento parcial | Sem pagamentos anula dívida; com pagamento exige regularização | Pendente |
| QA-55 | Fechar caixa com vendas a crédito e recebimentos de dívidas | Crédito não entra em dinheiro; recebimentos são reconciliados uma vez | Pendente |


## Alertas de Stock e Validade — cenários manuais (0.12)
| ID | Cenário | Critério | Resultado |
|---|---|---|---|
| QA-56 | Produto com 2 lotes vencidos e 1 lote válido | Mostra alertas por lote; stock vendável exclui vencidos | Pendente |
| QA-57 | Produto com stock físico 30, mas todo vencido | Apresenta ruptura de stock e aviso de validade vencida | Pendente |
| QA-58 | Lote vence hoje em Moçambique | Estado `Vence hoje`, sem confundir data UTC | Pendente |
| QA-59 | Alterar antecedência dos avisos (30 para 15 dias) | Lista actualiza e configuração persiste após novo login | Pendente |
| QA-60 | Alterar configuração no perfil responsável de stock ou caixa | Operação é recusada (403 no servidor) | Pendente |
| QA-61 | Ver alerta de produto e clicar em Receber lote | Abre o formulário de recepção do produto correcto | Pendente |
| QA-62 | Confirmar sugestão de reposição com dados de vendas reais | Estimativa bate com vendas dos últimos 30 dias e stock mínimo | Pendente |
| QA-63 | Produtos sem vendas recentes, com stock mínimo definido | Sugestão baseia-se no mínimo sem afirmar procura inexistente | Pendente |
| QA-64 | Copiar/partilhar lista sugerida pelo WhatsApp | Abre texto pronto; mensagem não é enviada automaticamente | Pendente |
| QA-65 | Responsável de stock consultar alertas | Vê agregados de quantidades, sem recibos ou informação de clientes | Pendente |
| QA-66 | Mudança de negócio na demonstração | Pesquisa e filtros de alertas são reiniciados | Pendente |
| QA-67 | Comprovar cálculo em telemóvel Android e desktop | Cartões, filtros e botões funcionam sem sobreposição visual | Pendente |

## Planos, Treinamento e documentos institucionais — 21/12/2026
| ID | Cenário | Critério de aprovação | Resultado |
|---|---|---|---|
| QA-68 | Consultar planos no computador e telemóvel | Básico: 700 MT mensal, 4.400 MT trimestral, 8.150 MT semestral e 14.900 MT anual; Comercial: indisponível no mensal, 8.900 MT trimestral, 17.400 MT semestral e 34.900 MT anual; cada ligação abre o plano correcto no WhatsApp | Verificação automatizada e navegador local; sem alteração de licenças |
| QA-69 | Treinamento como visitante | Percursos abrem, respostas incorrectas orientam, carrinho simulado calcula o total e nenhuma operação comercial é registada | Verificar em navegador local |
| QA-70 | Progresso e certificado com conta real | Servidor instalado valida cada passo, progresso sobrevive a nova sessão, proprietário vê a equipa e certificado só após conclusão integral | Pendente de conta e instalação autorizadas |
| QA-71 | Memória e manuais em PDF | Capa Ubuntu Service, A4 25,4 mm, índice, paginação, tabelas, últimos registos e assinatura sem cortes | Verificação automatizada e inspecção visual local |
| QA-72 | Impressão física A4 e pré-visualização do navegador | Todas as páginas saem completas, sem tabela/título isolado ou margem cortada; assinatura permanece legível | Pendente de dispositivo e impressora |

A configuração de preços usada na QA-68 corresponde ao commit `140bf98d4fe712d8099a988b31077827098ebae6`. Os valores são conteúdo comercial da página pública, não uma alteração de planos, licenças ou cobranças na base de dados.
