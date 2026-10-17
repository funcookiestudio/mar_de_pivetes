/**
 * Orçamento de luzes pontuais: cada luz pontual visível na cena entra no shader de todo material iluminado, e o custo
 * por pixel cresce com o número delas (estavam em 11: lanternas do navio, cabine, porão, fogueira, lanterna do
 * jogador...). Aqui as luzes de verdade ficam escondidas e um número fixo de luzes "de serviço" copia as que mais
 * importam para a câmera. O número fixo não muda os shaders (nada recompila quando uma lanterna acende ou apaga).
 * Lógica pura, sem cena.
 */

/** Quantas luzes pontuais entram no shader. */
export const LIGHT_SLOTS = 4;

export interface LightCandidate {
  x: number;
  y: number;
  z: number;
  intensity: number;
  /** Alcance (m); 0 = sem limite. */
  distance: number;
}

/**
 * Índices das luzes escolhidas (até `slots`), da que mais pesa para a que menos: só as acesas e com a câmera dentro do
 * alcance (mais uma folga, para não apagar de repente na borda); entre elas, a de maior intensidade dividida pela
 * distância.
 */
export function pickLights(lights: readonly LightCandidate[], cx: number, cy: number, cz: number, slots: number = LIGHT_SLOTS, margin = 6): number[] {
  const scored: [number, number][] = [];
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    if (l.intensity <= 0) continue;
    const d = Math.hypot(l.x - cx, l.y - cy, l.z - cz);
    if (l.distance > 0 && d > l.distance + margin) continue;
    scored.push([i, l.intensity / (1 + d)]);
  }
  scored.sort((a, b) => b[1] - a[1]);
  return scored.slice(0, slots).map((s) => s[0]);
}
