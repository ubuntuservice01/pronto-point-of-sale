# 8.12 — Artigo 10: operações proibidas
Fonte: Diploma Ministerial n.º 24/2016, 18 de Março, art. 10, pp. 190–191 do Boletim da República (https://archive.gazettes.africa/archive/mz/2016/mz-government-gazette-series-i-dated-2016-03-18-no-33.pdf). Interpretar com AT a modalidade fiscal aplicável e vigência.
  
| Dispositivo | Proibição resumida | Controlo / estado |
|---|---|---|
| n.º 2 | Emissão sem máquina fiscal apropriada conectada | Barreira SQL de pré-homologação preparada; transporte real PR 107 pendente |
| n.º 3 a) | Vendas/facturação sem papel | Simulador PR 107; detector real e integração pendentes |
| b) | Journaling inexistente/desligado | Diário interno PR 97 instalado segundo verificação anterior; ficheiro por talão e confirmação oficial pendentes |
| c) | Ficheiro de auditoria padrão não gerado no acto | Auditoria encadeada interna existente; formato padrão e geração transaccional pendentes |
| d) | Registo do valor sem documento correspondente | Fluxo operacional actual separado; integração atómica venda/emissão/confirmacão pendente |
| e) | Mudar NUIT do cliente mantendo dados do anterior | Snapshots imutáveis em documentos emitidos; reset/validação da identidade durante preparação por testar |
| f) | Mais de uma cópia fiscal | PR 96/108 em preparação, sem dispositivo real |
| g) | Cópia sem original impresso | PR 96/108 em preparação, requer confirmação autenticada |
| h) | Valor sem discriminação de itens | Linhas obrigatórias existentes; validar completude e reconciliação em QA |
| i) | Alterar estado cancelamento sem evento imprimir associado | Imutabilidade existente, política QA; ligação ao evento fiscal real pendente |
  
## Barreira adicional
SQL impede qualquer activação da autorização, inserção de documento fiscal e alteração de contador enquanto integração não homologada. Funciona independentemente do frontend; nem um valor true inserido pela aplicação ou Super Admin constitui autorização. Pré-condição: nenhuma autorização activa, documento emitido ou contador utilizado; se houver actividade, abortar e rever. Não modifica dados existentes. Não desactiva triggers nem remove controlos actuais. A revogação desta barreira só deve ser feita por migração revista, após integração completa, teste de permissões e homologação; administrador PostgreSQL com poder de DDL continua tecnicamente capaz de alterar esquema. Não criar mecanismo de bypass. Não bloquear indiscriminadamente o sistema operacional existente, que não está autorizado a emitir documentos fiscais: a obrigação de vincular venda e documento fiscal permanece aberta, pelo que não pode ser apresentado como POS fiscal conforme Art. 10.
  
Política JS é apenas matriz QA, não confia em evidência booleana do browser nem é usada para autorizar emissão. Cada condição deve ser comprovada pelo dispositivo/backend autorizado. Sem protocolo AT, não se pode garantir conformidade integral. Testar SQL em rollback, papéis e transacções reais em ambiente isolado; testar hardware e operações end-to-end com as fases anteriores integradas. Sem aplicação em produção neste PR.
