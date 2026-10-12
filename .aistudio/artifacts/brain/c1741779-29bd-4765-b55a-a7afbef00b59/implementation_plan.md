# Plano de Correção: Rotação Rápida no Norte (Gimbal Lock/Wrapping)

O problema ocorre porque os valores de ângulo (0-360°) do navio e do vento são interpretados diretamente pela transição CSS de rotação. Quando o valor salta de 359° para 0°, o navegador tenta girar o ícone por toda a circunferência (ou volta rapidamente para o início), criando o efeito visual de "balanço" ou giro rápido.

## Soluções Propostas

1. **Unwrap de Ângulo (Continuous Rotation):**
   - Em vez de usar o valor absoluto `[0, 360)`, usaremos um valor acumulado que não "reseta" ao passar pelo Norte.
   - Implementaremos uma lógica que calcula a menor diferença angular (delta) entre o ângulo atual e o novo ângulo, permitindo que o valor passe de 360° para 361° ou de 0° para -1°.

2. **Hook de Suavização (`useSmoothRotation`):**
   - Criar um hook reutilizável para ambos os ícones (barco e vento) que gerencia o estado da rotação, aplicando a interpolação suave (lerp) e a lógica de unwrap circular.

## Plano de Execução

1. Criar o hook `useSmoothRotation` dentro de `WindCompassHUD.tsx` ou em um arquivo utilitário.
2. Aplicar esse hook ao `headingDeg` (barco) e `dirDeg` (vento).
3. Substituir o uso direto dos valores de rotação nos estilos CSS pelos valores retornados pelo hook.
4. Verificar se a transição CSS ainda é necessária ou se a interpolação via `requestAnimationFrame` já é suficiente para a fluidez desejada.
