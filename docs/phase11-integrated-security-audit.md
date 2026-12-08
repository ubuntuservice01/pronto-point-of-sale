# Fase 11 — Auditoria integrada de segurança (início)

Data: 8 de Dezembro de 2026. Base GitHub: ef66d9f6e6af3b4f989eadf084bf9f65fe2acc20. Inspecção do Supabase de produção exclusivamente por leitura; sem testes ofensivos, sem alterações de dados, sem activar fiscalização. O PR #144 da Fase 10.4 é excluído desta intervenção.

## Inventário verificado na configuração instalada

- 68 tabelas public, 56 pronto_private: todas com RLS activo. Nenhum grant directo SELECT/INSERT/UPDATE/DELETE a anon nestes esquemas; nenhum a authenticated nas 56 tabelas privadas. 58 tabelas public têm pelo menos um desses privilégios authenticated, sujeitos a RLS. Seis tabelas públicas têm privilégios de escrita, incluindo preferências/document_settings/perfil; revisar as políticas específicas.
- 30 políticas staff_branch_scope são RESTRICTIVE, não permissivas. As políticas de vendas, caixa, produtos, lotes e devoluções combinam limites de perfil e filial. A função branch_allowed exige identidade, associação activa, subscrição, controlo de acesso e filial autorizada. Verificação por metadados não prova ausência de falhas em RPC.
- Uma view public, pronto_hr_salary_balances, tem security_invoker=true, sem SELECT anon.
- Security Advisor: 60 avisos INFO de RLS sem políticas (56 tabelas privadas + 4 públicas); ausência de política com RLS e ausência de grants privados é um comportamento de negação por defeito, não abrir acesso para silenciar o aviso. 12 funções SECURITY DEFINER acessíveis anon (2 menus/tabelas públicas + 10 APIs QR); 61 acessíveis authenticated, incluindo as públicas. Os avisos não são prova de 73 vulnerabilidades. Inventariar e verificar cada entrada; preservar acesso público intencional, tokens e checks de cada endpoint.
- Aviso de protecção de palavras-passe comprometidas desactivada. Verificar disponibilidade no plano e activar de forma controlada no Auth. Não alterado nesta auditoria.
- Consulta de integridade: zero linhagens de regras Rewards com versões em várias filiais e zero mesas verificadas com membros distintos na base consultada. Isto não exclui o risco no código.
- Todos os RPC Restaurante/Cozinha examinados por metadados têm search_path vazio; os RPC staff examinados não são executáveis anon.

## Achados de código e correcção candidata

1. Prioridade alta: pronto_restaurant_loyalty(..., 'configure', ...) verifica owner/manager de uma filial, mas modifica loyalty_programs por business_id. Um gerente limitado a uma filial não deve alterar o estado de toda a empresa. A correcção exige branch_allowed(business,NULL) além do perfil autorizado.
2. Prioridade alta: operação rule calcula versão por business_id/rule_key e insere branch_id da chamada, sem conferir a filial anterior. Pode substituir a linhagem de uma regra de outra filial, excluindo a versão original das consultas de regras activas. A correcção bloqueia revisão/pausa se existir versão da linhagem pertencente a outra filial, incluindo global. Preserva a criação e revisão de regras na própria filial. Não altera registos históricos.
3. Privacidade: snapshot expõe total_members e pontos líquidos da empresa a caixa e gerente restrito. A correcção retorna null para totais globais excepto proprietário/gerente com âmbito global; mantém visitas da filial e o indicador de programa activo. UI mostra métricas e configuração global só com autorização explícita do servidor. Decisão conservadora de RBAC sujeita a revisão.
4. Próxima verificação: require_branch isoladamente apenas impõe restrição a uma associação existente não-owner com lista de filiais. Não é um verificador de associação activa por si só. Rever todos os chamadores antes de mudar semântica (impacto noutros módulos). Verificação presencial de dois clientes numa mesa necessita teste de concorrência entre sessões; o check existente não serializa explicitamente por mesa. Ainda não corrigido.
5. Verificar campanhas de fidelização, sessão QR/rotação/expiração, limites de frequência, JWT revogados, permissões dos papéis, acesso de storage, notificações, manipulação de preços e fiscalidade antes de fechar Fase 11. Nenhuma conclusão de segurança integral ou homologação fiscal.

## Testes

Testes de regressão isolados de alterações globais, versões cruzadas, privacidade de agregados, revisão local e permissões; teste full schema com dois negócios, duas filiais, gerente restrito, produto permitido e produtos proibidos, leitura RLS e RPC. CI cria migração descartável a partir de supabase/staged/restaurant_security_phase11_scope.sql. O full schema principal reconstrói o histórico do repositório, não todos os scripts fiscais históricos guardados em docs/sql. Não declarar equivalência integral com produção. Testes pendentes de execução. Sem merge, instalação ou publicação.

## Referências de verificação

- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Linter RLS sem políticas: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- RPC anon: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
- RPC authenticated: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
- Auth: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
