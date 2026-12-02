# 5.4 — Segurança, permissões e isolamento multiempresa

## Implementação
Cada registo operacional deve permanecer associado à empresa que o criou. A função branch_allowed verifica vínculo activo, disponibilidade da empresa/subscrição e horário de acesso (active_member_role), bem como a pertença da filial à empresa. Proprietários mantêm acesso histórico às suas filiais inactivas; colaboradores limitados só consultam filiais activas atribuídas; membros explicitamente sem restrição de filiais mantêm acesso às filiais activas e escopo geral. Perfis kitchen/comanda continuam a utilizar os fluxos próprios, não recebem acesso genérico por member_role. O PIN no cliente não substitui autorização no servidor.

A migração pronto_tenant_isolation_hardening acrescenta 29 chaves estrangeiras compostas (business_id, identificador) a relações antes verificadas apenas pelo identificador. Abrange compras e pagamentos, devoluções, transferências, séries fiscais e pagamentos associados, objectos de auditoria, comandas e outros registos. Preserva as chaves preexistentes e o comportamento de eliminação correspondente. Nenhum registo foi corrigido ou reatribuído. RLS activado na tabela privada pending_product_photos, sem grants directos para clientes. Duas políticas restritivas de leitura acrescentam filtro por filial em documentos fiscais legados e importações. Cinco triggers impedem mudar business_id das preferências, mesmo para utilizador que seja proprietário de duas empresas.

## Evidência efectiva de 02/12/2026
Antes da alteração: 29 relações ID-only verificadas, zero associações cruzadas nos dados existentes; 60/60 tabelas públicas com RLS; uma tabela privada sem RLS.
Depois: 29/29 novas FKs validadas; 60 tabelas públicas e 21 privadas com RLS; zero tabelas sem RLS nesses dois esquemas; zero tabelas com acesso anon directo; zero tabelas privadas com acesso directo authenticated; dois buckets de Storage privados; duas políticas restritivas novas; cinco triggers de identidade. Sem sessão, branch_allowed rejeitou as 16 filiais; auth.uid() era nulo. Auditoria: 629 eventos preservados, 14 cadeias válidas. Zero autorizações fiscais activas. Verificação por catálogo e dados, não teste de cliente autenticado.

## Permissões de referência
- Proprietário: âmbito da própria empresa, administração de colaboradores e filiais; fiscalidade, contabilidade e exportações fiscais.
- Gerente, caixa, stock e financeiro: funções autorizadas no âmbito do vínculo e filiais; verificar as permissões particulares de cada RPC e leitura. Em leitura directa, caixa vê as próprias vendas/sessões; os dados de referência permitidos são limitados pela empresa e filial.
- Comanda/cozinha: funções operacionais próprias; não recebem acesso genérico a módulos financeiros.
- Administradores Ubuntu: administração de plataforma por mecanismos próprios, com controlos e auditoria; não confundir com proprietário de empresa.
- Utilizador sem vínculo, suspenso, fora de horário ou empresa indisponível: não obtém branch_allowed nem member_role operacionais. Os endpoints necessários para recuperação de acesso devem continuar a aplicar as suas autorizações próprias.

## Pendências e limites
Não se simularam JWT de utilizadores reais. Testar em ambiente autorizado com duas empresas fictícias e contas próprias de cada perfil, inclusive a troca de IDs em cada RPC, notificações, acesso a objectos Storage, tentativas de escrita, suspensão, mudança de filial, concorrência e cache/offline. Testar utilizador com dois vínculos e impedir reatribuição das preferências. Testar branch_allowed com filial inactiva, filial alheia, filial nula, utilizador sem vínculo e subscrição expirada. Verificar que nenhuma venda, pagamento ou documento fiscal é criado em empresa errada. Rever todas as funções SECURITY DEFINER, incluindo 25 RPC públicas assinaladas pelo Advisor; o aviso não demonstra por si só uma fuga, mas requer revisão da autorização individual. Não remover acesso legítimo sem testar fluxos. Activar protecção contra palavras-passe comprometidas se disponível no plano, ou implementar controlo equivalente suportado; não foi activada nesta fase. As 25 informações RLS sem política referem-se a tabelas de acesso privado/restrito e devem ser verificadas individualmente. RLS não restringe service_role/admin privilegiado. A autorização fiscal permanece bloqueada até decisão da AT.

Referências Supabase:
https://supabase.com/docs/guides/database/postgres/row-level-security
https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
