# Ensaios fiscais internos — 03/12/2026

Base de referência: cbed954842b92c9441822c9fc547344ec0053fcb. Supabase prontopos. Executado via SQL privilegiado com identidades QA fictícias e ROLLBACK. Sem abertura da emissão fiscal. Não constitui homologação da AT.

Resultado: aprovado para as asserções de tests/sql/fiscal-homologacao-rollback.sql: PGC, idempotência, subconta, relatórios sem movimentos, criação das cinco séries em rascunho, activação de uma série de ensaio pelo administrador, recusa de emissão FT/FR/RC/NC/ND, isolamento RLS, protecção de contas/séries/auditoria, integridade da cadeia, campos e totais fiscais, cálculo de IVA e correcções, detecção de duplicados/lacunas. A activação de série não é emissão fiscal.

Pendências: emissão positiva, lançamentos automáticos, relatórios com movimentos reais, concorrência e idempotência de emissão, PDF/Excel efectivamente descarregados, equipamento físico, restauro de backup, validação normativa PGC/IVA e homologação AT. O cálculo de IVA usa valores fictícios e não valida o regime legal da empresa.
