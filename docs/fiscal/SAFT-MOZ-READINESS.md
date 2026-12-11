# SAF-T (Moz) — dependência externa e preparação técnica

## Estado em 2 de Dezembro de 2026
O Aviso n.º 40/AT/DGI/2025, de 27 de Março de 2025, orienta o reporte mensal e o contacto dos produtores de software com a AT para obter os requisitos de SAF-T de facturação, aquisição e autofacturação. A documentação pública consultada não forneceu um XSD oficial definitivo verificável. Não utilizar o XSD português ou angolano como substituto.
Fontes:
- https://ocam.org.mz/2025/06/perguntas-frequentes-sobre-a-facturacao-electronica/
- https://help.ila.cegid.com/primavera/docs/1744041274 (29/07/2026)
- https://www.pwc.pt/pt/pwcinforfisco/flash/mocambique/novo-procedimento-at-mocambicana-facturas-emitidas.html

## Implementado
RPC read-only, por proprietário, mês e empresa, extraindo identidade, séries, documentos com snapshots e referências originais, compras, despesas, contas, diário e IVA. O JSON interno é serializado pelo servidor e descarregado sem reserialização no cliente. Não é um SAF-T nem ficheiro de comunicação mensal conforme modelo AT. Limite explícito: 2000 documentos/compras/despesas/lançamentos e 10000 linhas; falha em vez de truncar.

## Dependências para conclusão
Solicitar à AT: XSD e versão/namespace, dicionário e cardinalidades, taxonomias, tipos documentais e regras de sinais, regras de identificação, assinatura/hash e certificação, exemplos válidos/rejeitados, modelo transitório Excel/CSV, limites e procedimentos de entrega. Verificar a versão aplicável. Mapear cada campo obrigatório, acrescentar dados de origem em falta (datas fiscais de fornecedor, produtos e autofacturação quando exigidos), validar XML com XSD oficial e regras semânticas, testar ficheiros com dados fictícios em ambiente de homologação. Não activar submissão nem usar números fictícios de certificação.

## Exportador XML — modelo de referência PT
Referência: SAF-T (PT) 1.04_01, Portaria 302/2016. Estrutura de referência própria: AuditFile, Header, MasterFiles, GeneralLedgerEntries, SourceDocuments e InternalExtensions. Dados moçambicanos, MZN e NUIT. O namespace próprio, os indicadores internos de ausência de homologação e a proibição de submissão são preservados. Não se afirma conformidade com o XSD português ou moçambicano. O conversor valida somas de documentos e linhas, referências, séries, contas, equilíbrio de lançamentos e XML bem formado. A secção de pagamentos é separada das facturas. O nome do ficheiro e a interface usam a designação "modelo de referência PT". Não foram adicionados certificado, assinatura, dados ou códigos fiscais fictícios. A geração não activa emissão fiscal nem altera os registos.


## Actualização — 11/12/2026
A Lei n.º 10/2025, de 29 de Dezembro (art. 27, n.º 10), altera a obrigação de entrega dos documentos de facturação nos termos a regulamentar. O Decreto n.º 72/2026, de 11 de Novembro, altera e republica o Regulamento do IVA, com entrada em vigor em 10/01/2027. Não antecipar regras futuras nem deduzir formatos a partir de notícias. Solicitar à AT o modelo transitório em vigor, instruções para a transição de Janeiro de 2027, diplomas aplicáveis à certificação e especificação SAF-T (Moz), incluindo talões, aquisição e autofacturação. Não foi localizado XSD oficial definitivo verificável nesta auditoria.
Fontes adicionais:
- https://inm.gov.mz/pt-br/content/sum%C3%A1rio-suplemento-n%C2%BA-1-de-291225-pag-2180-1-20-br-n%C2%BA-248-boletim-da-rep%C3%BAblica-i-serie-p%C3%A1g-1
- https://www.pwc.pt/pt/pwcinforfisco/flash/mocambique/mocambique-alteracao-republicacao-regulamento-codigo-iva.html
- https://portugalglobal.pt/pt/noticias/2026/novembro/mocambique-atualiza-regulamento-do-codigo-iva/
