# Evidência de QA — 7.2

Implementação UI: b456c4ec97786474907ecae4fc6b55e39a9c845d. Migração: 173348f951e259a148a2ef6f40d28a4b3983cf80.

Executado no Supabase, sem sessão de utilizador e sem dados reais de teste: quatro verificações positivas do validador (standard 1600, reduced 500, exempt 0 e out_of_scope 0 com motivo); seis negativas (standard 1700, reduced 800, custom 1200, isenção sem motivo, fora do âmbito com taxa 500, data anterior à vigência do catálogo). Duas chamadas administrativas sem sessão rejeitadas. Dois INSERT inválidos com UUIDs sintéticos rejeitados antes da persistência (configuração 1200 e categoria custom). Total: 14 verificações executadas sem falha. Nenhuma alteração operacional persistida.

Catálogo: quatro revisões iniciais; zero configurações de empresa, regras de categoria ou produtos com tratamento explícito; três triggers activos de validação; duas funções de cálculo com validação; RLS activo, sem acesso directo autenticado à tabela e sem execução anónima da programação. Zero autorizações fiscais activas, documentos fiscais emitidos e lançamentos contabilísticos.

Advisor: 29 informações RLS sem política, incluindo tabela privada intencionalmente sem acesso directo; 25 avisos preexistentes de funções públicas privilegiadas; um aviso preexistente de protecção de palavras-passe. Nenhum novo aviso de função privilegiada pública.

Não foram executados testes de interface/JS, venda integral, preço líquido, agendamento autenticado, actualização simultânea ou publicação Lovable. A validade legal por produto, a revisão dos regimes fiscais legados, bases tributáveis reduzidas, e eventuais mecanismos de cancelamento de futuras revisões antes da vigência exigem avaliação adicional. Não programar alteração legal sem validar previamente a legislação e a migração de configurações afectadas. A vigência inicial de 2023 é o início do catálogo de referência, não a data de criação de cada isenção legal. A aprovação AT permanece pendente.
