# Evidência de testes — fase 5.5

Código testado: f776f346ba6c4c99a100c1667c5799e1b778c85a. Node v22.16.0.

Os ficheiros scripts/build-metadata.mjs, src/software-build.js, src/software-version.js e tests/software-version.test.mjs foram reproduzidos localmente e os respectivos Git blob hashes confirmados contra o commit. `node --test tests/software-version.test.mjs`: 4 testes, 4 aprovados, 0 falhas. Vector SHA-256; identificação honesta sem compilação; identidade por conteúdo; detecção de ficheiros alterados, ausentes e adicionais.

Os ficheiros scripts/build.mjs e scripts/verify-build.mjs também foram confirmados pelos respectivos Git blob hashes. Executados com uma árvore de teste mínima (não o repositório completo): geração de manifesto, verificação de inventário, confirmação do cache correspondente, rejeição de ficheiro modificado e rejeição de ficheiro ausente. Sem Git na árvore de teste, revision=null, como previsto. Estes testes não constituem publicação nem validação da aplicação completa.

Pendentes: compilação do repositório integral, testes de integração e navegador, verificação da distribuição realmente publicada no Lovable, arquivo independente do manifesto dessa entrega e aprovação formal pela AT. Nenhuma alteração da autorização fiscal ou da base de dados foi efectuada nesta fase.
