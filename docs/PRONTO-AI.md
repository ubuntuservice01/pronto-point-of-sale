# Pronto AI — Assistente de gestão

O Pronto AI é um módulo de consulta e análise, separado do checkout e dos movimentos de stock. A primeira versão responde a perguntas sobre os indicadores do negócio e os produtos com stock baixo.

## Componentes

- Interface: `src/pronto-ai-ui.js` e `src/pronto-ai.css`.
- Navegação: vista `assistant`, disponível para proprietário, gerente, financeiro e responsável de stock.
- Identidade: a chamada é feita com a sessão JWT já autenticada do utilizador.
- Backend: Edge Function `pronto-ai-assistant`, com verificação JWT activa.
- Dados: consultas feitas com o JWT do utilizador, respeitando RLS, associação ao negócio, filial e permissões.
- Modelo: OpenAI Responses API. O pedido usa `store: false`; a chave nunca é enviada ao navegador.

## Configuração obrigatória

No Supabase Dashboard do projecto `prontopos`:

1. Abrir **Edge Functions → Secrets**.
2. Adicionar o segredo `OPENAI_API_KEY` com uma chave da API OpenAI.
3. Guardar. Não colocar esta chave no código, no GitHub ou no navegador.

O modelo predefinido é `gpt-6.2-astra`. Opcionalmente, pode definir `OPENAI_MODEL` como segredo para escolher outro modelo compatível com a API.

A função responde com `ai_not_configured` até existir o segredo `OPENAI_API_KEY`. Os segredos novos ficam disponíveis às Edge Functions sem novo deploy.

## Limites e segurança

- Apenas utilizadores autenticados com papel owner, manager, finance ou stock.
- A função confirma a associação activa e a permissão sobre a filial antes de consultar dados.
- Owner, manager e finance recebem indicadores do relatório; stock recebe apenas informação de inventário.
- Não são enviados nomes, contactos ou outros dados pessoais de clientes/colaboradores.
- A IA não dispõe de ferramentas para criar vendas, alterar preços, mexer no stock, abrir/fechar caixa ou alterar dados fiscais.
- Período de consulta limitado aos últimos 31 dias por pedido.
- Máximo de 12 pedidos por minuto por utilizador e 1.200 caracteres por pergunta (limite por instância da função).
- As respostas são apoio à gestão; não substituem contabilidade nem documentos fiscais certificados.

## Validação antes de lançamento

1. Configurar `OPENAI_API_KEY`.
2. Entrar como proprietário e perguntar pelas vendas e IVA.
3. Entrar como responsável de stock e confirmar que não recebe indicadores financeiros.
4. Testar uma conta sem acesso à filial e confirmar que a função rejeita a consulta.
5. Confirmar que o checkout, stock, caixa e devoluções continuam a funcionar normalmente.
