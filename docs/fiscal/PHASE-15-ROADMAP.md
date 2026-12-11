# Fase 15 — Autoridade Tributária e documentos A4

Referências: estrutura funcional e tipos documentais da memória Vendus (Março 2025), requerimento fornecido e princípios contratuais Siversa (Julho 2026). Não incorporar textos protegidos, marcas ou certificações de concorrentes. Confirmar legislação e procedimentos com a AT antes da submissão.

## Primeira entrega
- Módulo Autoridade Tributária para proprietário, gerente e financeiro, independente dos módulos opcionais.
- Requerimento em branco ou preenchido, pré-visualização e download PDF A4 local; assinatura/carimbo manuais; sem submissão automática.
- Memória e manuais: revisões publicadas via APIs autenticadas existentes.
- Padrão A4: 25,4 mm nos quatro lados, bordas exteriores e divisórias completas, cabeçalhos repetidos, quadros de totais fechados. Talões térmicos não alterados.
- Nenhuma alteração à autorização, numeração, impostos ou dados fiscais.

## Pendências e aceitação
Auditar todos os renderizadores A4 e formatos comerciais, incluindo talão A4, compras, inventários, RH e extractos; preservar dados e totais originais. Reformular a memória descritiva com identificação do fabricante, versão, arquitectura, séries, integridade, IVA, contabilidade, auditoria, backups, offline, exportação e exemplares próprios marcados SEM VALIDADE FISCAL; publicação só após validação técnica. Completar quadros fiscais de emitente/adquirente e impostos por taxa. Implementar dossier completo, Word, anexos privados e historial por empresa, termos de licenciamento originais e revisão jurídica. Testar segurança, isolamento, PDF, multipágina, impressão e AT. Não anunciar homologação sem prova.

O PDF directo utiliza fontes standard Times e WinAnsi; caracteres não suportados são sinalizados. A validação visual e de PDF/A permanece pendente.

## Segunda entrega
- Corrige o marcador de cache de origem para manter compatibilidade com o build, que gera cache por fingerprint.
- Formata a memória publicada com página inicial, índice, títulos e tabelas reais, mantendo o conteúdo e revisão de origem.
- Reorganiza emitente, adquirente, totais e pagamento nos modelos fiscais em quadros fechados, com linhas em branco não contabilizadas.
- Rascunho de revisão MD em docs/fiscal/MEMORIA-DESCRITIVA-REVISAO-15.md; nenhuma publicação ou migração automática.

## Terceira entrega — exemplares demonstrativos
- Seis modelos individuais FT, FR, RC, NC, ND e registo de compra, acessíveis no módulo AT.
- Dados sintéticos, referências DEMO, sem NUIT reais, nenhuma chamada de emissão, numeração ou alteração de stock/contabilidade.
- Pré-visualização dos cinco documentos pelo renderizador fiscal existente; compra pelo renderizador comercial. PDF directo partilha os mesmos valores fictícios, com grelha, margens e marca de água em todas as páginas.
- Recibo liquida a FT de exemplo sem gerar novo IVA; NC/ND referenciam a FT; compra é registo ilustrativo, não factura de fornecedor. Taxa de 16% utilizada apenas como exemplo, não validação do regime.

## Quarta entrega — dossier completo
- ZIP local com 10 PDFs (requerimento preenchido ou em branco, memória publicada, manuais técnico e fiscal, seis exemplares), mais índice LEIA-ME com revisões.
- Reutiliza o gerador ZIP/CRC-32 do exportador Excel e o motor PDF existente. Sem transferência de dados do formulário ou alteração de autorização.
- Geração integral ou nenhuma descarga; se faltar uma das colecções publicadas, se a sessão/empresa mudar ou se o formulário for alterado durante a consulta, não descarregar o dossier desactualizado.
- Validação de conteúdo, nomes, CRC-32, directório ZIP e permissões incluída nos testes. Validar PDFs reais e browser antes de publicar.

## Quinta entrega — Meu Processo Fiscal
- Comprovativos PDF privados (até 2 MiB, 10 versões por tipo), encadeados por revisão, referência e SHA-256, histórico de decisões do Super Admin.
- Arquivo em bytea no esquema privado PostgreSQL; nenhum URL público; leitura e descarga autorizadas no servidor, sessão Auth existente e vínculo/horário activos. Revisões administrativas não alteram autorização de emissão. Substituição de evidência anterior invalida etapas posteriores para o estado actual, preservando o histórico.
- SQL em docs/sql/pronto_tax_process.sql (não instalado). Interface integrada no módulo AT e central de conformidade por empresa. Sem renderizar PDFs de terceiros inline; validar malware, retenção, quotas e capacidade antes do lançamento. Não é verificação de assinatura digital ou autenticidade de comprovativos.

## Sexta entrega — condições gerais de licenciamento
- Minuta original versionada (0.1), 18 cláusulas, consulta e PDF A4 marcado RASCUNHO — SEM VIGÊNCIA, no módulo AT e na documentação do Super Admin.
- Nenhuma nova condição contratual é activada, não há aceitação automática, alteração de preços, licenças, subscrições ou fluxos de pagamento. O dossier AT continua com 10 PDFs; a minuta é descarregada separadamente.
- A minuta depende de aprovação jurídica e comercial. Checklist em docs/fiscal/LICENSING-TERMS-REVIEW.md.

## Sétima entrega — auditoria de apresentação PDF
- Renderização real, com Poppler, dos seis exemplares directos A4 do commit b7e5798 (blobs confirmados por hash), e teste com sequências longas de W/M. Detectadas quebras em cabeçalhos, montantes e moeda; corrigidas com métricas WinAnsi de Times, largura real das células, moeda indicada no cabeçalho, alinhamento e espaçamento. Os seis modelos corrigidos mantiveram uma página A4 e quadros fechados em nova renderização local.
- O teste local isolou o gerador PDF; HTML/print do browser e memória/manuais publicados exigem QA separado. Não representa aprovação AT. SQL de comprovativos ainda não instalado: validar autenticação real, isolamento, retenção e tratamento de PDFs não confiáveis antes de activar.

## Oitava entrega — preparação de instalação segura
- Arquivo com activação fechada por defeito, independente da emissão fiscal. Consulta autorizada possível, mas anexos, descargas e decisões bloqueados até aprovação de segurança, análise de ficheiros e política de conservação.
- Verifica sessões expiradas e revogadas; valida permissões, separação admin/comerciante, isolamento, ordem dos comprovativos, conflito de revisões, hash SHA-256, revisão e imutabilidade numa subtransacção revertida durante instalação. Nenhum documento de teste permanece. As sessões existentes são usadas apenas como contexto de teste, sem expor IDs ou credenciais.

## Revisão pré-instalação
- Corrigido delimitador SQL do indicador de activação e reforçadas as asserções de integridade na verificação de aceitação. A instalação deve executar o ficheiro integral, incluindo a verificação transaccional, com o arquivo fechado no estado final.

## Fase 15.16 — normalização dos formatos A4
- Comprovativo operacional A4 e pré-visualização das definições: 25,4 mm, quatro colunas fechadas, quadro de totais, fonte Times e identificação não fiscal. Não altera markup ou geometria de impressão dos rolos térmicos.
- Impressões antigas da memória e manuais: A4, margens simétricas, quadro, Times 12 pt e entrelinha dupla. PDFs formais extensos: entrelinha dupla; requerimento mantém espaçamento 1,5 para assinatura; exemplares e grelhas compactos por legibilidade.
- Relatórios e documentos fiscais HTML: fonte Times e quadros fechados, tabelas comerciais compactas. Preservados os dados, regras de emissão e orientação paisagem onde necessária.
- Não é conformidade APA integral: grelhas fechadas são padrão institucional, não a convenção APA. Paginação automática Página X de Y nos PDFs directos; impressão HTML depende do navegador. Restam auditoria visual de todos os fluxos, impressoras reais, recibos/relatórios do modo local legado, cartões QR (suporte físico distinto), e confirmar se RH possui exportação A4. Não declarar estes caminhos verificados.

### Fase 15.16 — formatos do modo local
- Comprovativo operacional e relatório de gestão legado passam a usar o mesmo gerador A4 de documentos, com quadros fechados e identidade do negócio local. Preservados valores, referência, pagamentos e avisos de venda provisória/não fiscal. Sem alterações a transacções nem fiscalização.
- Confirmação de contexto da empresa antes de imprimir, janela sem opener e nenhum acesso externo. O utilizador abre a pré-visualização e pode imprimir/guardar PDF.
- RH: a interface existente consulta pedidos e saldos salariais; não foi localizada exportação PDF autónoma. Registos de compras e QR físicos devem ser avaliados separadamente. Permanecem pendentes testes visuais de navegador e impressoras.
