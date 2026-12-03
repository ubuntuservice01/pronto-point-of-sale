# Simulação contabilística isolada — 03/12/2026

PASS. Tabelas temporárias e cópias da lógica SQL actualmente instalada, com autorização simulada exclusivamente para a fixture. Não é teste de emissão real nem de RLS: as tabelas temporárias não têm os FKs/RLS/triggers completos da produção. O ensaio usa regras de campos fiscais e de imutabilidade/validação dos lançamentos copiadas para as tabelas temporárias, sem desbloquear a emissão oficial. Movimentos e configurações não persistem. Resultado JSON anexo. Teste de exportação física e emissão através dos RPCs reais permanecem pendentes.
