# Plano de Melhoria: Menu Radial

O objetivo é facilitar a seleção de itens externos no menu radial através do analógico.

## Passos
1. Ajustar o threshold `isOuter` na função `updateRadialSelectionByDirection` em `src/ui/radialOrders.ts` de 138 para aproximadamente 105, tornando a transição para o anel externo mais acessível a partir do centro.
2. Testar e validar se o analógico agora responde melhor ao movimento do centro para a borda externa.

feedback: true
