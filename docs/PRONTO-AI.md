# Pronto AI — Assistente de gestão

O Pronto AI é um módulo de consulta e análise, separado do checkout e dos movimentos de stock. A primeira versão responde a perguntas sobre os indicadores do negócio e os produtos com stock baixo.

## Componentes

- Interface: `src/pronto-ai-ui.js` e `src/pronto-ai.css`.
- Navegação: vista `assistant`, disponível para proprietário, gerente, financeiro e responsável de stock.
- Identidade: a chamada é feita com a sessão JWT já autenticada do utilizador.
- Backend: Edge Function `pronto-ai-assistant`, com verificação JWT activa.
- Dados: consultas feitas com o JWT do utilizador, respeitando RLS, associação ao negócio, filial e permissões.
- IA: Groq Chat Completions, usando o modelo `openai/gpt-oss-20b` por predefinição.

## Configuração gratuita

1. Criar uma conta no [Groq Console](https://console.groq.com/).
2. Criar uma API key no painel da conta.
3. No Supabase Dashboard do projecto `xgtpvszwzvkwysrswkek`, abrir **Edge Functions → Secrets**.
4. Adicionar `GROQ_API_KEY` com a chave criada no Groq.
5. Opcionalmente, definir `GROQ_MODEL` para outro modelo disponível na conta Groq.

Não é necessário colocar a chave no GitHub, no navegador ou no código do Pronto POS. Não enviar a chave por mensagens. Manter a conta no plano Free; não activar o plano Developer nem adicionar um método de pagamento para esta fase.

O plano gratuito tem limites de utilização que podem mudar e variam por modelo/organização. Consultar os limites actuais no Groq Console. Quando o limite for atingido, o Pronto AI deve aguardar pela reposição da quota; não deve activar pagamentos automaticamente.

A função responde com `ai_not_configured` até existir o segredo `GROQ_API_KEY`. Os segredos ficam disponíveis às Edge Functions sem novo deploy.

## Limites e segurança

- Apenas utilizadores autenticados com papel owner, manager, finance ou stock.
- A função confirma a associação activa e a permissão sobre a filial antes de consultar dados.
- Owner, manager e finance recebem indicadores do relatório; stock recebe apenas informação de inventário.
- Não são enviados nomes, contactos ou outros dados pessoais de clientes/colaboradores.
- A IA não dispõe de ferramentas para criar vendas, alterar preços, mexer no stock, abrir/fechar caixa ou alterar dados fiscais.
- Período de consulta limitado a 31 dias por pedido.
- Máximo de 12 pedidos por minuto por utilizador e 1.200 caracteres por pergunta (limite por instância da função).
- O histórico curto da conversa é enviado em cada pedido; não dependemos de sessões armazenadas no fornecedor.
- As respostas são apoio à gestão; não substituem contabilidade nem documentos fiscais certificados.

## Validação antes de lançamento

1. Configurar `GROQ_API_KEY` nos Secrets do Supabase.
2. Entrar como proprietário e perguntar pelas vendas e IVA.
3. Entrar como responsável de stock e confirmar que não recebe indicadores financeiros.
4. Testar uma conta sem acesso à filial e confirmar que a função rejeita a consulta.
5. Confirmar que o checkout, stock, caixa e devoluções continuam a funcionar normalmente.
