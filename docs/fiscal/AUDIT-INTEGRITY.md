# 5.2 — Integridade e rastreabilidade de auditoria

## Arquitectura
Os eventos de public.pronto_audit_events conservam os seus valores originais. Cada empresa possui uma cadeia SHA-256 separada em pronto_private.audit_chain_seals e um contador/hash final em pronto_private.audit_chain_heads. A instalação bloqueia escritas concorrentes durante a selagem dos registos existentes, ordenados por data original e ID. São marcados legacy=true. Novos eventos são selados na mesma transacção, em sequência de inserção (não de data do evento); bloqueio da linha de referência final serializa escritores por empresa. O hash inclui versão, empresa, sequência, hash anterior, ID, actor, tipo, payload original, instante original UTC, indicador legacy e instante da selagem UTC. O algoritmo v1 depende da representação JSONB de PostgreSQL; validar novamente antes de mudanças de versão do motor ou restauração.

A função de verificação reconcilia os eventos, os selos, a numeração contínua, os hashes anteriores, os hashes recalculados e a referência final numa leitura consistente. Devolve contagens, primeira sequência inválida quando disponível e hash final; não divulga payloads. A verificação exige proprietário autenticado. Tabelas privadas com RLS sem acesso directo; bloqueio de UPDATE/DELETE/TRUNCATE dos selos e DELETE/TRUNCATE da referência final. A referência final é actualizada apenas pela função interna de selagem. Não se alteram permissões de emissão fiscal.

## Evidência de instalação
629 eventos existentes selados nas 14 empresas. Verificação executada directamente no banco: 14/14 empresas válidas, zero selos inválidos, zero eventos sem selo, zero empresas autorizadas a emitir oficialmente. Sem alterações a eventos preexistentes. Não se afirma que a integridade histórica anterior à migração foi validada.

## Utilização
Menu Auditoria > Verificar integridade agora. Guardar resultado JSON fora do sistema, num local com controlo de acesso e conservação independente. O resultado reflecte o instante verificado, não a actividade posterior. Uma divergência requer análise antes de confiar no histórico.

## Limitações e QA
A cadeia detecta inconsistências de dados e lacunas, incluindo remoção de cauda quando a referência final permanece intacta. Não impede um administrador privilegiado de reescrever eventos, selos e referência final em conjunto. O comprovativo externo é um ponto de comparação independente, não uma assinatura digital nem um serviço de ancoragem automática. Não há comparação automática de checkpoints históricos ou alerta em tempo real. A verificação integral tem custo proporcional ao histórico; avaliar desempenho e paginação de verificação quando crescer. Testar concorrência, rollback, novos eventos, acesso entre empresas e interface numa instalação isolada autorizada. Não provocar alterações artificiais em registos reais. Não equivale à homologação da AT.
