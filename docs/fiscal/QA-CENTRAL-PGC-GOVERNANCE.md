# Evidência de testes — 7.3

Migração: 8f231f2aa5989544503d7e67630d25669414d3b1. Interface: afb6b2cdcfc360f79471e32bed609039cc719708.

Bloco SQL executado sem sessão autenticada, sem persistir movimentos: 437/437 registos do catálogo passaram o validador de estrutura; uma subconta sintética 7.1.1.90001 passou; sete estruturas inválidas rejeitadas (nome oficial, classificação oficial, movimentabilidade, inactivação de conta oficial, sufixo 90000, pai inexistente, subconta com flag oficial); leitura e registo administrativos sem sessão rejeitados; INSERT sintético no catálogo congelado rejeitado. Total 448 verificações, incluindo 437 verificações estruturais do catálogo, não 448 testes integrados.

Consulta posterior: 437 registos, 433 oficiais, 4 técnicos, 329 movimentáveis, 7 novos triggers activos, RLS activo na tabela de revisões, escrita directa no catálogo negada a authenticated, acesso directo à tabela de revisões negado e RPC de revisão negada a anon. SHA-256 da serialização JSONB ordenada por código: 210b358704eb319c8e8c428cbc7dfb7ce2215460dd2df8c0d4b548b93e0bcb11. Zero planos de empresa, contas de empresa, decisões administrativas, lançamentos contabilísticos e autorizações fiscais activas. Nenhuma alteração aos registos existentes.

Advisor: 30 informações RLS sem política (nova tabela privada deliberadamente sem acesso directo), 25 avisos preexistentes de funções públicas privilegiadas, 1 aviso preexistente de protecção de palavras-passe. Nenhum novo aviso de função pública privilegiada.

Pendentes: execução dos testes JS preparados, inicialização e criação de subconta por proprietário autorizado em QA isolada, revisão normativa autenticada pelo Super Admin, concorrência, compilação integral e publicação Lovable. Não existe validação independente de cada designação com fonte legal nesta fase. A nova versão do catálogo requer migração controlada; a interface regista propostas/análises, não activa versões nem emissão fiscal.
