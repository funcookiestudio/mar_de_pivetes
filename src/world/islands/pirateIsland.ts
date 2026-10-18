import { g2, hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';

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
  // Rampa da trilha do forte: sobe por igual do portão dos fundos até a escada do forte
  const [d, t] = alongPath(FORT_TRAIL, x, z);
  if (d < 2.8) h += (1.5 + 7.9 * t - h) * ss(2.8, 1.4, d);
  // Bacia das vagas do píer (só aprofunda)
  const out = Math.max(BASIN.x0 - x, x - BASIN.x1, BASIN.z0 - z, z - BASIN.z1, 0);
  const k = ss(BASIN.edge, 0, out);
  if (k > 0) h = Math.min(h, h + (BASIN.depth - h) * k);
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

/** Trilhas: do portão da vila ao píer e a do forte. */
const PATHS: [number, number][][] = [[[0, 14], [0, 24]], FORT_TRAIL];

/** Distância até a trilha mais próxima (com a borda irregular do modelo). */
export function pathDistance(x: number, z: number): number {
  let d = 99;
  for (const p of PATHS) {
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = p[i];
      const [c, e] = p[i + 1];
      const vx = c - a;
      const vz = e - b;
      const t = Math.max(0, Math.min(1, ((x - a) * vx + (z - b) * vz) / (vx * vx + vz * vz)));
      d = Math.min(d, hyp(x - a - t * vx, z - b - t * vz));
    }
  }
  return d + nz(x * 0.8, z * 0.8) * 0.25;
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

/** Vagas do píer, lado a lado (proa para o mar, +z): uma por jogador pirata (no máximo 9 numa sala de 16). */
export const BERTH_COUNT = 9;
/** Distância (m) entre duas vagas vizinhas: boca do navio (~6,1 m), um dedo (2,2 m) e ~0,5 m de folga de cada lado. */
export const BERTH_SPACING = 10;
/**
 * Vagas dos navios, de leste a oeste: cada uma entre dois dedos do píer, com o casco a ~0,5 m das estacas e a popa
 * livre da passarela. A primeira (`BERTH`) é onde o jogo começa sozinho.
 */
export const BERTHS = Array.from({ length: BERTH_COUNT }, (_, k) => ({ x: +(14.8 - k * BERTH_SPACING).toFixed(2), z: 35.5, heading: 0 }));
export const BERTH = BERTHS[0];

/**
 * Píer: passarela ao longo da praia (z = 26,5) e um dedo de 11 m rumo ao mar de cada lado de cada vaga. As vagas
 * novas (6ª à 9ª) seguem para oeste, por cima da água, sobre estacas.
 */
export const PIER = {
  deckY: 0.75,
  walk: { x0: BERTHS[BERTH_COUNT - 1].x - BERTH_SPACING / 2 - 2, x1: BERTH.x + BERTH_SPACING / 2 + 1.2, z: 26.5, depth: 3.4 },
  fingers: Array.from({ length: BERTH_COUNT + 1 }, (_, k) => +(BERTHS[BERTH_COUNT - 1].x - BERTH_SPACING / 2 + k * BERTH_SPACING).toFixed(2)),
  finger: { z0: 28.2, len: 11, width: 2.2 },
};

/** Bacia dragada das vagas: fundo de pelo menos 5,5 m sob todos os cascos atracados. */
export const BASIN = { x0: PIER.fingers[0] - 1.5, x1: PIER.fingers[BERTH_COUNT] + 1.5, z0: 29, z1: 47, depth: -5.5, edge: 4 };
