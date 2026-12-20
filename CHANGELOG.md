# Histórico de versões — Pronto POS

## 0.13.1 — Arquivo do processo fiscal (20/12/2026)

- O comerciante acompanha o requerimento, o comprovativo de entrega e a resposta da AT. A consulta indica se existem NUIT, configuração fiscal e série activa no exercício.
- O arquivo privado conserva o histórico. Só o autor do envio pode descarregar o PDF. Os responsáveis com acesso ao processo podem conferir uma cópia no seu dispositivo.
- O Super Admin vê a versão comunicada separadamente da decisão formal. A referência técnica anterior é a revisão `81a24972` da versão 0.13.0.
- O controlo do arquivo em `docs/sql/pronto_tax_process_private_archive_controls.sql` aplica-se à instalação fiscal existente. A emissão e a numeração mantêm os controlos anteriores.

## 0.13.0 — preparação para avaliação fiscal (02/12/2026)

Versão de desenvolvimento, não homologada. Não autoriza emissão fiscal.

- Facturação, contabilidade, IVA, exportações de referência e validação de integridade: implementações acumuladas da preparação fiscal. Ver docs/fiscal e docs/sql; validação integrada e requisitos oficiais ainda pendentes.
- 4.5 Integridade de exportações: 45af0829b6f764bba5f34f1b563675b3b1a636dd.
- 4.6 Histórico de exportações: 48e10692c4d5f7efed1b671a6ad312e4274ee483.
- 5.1 Auditoria de operações: 5ceb992837c9275297ad2f09ae16e2ab270e8724.
- 5.2 Cadeia SHA-256: bbce028b7e133a4e770947d1690d4827116a88dd.
- 5.3 Rotina de backup e recuperação: 78f2c82456830b4f7d986473f3083ba32eba44f4 (activação pendente).
- 5.4 Isolamento multiempresa: b65d371df037da8858938dbc341f999566d3b265.
- 5.5 Identificação do cliente, revisão Git quando verificável, impressão digital da compilação, inventário de distribuição e verificador.

## 0.12.0

Versão anterior declarada em package.json. Os commits anteriores constituem o histórico de desenvolvimento; não inferir datas de implantação nem atribuir certificação retroactiva.
