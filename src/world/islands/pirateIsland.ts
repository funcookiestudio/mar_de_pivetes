import { g2, hyp, nz, ss } from './islandMath';

/**
 * Ilha Pirata (posto avançado de partida), portada do modelo "Ilha Pirata Low Poly". Coordenadas locais em metros:
 * x para leste, z para o sul; a vila fica perto da origem e o píer sai para +z, rumo ao mar aberto.
 */

/** Altura do terreno da ilha em coordenadas locais (mesma forma do modelo). */
export function pirateHeight(x: number, z: number): number {
  const e = 1 - hyp(x / 54, (z + 6) / 30) + nz(x * 0.5, z * 0.5) * 0.035 - 0.55 * g2(x, z, 16, 30, 9);
  let h = e < 0.13 ? e * 8 - 1.04 : ss(0.13, 0.35, e) * 1.8;
  const m = ss(0, 0.2, e);
  const hl = 18 * g2(x, z, -26, -14, 15) + 13 * g2(x, z, 2, -31, 13) + 9 * g2(x, z, 30, -22, 9) + 5 * g2(x, z, -38, 2, 8) + 6 * g2(x, z, -8, -22, 8);
  h += hl * m + (hl > 2 ? nz(x * 1.3, z * 1.3) * 1.1 * m : 0);
  // Praça da vila plana e platô do forte
  h += (1.5 - h) * ss(19, 14, hyp(x, z - 2));
  h += (9.5 - h) * ss(8, 5, hyp(x - 30, z + 22));
  return h;
}

/** Distância normalizada à elipse da costa (1 ≈ linha d'água). Usada para misturar com o mar procedural. */
export function pirateShoreRadius(x: number, z: number): number {
  return hyp(x / 54, (z + 6) / 30);
}

/** Píer: passarela ao longo da praia (z = 26,5) e quatro dedos rumo ao mar, de 11 m. */
export const PIER = {
  deckY: 0.75,
  walk: { x0: -13, x1: 11, z: 26.5, depth: 3.4 },
  fingers: [-11, -4, 3, 10],
  finger: { z0: 28.2, len: 11, width: 2.2 },
};

/**
 * Vaga do navio: encostado por fora do dedo mais a leste (x = 10), proa para o mar (+z). O navio tem ~6,1 m de boca,
 * mais que o vão entre dois dedos (4,8 m); casco a ~0,6 m do dedo e popa livre da passarela.
 */
export const BERTH = { x: 14.8, z: 35.5, heading: 0 };
