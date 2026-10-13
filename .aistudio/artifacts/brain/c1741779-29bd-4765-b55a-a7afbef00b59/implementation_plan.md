# Plano de Investigação e Correção do Sistema de Escavação

O sistema de escavação não está respondendo aos cliques do usuário, apesar dos botões de interface estarem visíveis.

## Etapas de Investigação:
1. **Adicionar Logs de Depuração**:
   - Inserir logs em `src/ship/playerEquipment.ts` (na função `triggerShovelAction`) para confirmar se a ação está sendo disparada.
   - Inserir logs em `src/world/archipelago.ts` (nas funções `actPointer`, `actCenter` e `applyToolAt`) para rastrear o fluxo da interação, raycasting e verificação de distância.

2. **Verificar Lógica de Validação**:
   - Analisar a validação de distância (`horizontalDist > 2.0`) em `actPointer` e `actCenter`.
   - Verificar se o raycasting está retornando uma colisão válida com as malhas do terreno.

3. **Correção**:
   - Com base nos logs, identificar se o problema está na propagação de eventos, na lógica de raycasting ou na restrição de alcance.
   - Implementar a correção necessária.

## Resultados Esperados:
- O sistema de escavação deve responder consistentemente aos cliques do usuário quando estiverem dentro do alcance permitido.
- Logs claros que permitam identificar a causa da falha em caso de futuros problemas.
