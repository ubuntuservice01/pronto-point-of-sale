# Fase 12 — integração e validação

Integração dos PRs #118–#125 e #127 numa branch de validação; não publicar antes dos testes. RH opcional (#105/#126) mantém dependência separada; não incluir a antiga activação de RH sem reconciliar a evolução do backend. A migração de resumo financeiro por fornecedor aplicada separadamente ainda requer sincronização com o repositório e a ficha do fornecedor.

O teste de browser usa Chrome/Chromium headless, dados fictícios e 5 larguras (320, 390, 768, 1024, 1440 px). Verifica overflow horizontal da página, presença da área principal, controlos, nomes de botões seleccionados, alvo de toque no inventário, limite de 300 linhas e orçamento de 1500 ms de renderização local. Não mede latência de rede, desempenho real de hardware, leitor de ecrã, contraste WCAG integral ou fluxos reais de pagamento/impressão. O teste é ignorado quando Chrome não está instalado; verificar resultados e não confundir skip com aprovação.

Antes de publicar: testar em POS táctil real, tablet e telemóvel; testar teclado e leitor de ecrã, contraste, foco, impressão e ecrã secundário; verificar operações com conta de teste autorizada; validar RH e migrações pendentes; confirmar a publicação e repetir testes de fumo.
