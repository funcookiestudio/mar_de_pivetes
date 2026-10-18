import { HALF_WORLD, wrapDelta } from '../../core/torus';

/**
 * Posição das 6 ilhas no toro (origem local de cada uma, em metros). Só aqui: `landmarks.ts` lê estes números.
 *
 * Como foram escolhidos (reproduz com `bun scripts/islandLayout.ts`):
 *  - Kraken na origem (0, 0): o "centro" do mundo.
 *  - Posto pirata e Posto da Marinha em lados opostos do toro: (−2048, −2048) e (2046, 2047) (≈ (2048, 2048):
 *    em cada eixo a diferença é ≈ 4096 = W/2, o máximo possível, então a distância pelo caminho mais curto é ≈ 5793 m).
 *    A Marinha ficou 2 m / 1 m deslocada do ponto redondo de propósito: a malha do terreno é de 2 m com diagonais
 *    alternadas, e a muralha da Marinha foi ajustada a essa malha; deslocar o posto por um múltiplo da grade que
 *    preserva a paridade (em relação à posição antiga, (−186, 519)) mantém o chão idêntico ao que ela foi desenhada.
 *  - Caveira, Lua e Vulcão: busca em grade (passo 128 m) das 3 posições que maximizam a MENOR distância entre pares
 *    (`wrapDelta`) com os 3 fixos acima, com folga de ≥ 800 m da emenda (cada ilha com seu alcance dentro de
 *    ±(W/2 − 800)). Menor distância entre pares: 2894 m (Kraken–Marinha); as três novas ficam a ≥ 2902 m de qualquer vizinha.
 *  - O jogo (offline) continua começando atracado no píer pirata: `SPAWN` = vaga do posto pirata, longe do Kraken.
 */
export const LAYOUT_VERSION = 2;

export const LAYOUT: Record<'kraken' | 'pirate' | 'marinha' | 'caveira' | 'lua' | 'volcano', { x: number; z: number }> = {
  kraken: { x: 0, z: 0 },
  pirate: { x: -2048, z: -2048 },
  marinha: { x: 2046, z: 2047 },
  caveira: { x: 704, z: -3136 },
  lua: { x: -3136, z: 704 },
  volcano: { x: -1472, z: 3136 },
};

/** Folga mínima (m) entre o alcance de uma ilha e a emenda do mundo (±W/2). */
export const SEAM_MARGIN = 800;

/** Distância (m) pelo caminho mais curto no toro. */
export function torusDistance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(wrapDelta(a.x, b.x), wrapDelta(a.z, b.z));
}

/** Menor distância entre qualquer par de pontos (∞ com menos de 2). */
export function minPairwiseTorusDistance(pts: readonly { x: number; z: number }[]): number {
  let m = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) m = Math.min(m, torusDistance(pts[i], pts[j]));
  return m;
}

/** Quanto o alcance `reach` de uma ilha em (x, z) invade a faixa proibida junto da emenda (≤ 0 = ok). */
export function seamOverrun(p: { x: number; z: number }, reach: number): number {
  return Math.max(Math.abs(p.x), Math.abs(p.z)) + reach - (HALF_WORLD - SEAM_MARGIN);
}
