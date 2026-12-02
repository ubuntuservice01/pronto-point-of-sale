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
