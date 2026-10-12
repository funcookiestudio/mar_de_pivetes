# Plano de Melhoria: Distribuição de Flora e Pedras

O objetivo é refinar o sistema atual de flora para garantir que plantas apenas cresçam em áreas de grama, e que pedras sejam distribuídas tanto em grama quanto em areia, evitando sobrecarga visual e garantindo uma distribuição natural.

## Etapas do Plano

1.  **Mapeamento de Biomas no `FloraManager`**
    *   Adicionar lógica no `FloraManager` para detectar o tipo de terreno (grama, areia) com base na altitude (reutilizando a lógica de `archipelago.ts`).
    *   Criar uma função helper `getBiomeType(h: number): 'grass' | 'sand' | 'rock' | 'other'`.

2.  **Ajuste de Distribuição e Densidade**
    *   Refatorar `populateChunk` para:
        *   Aplicar limites de densidade diferentes para plantas e pedras.
        *   Restringir plantas estritamente a `grass`.
        *   Permitir pedras em `grass` e `sand`.
    *   Implementar um "jitter" (desvio aleatório) baseado em ruído para criar aglomerados naturais, em vez de distribuição puramente uniforme.

3.  **Otimização de Performance (Evitar Sobrecarga)**
    *   Implementar um limite máximo de objetos por chunk (`maxObjectsPerChunk`).
    *   Ajustar a densidade de spawn baseada no tipo de planta/pedra.

---
**Aguardando seu ok para proceder com a implementação.**
