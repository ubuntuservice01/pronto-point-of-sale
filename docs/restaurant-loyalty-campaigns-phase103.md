# Pronto Rewards — Fase 10.3: campanhas personalizadas

## Âmbito
- **Regresso:** cliente previamente verificado, sem nova visita paga durante X dias.
- **Frequência:** N visitas pagas da mesma filial numa janela de X dias.
- **Aniversário:** correspondência apenas de dia e mês, capturados no QR com consentimento separado e revogável.
- **Benefícios:** apenas não monetários (`kind=benefit`), previamente criados no catálogo. Não se alteram documentos fiscais, caixa, stock ou IVA.
- **Consentimento:** toda a elegibilidade requer consentimento de marketing actualmente válido; aniversário também exige consentimento de aniversário. Sem consentimento, a oferta não aparece no QR e o pedido não é permitido.
- **Segurança:** bloqueio no servidor para pedidos de benefícios associados a campanhas, mesmo que alguém descubra o ID da recompensa. Tenant e filial sempre verificados; tabelas privadas com RLS e sem acesso pelo Data API.
- **Gestão:** proprietário/gerente cria campanhas **desactivadas** e decide quando activar. Caixa pode apenas consultar. Painel mostra contagem de clientes elegíveis, nunca números de telefone, aniversários ou listas de clientes.
- **Comunicações:** **não existem SMS/WhatsApp automáticos** nesta entrega. Ofertas disponíveis apenas na sessão QR protegida. Não há pontuação extra, alteração automática de preço nem conversão de pontos em dinheiro.

## Testes de aceitação
1. Campanhas por regresso, frequência e aniversário identificam apenas clientes elegíveis.
2. Consentimento de marketing revogado impede oferta; aniversário requer consentimento específico.
3. Um cliente não elegível não pode solicitar uma recompensa de campanha, mesmo que tenha ID.
4. Outros negócios e funcionários sem perfil de gestão não podem criar nem alterar campanhas.
5. A publicação requer CI geral, PostgreSQL 16, esquema Supabase descartável e validação no Lovable.
6. Não activar campanhas na produção antes de ensaio operacional numa empresa com Restaurante Premium autorizado.

## Notas de rollout
A configuração do GRUPO UTEU não deve ser alterada automaticamente. O Restaurante Premium da filial Principal continua sujeito a autorização pela função própria do Super Admin. A criação desta migração não configura nem activa campanhas para nenhuma empresa.

A Fase 10.3 não inclui motor de envio de mensagens, campanhas monetárias, automatização de brindes no stock nem descontos fiscais.
