import { g2, hyp, nz, ridge, ss, vnoise } from './islandMath';
import { GROUND } from './palette';

/**
 * Ilha Pirata (posto avançado de partida), portada do modelo "Ilha Pirata Low Poly". Coordenadas locais em metros:
 * x para leste, z para o sul; a vila fica perto da origem e o píer sai para +z, rumo ao mar aberto.
 */

/** Colinas da ilha: centro, raio, altura e "dureza" (expoente: menor = base larga e encosta mais íngreme no alto). */
const HILLS: [number, number, number, number, number][] = [
  [-27, -16, 13, 18, 0.8], // maciço principal, a noroeste
  [-15, -27, 9, 8, 0.85], // espigão que desce do maciço para o fundo da ilha
  [3, -31, 12, 12, 0.85], // morro do fundo
  [31, -25, 9, 8.5, 0.85], // cabeça rochosa em volta do forte
  [43, -17, 6, 8, 0.8], // penhasco a leste
  [-40, -1, 7, 8, 0.85], // pontão a oeste
  [-8, -22, 8, 8, 0.85],
  [-46, -12, 6, 7, 0.9],
];

/** Relevo das colinas (antes das máscaras de costa e das áreas planas), em metros. */
function hills(x: number, z: number): number {
  let sum = 0;
  let w = 0;
  for (const [cx, cz, s, a, p] of HILLS) {
    const g = g2(x, z, cx, cz, s);
    sum += a * Math.pow(g, p);
    w = Math.max(w, g);
  }
  if (w < 0.02) return sum;
  // Cristas e lascas: ruído em cristas em três escalas, mais forte no alto das colinas
  const r = 0.55 * ridge(x * 0.085 + 3.1, z * 0.085 - 1.7) + 0.3 * ridge(x * 0.19 - 5.2, z * 0.19 + 2.4) + 0.15 * ridge(x * 0.43 + 8.8, z * 0.43 - 6.3);
  let h = sum + (r - 0.5) * 4.6 * ss(0.08, 0.7, w);
  // Patamares: o alto das colinas sobe em degraus largos (paredões e saliências), sem virar escada regular
  if (h > 3) {
    const st = 1.9 + 0.5 * vnoise(x * 0.07, z * 0.07);
    const q = h / st;
    const f = q - Math.floor(q);
    h += (ss(0.15, 0.85, f) - f) * st * 0.4 * ss(3, 8, h);
  }
  return h;
}

/** Altura do terreno da ilha em coordenadas locais. */
export function pirateHeight(x: number, z: number): number {
  const e = 1 - hyp(x / 54, (z + 6) / 30) + nz(x * 0.5, z * 0.5) * 0.035 - 0.55 * g2(x, z, 16, 30, 9);
  let h = e < 0.13 ? e * 8 - 1.04 : ss(0.13, 0.35, e) * 1.8;
  const m = ss(0, 0.2, e);
  // Ondulação suave nas baixadas (nada de chão de mesa) e as colinas
  h += (vnoise(x * 0.09 + 11, z * 0.09 - 4) - 0.5) * 0.9 * ss(0.2, 0.5, e) + (vnoise(x * 0.23, z * 0.23) - 0.5) * 0.25 * ss(0.2, 0.5, e);
  h += hills(x, z) * m;
  // Praça da vila plana e platô do forte
  h += (1.5 - h) * ss(19, 14, hyp(x, z - 2));
  h += (9.5 - h) * ss(8, 5, hyp(x - 30, z + 22));
  // Trilhas: leito levemente rebaixado, com bordas suaves
  const pd = trailDistance(x, z);
  if (pd < 2.6 && h > 0.3) h -= 0.2 * (1 - ss(0.6, 2.6, pd));
  // Rampa da trilha do forte: sobe por igual do portão dos fundos até a escada do forte
  const [d, t] = alongPath(FORT_TRAIL, x, z);
  if (d < 2.8) h += (1.5 + 7.9 * t - h) * ss(2.8, 1.4, d);
  return h;
}

/** Trilha do forte: do portão dos fundos da paliçada ao pé da escada do portão do forte. */
export const FORT_TRAIL: [number, number][] = [[9.5, -8.3], [13, -12.5], [18, -16], [21.5, -19.5], [24.6, -22]];

/** Distância até a polilinha e a fração (0..1) do comprimento dela no ponto mais perto. */
function alongPath(p: [number, number][], x: number, z: number): [number, number] {
  let best = Infinity;
  let at = 0;
  let acc = 0;
  let total = 0;
  for (let i = 0; i < p.length - 1; i++) total += hyp(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b] = p[i];
    const [c, e] = p[i + 1];
    const vx = c - a;
    const vz = e - b;
    const len = hyp(vx, vz);
    const t = Math.max(0, Math.min(1, ((x - a) * vx + (z - b) * vz) / (len * len)));
    const d = hyp(x - a - t * vx, z - b - t * vz);
    if (d < best) {
      best = d;
      at = (acc + t * len) / total;
    }
    acc += len;
  }
  return [best, at];
}

/** Trilhas: do portão da vila ao píer, a do forte, a da praia oeste (beira da mata) e o ramal leste, que sai da do forte. */
export const WEST_TRAIL: [number, number][] = [[0, 17], [-8, 17], [-14, 16], [-22, 13.5], [-30, 10], [-36, 8]];
export const EAST_TRAIL: [number, number][] = [[9.5, -8.3], [16, -5], [23, -3], [30, -3.5], [36, -5], [38.5, -8]];
const PATHS: [number, number][][] = [[[0, 14], [0, 24]], FORT_TRAIL, WEST_TRAIL, EAST_TRAIL];

/** Distância até a trilha mais próxima, sem ruído (o relevo e as bordas suaves usam esta). */
export function trailDistance(x: number, z: number): number {
  let d = 99;
  for (const p of PATHS) d = Math.min(d, alongPath(p, x, z)[0]);
  return d;
}

/** Distância até a trilha mais próxima (com a borda irregular do modelo). */
export function pathDistance(x: number, z: number): number {
  return trailDistance(x, z) + nz(x * 0.8, z * 0.8) * 0.25;
}

/** Até onde vai a areia da praia (mais larga na praia leste). */
const sandLine = (x: number, z: number) => 1 + 1.8 * ss(14, 30, x) * ss(-16, -6, z);

/** Material do chão (regras de cor do modelo). `slope` é a inclinação (≈ tan do ângulo). */
export function pirateGround(x: number, z: number, h: number, slope: number): number {
  if (h < -0.3) return GROUND.none;
  if (hyp(x, z - 2) < 16.5 && h < 2.2) return GROUND.village;
  if (h > 0.2 && pathDistance(x, z) < 1.3) return GROUND.path;
  if (h < sandLine(x, z) && slope < 0.75) return GROUND.sand;
  if (slope > 0.9 && h > 1.8) return GROUND.rock;
  // Manchas de grama clara e escura, como no modelo (mais clara no alto).
  return 0.35 + nz(x * 0.4, z * 0.4) * 0.3 - h * 0.012 > 0.45 ? GROUND.grassDark : GROUND.grass;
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
