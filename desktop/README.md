# Pronto POS para Windows

O instalador x64 usa o Pronto POS publicado em `https://pronto-pos-ubuntu.lovable.app`. A versão publicada deve incluir a integração do botão de recibos. Em cada computador, instale primeiro o controlador da impressora térmica no Windows.

1. Na aba Actions do repositório, abra a execução concluída de **Instalador Pronto POS para Windows** e descarregue **Pronto-POS-Windows-x64**. Extraia o ZIP e execute o instalador.
2. Entre como proprietário na aplicação para Windows. Em **Definições → Talões e impressão**, seleccione a impressora, escolha **Térmico 80 mm** e clique em **Guardar neste computador**.
3. Use **Imprimir teste** para confirmar o papel na janela de impressão. Em seguida, clique em **Imprimir recibo** numa venda confirmada e verifique se sai uma cópia legível.
4. Feche e volte a abrir a aplicação. Confirme que a selecção permanece guardada. Teste também um envio com a impressora desligada e verifique o resultado na fila do Windows. O aviso **Recibo enviado para a fila de impressão** confirma a aceitação do trabalho pelo Windows.

O instalador de teste não tem assinatura digital de distribuição. Para gerar o executável num computador Windows com Node.js 24, execute `npm ci` e `npm run installer` dentro desta pasta.
