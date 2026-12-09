# Rotas Boss

App pessoal de rotas de entrega (Shopee, Amazon, Mercado Livre, Shein…). Funciona no celular (iPhone e Android) pelo navegador e pode ser instalado na tela inicial.

**Abrir:** https://kevinbossgt.github.io/rotas/

## Como usar
1. **Chat:** mande as planilhas do dia pelo 📎 (pode mandar várias plataformas) ou cole endereços, um por linha.
2. **Montar rota:** sai de casa, agrupa endereços vizinhos para entregar a pé, evita voltar na mesma rua, respeita janelas de horário ("8h-12h") e horário comercial (sala, loja).
3. **Carga:** escaneie a etiqueta → o app mostra a parada e onde colocar no carro; marque o tipo (caixa grande, envelope, frágil…).
4. **Rota:** Waze por parada, Maps em trechos, ✓ Entregue / ✕ Não entregue, 📍 Reotimizar daqui.
5. **Semana:** resumo por dia e plataforma para conferir antes da nota fiscal.

## Memória no Google Sheets (opcional)
O app grava os endereços (rua, nº, complemento, tipo, bairro, CEP, cidade, ponto onde você entregou, lado par/ímpar, notas) e o histórico de entregas na **sua** planilha.
1. Crie uma planilha em https://sheets.new
2. **Extensões › Apps Script**, apague o conteúdo e cole `apps-script/Code.gs`
3. Troque `SENHA` por uma senha sua e salve
4. **Implantar › Nova implantação › App da Web** — Executar como: **Eu** · Quem pode acessar: **Qualquer pessoa** → autorize
5. Copie o link que termina em `/exec` e cole em **Ajustes › Google Sheets** junto com a senha → **Testar e salvar**

## Privacidade
O código deste repositório é público, mas **nenhuma planilha ou endereço de cliente vem para cá**: os dados ficam no celular e na sua planilha Google.
