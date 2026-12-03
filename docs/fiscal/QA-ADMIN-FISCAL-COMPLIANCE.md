# Evidência de instalação 7.1

Consulta directa ao Supabase após migração: 14 empresas, 12 activas não arquivadas, 0 autorizações fiscais activas, 0 decisões, 0 documentos fiscais emitidos, 0 lançamentos contabilísticos. RLS activo na nova tabela; acesso directo de authenticated negado, execução anon das duas RPC negada, dois triggers de imutabilidade activos e trigger fiscal_preapproval_lock activo.

Três verificações negativas foram executadas em bloco DO sem sessão (auth.uid() nulo): leitura administrativa rejeitada com admin_required, gravação administrativa rejeitada com admin_required, tentativa sintética de INSERT enabled=true com UUID aleatório que não identifica empresa existente rejeitada pelo trigger com fiscal_preapproval_lock. Nenhum registo persistido. Confirmação posterior das contagens acima. Não se simulou identidade real.

Advisor: 28 informações RLS sem políticas (a nova tabela privada intencionalmente não concede acesso directo), 25 avisos de funções privilegiadas públicas preexistentes e um aviso de protecção contra palavras-passe comprometidas. Nenhum novo aviso de função pública privilegiada.

Testes JS preparados em tests/admin-fiscal-compliance.test.mjs, não executados. Não foram testadas sessões autenticadas, edição simultânea, interface publicada ou a compilação integral. Registo de resposta da AT não constitui homologação. O bloqueio deverá ser substituído por migração controlada apenas após aprovação formal e validação técnica.