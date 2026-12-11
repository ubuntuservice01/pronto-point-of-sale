# H-FISCAL-01 — Matriz de preparação para apreciação pela Autoridade Tributária

Data de referência: 11/12/2026. Produto Pronto POS, fabricante Ubuntu Service, Lda., versão declarada 0.13.0. Base auditada: commit 0d55a1cd9d0416e7387a13f52c00a361c4d69e55; [CI de integração](https://github.com/ubuntuservice01/pronto-point-of-sale/actions/runs/48758867164), concluído com sucesso. Lovable reportou este commit no editor. O manifesto da distribuição pública e os ensaios reais continuam por confirmar.

**Estado: em preparação, não certificado.** Não confundir testes técnicos, apresentação de dossier, aprovação do fabricante e autorização de utilização por contribuinte. Sem autorização de emissão não efectuar testes fiscais permanentes em produção.

## Enquadramento e fontes

- Despacho de 22/12/2011, BR I Série n.º 9 de 29/02/2012, pontos 7–12: https://archive.gazettes.africa/archive/mz/2012/mz-government-gazette-series-i-dated-2012-02-29-no-9.pdf
- Código do IVA: Lei n.º 32/2007 e alterações, incluindo Lei n.º 10/2025, de 29/12/2025 (arts. 27 e 31). Sumário oficial: https://inm.gov.mz/pt-br/content/sum%C3%A1rio-suplemento-n%C2%BA-1-de-291225-pag-2180-1-20-br-n%C2%BA-248-boletim-da-rep%C3%BAblica-i-serie-p%C3%A1g-1
- Aviso n.º 40/AT/DGI/2025 e orientação de comunicação: https://ocam.org.mz/2025/06/perguntas-frequentes-sobre-a-facturacao-electronica/
- Novo Regulamento do IVA, Decreto n.º 72/2026, de 11/11/2026, aplicável a partir de 10/01/2027: https://portugalglobal.pt/pt/noticias/2026/novembro/mocambique-atualiza-regulamento-do-codigo-iva/
- A leitura electrónica dos textos e fontes secundárias não substitui a confirmação dos diplomas integrais e instruções actualizadas junto da AT. Não presumir assinatura digital, QR oficial ou XSD sem especificação.

## Evidência directa de produção (consulta sem alterações)

| Controlo | Evidência |
|---|---|
| Isolamento estrutural | 128 tabelas da aplicação com RLS; zero sem RLS. Políticas e caminhos HTTP ainda sujeitos a ensaios. |
| Auditoria | 675 registos selados (contagem, não ensaio de integridade das cadeias). |
| Emissão oficial | 0 libertações activas, 0 séries, 0 documentos emitidos. |
| Contabilidade | 0 lançamentos; 0 períodos de IVA encerrados. Ausência de movimentos não prova equilíbrio operacional. |
| Integridade | Sete gatilhos activos: libertação, auditoria, imutabilidade, lançamento GL, bloqueio truncate, campos obrigatórios e período IVA. Restrições validadas de unicidade de série/seq., número por empresa/tipo, idempotência, total = base + IVA e moeda MZN. |
| RPC | Funções de emissão, rectificação, séries, registo FT/FR, correcções, fonte fiscal, balancete, IVA e auditoria presentes. Nenhuma das 12 RPCs pronto_* executáveis por anon é fiscal; todas são relativas aos fluxos públicos do restaurante. Não equivale a auditoria dessas RPCs. |
| Memória/manuais | Memória publicada revisão 1 (02/12/2026); 32 capítulos publicados. |
| Arquivo de comprovativos | Instalado, vazio e desactivado preventivamente. |

## Matriz de aceitação

| ID | Requisito | Evidência e estado | Critério ainda necessário |
|---|---|---|---|
| HF01 | Identificação, datas, descrição, preço, IVA, motivo de isenção (ponto 9) | Validador SQL instalado; FT/FR/NC/ND e RC; correcção da menção legal nesta entrega | Emitir e imprimir documentos sintéticos em ambiente de homologação autorizado; testar isenção, descontos e arredondamento. |
| HF02 | Numeração sequencial e exercício (10a) | Série e seq. únicas, gatilho de coerência do exercício e data Maputo | Testar concorrência, falha/rollback, mudança de ano, filiais, idempotência. |
| HF03 | Língua/moeda nacionais (10b) | Português e MZN; restrição SQL de moeda | Inspecção de todos os documentos A4 e talões de 58/80 mm; confirmar requisitos de talão fiscal. |
| HF04 | Base robusta/consultas (10c) | PostgreSQL, RLS, registos e índices | Ensaios de volume e reconciliação com dados fictícios representativos. |
| HF05 | Backups (10d) | Rotina preparada e backup gerido documentado | Ponto recuperável, cópia independente, restauro isolado e reconciliação; incluir Storage, Auth e configuração. |
| HF06 | NC e ND (10e) | RPC, referências e motivos obrigatórios | Testar parcial/total, limites, reversão e reconciliação stock/caixa/contabilidade. |
| HF07 | Imutabilidade (10f) | Gatilhos activos de alteração/eliminação/truncate, permissões | Ensaiar tentativas proibidas, incluindo RPC e sessão de duas empresas; sem alterar produção. |
| HF08 | Listagens emitidas/pagas/canceladas e valores (10g) | Registos FT/FR e RC/NC/ND separados, filtros de período | Definir com a AT semântica de cancelamento, liquidação parcial e total; conciliar facturas com recebimentos e rectificações. Não marcar completo. |
| HF09 | Listagem NC/ND (10h) | RPC de correcções e exportação | Conciliar sinais e valores a partir de dados de teste. |
| HF10 | Perfil administrador para fiscalização (11) | Perfis de proprietário e administração existentes | Confirmar modo de disponibilização autorizado, acesso temporário, escopo e registo, sem partilhar credenciais. |
| HF11 | Reporte mensal e SAF-T (Moz) | Fonte interna JSON e XML experimental, exportações tabulares | Obter modelo oficial transitório, XSD, taxonomias, exemplos, versão e regras; validar com AT. Bloqueio de submissão mantido. |
| HF12 | Contabilidade e IVA | PGC, diário, razão, balancete, apuramento instalados | Lançamentos e reconciliação reais em ambiente de teste, amostra de balancete, validação contabilística e das regras vigentes. |
| HF13 | Documentação do fabricante | Rascunho de memória, seis amostras, manuais e dossier | Identidade legal do fabricante, versão e manifesto, carta, matriz e provas de aceitação; validação e assinatura antes de submissão. |
| HF14 | Autorização e emissão | Gatilho de libertação instalado, zero autorizações activas | Decisão formal da autoridade e autorização de uso quando aplicável. Não levantar bloqueios automaticamente. |

## Bloqueios prioritários

1. Especificações oficiais de comunicação e certificação, incluindo regime de transição 10/01/2027.
2. Backup/restauro independente comprovado.
3. Ambiente isolado autorizado, sem dados de comerciantes, para ensaios de emissão e contabilidade.
4. Listagem de liquidação/cancelamento e perfil de fiscalização definidos e testados.
5. Dados legais, revisão e assinatura do fabricante, evidências de versão, PDFs e testes de impressão.

A prioridade desta entrega é correcção de documentação e modelos, não libertação fiscal. A configuração de produção, os dados e a revisão publicada permanecem inalterados. O recibo demonstrativo utiliza base técnica igual ao montante liquidado e IVA zero para respeitar a invariável dos totais; essa base não representa nova venda e não integra o resumo de vendas/IVA.

## Dossier do fabricante — índice proposto

Requerimento institucional; identificação legal e documentos da empresa; memória descritiva actualizada; manuais; seis exemplares não fiscais; matriz de requisitos; relatório de ensaios; evidência de balancete e reconciliação; manifesto da versão; política e evidência de backup/restauro; formato oficial de exportação e resultados de validação; contactos de suporte e responsável técnico. Confirmar a lista formal exigida com a AT. Não confundir este dossier com o ZIP de 10 PDFs para o comerciante.
