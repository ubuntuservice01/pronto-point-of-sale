# Histórico de exportações fiscais — fase 4.6

Registo append-only por empresa, com utilizador e data do servidor, tipo de relatório, período, formato, nome, SHA-256 e tamanho quando aplicável. Antes de iniciar a descarga ou abrir a impressão, a interface exige confirmação do registo. PDF: hash dos dados, não dos bytes do PDF. Não se regista entrega à AT, conclusão do download ou assinatura digital. Os hashes de ficheiros são declarados pelo cliente; o histórico protege os registos guardados contra alteração normal, mas não autentica os bytes perante a AT. Comprovativos podem ser recuperados pelo proprietário na consulta paginada. RLS por empresa, sem escrita directa e sem alteração/eliminação/truncagem. A RPC regista o utilizador autenticado e recusa acesso sem vínculo owner. Chave de pedido impede duplicação da mesma operação se reutilizada com os mesmos dados. Sem retenção dos ficheiros exportados no servidor. Ficheiros anteriores à implementação não são reconstruídos nem registados retroactivamente. A autorização fiscal não é alterada.

## Dossier de avaliação AT — itens a reunir
- Memória descritiva e versão do software, arquitectura, regras de acesso e isolamento, cópias de segurança e recuperação.
- Demonstração das séries, emissão e protecção dos documentos, regularizações, plano de contas, balancetes e IVA.
- Evidência técnica de testes executados, testes integrados em ambiente autorizado, exemplos com dados fictícios.
- Manual das exportações e histórico, comprovativos SHA-256 e respectivas limitações.
- XSD e regras oficiais da AT, assinatura/certificação e testes de homologação; não substituir pelos de Portugal.
- Aprovação formal da AT antes de activar emissão fiscal oficial.
