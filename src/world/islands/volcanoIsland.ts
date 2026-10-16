import { g2, hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';

/**
 * Ilha do Vulcão, portada do modelo "Ilha do Vulcão Low Poly": a parte oeste baixa e verde com a vila e o farol, um
 * canal no meio (a ponte de corda o atravessa) e a parte leste com o vulcão, a cratera de lava e três rios de lava;
 * duas ilhotas. Coordenadas locais em metros.
 */

/** Centro da cratera do vulcão (local). */
export const CRATER = { x: 30, z: -8, lavaY: 14.95, lavaR: 3.3 };

/** Rios de lava (polilinhas do modelo), da cratera para baixo. */
export const LAVA_RIVERS: [number, number][][] = [
  [[30, -8], [29, -2], [27.5, 4], [26.5, 9], [26, 13]],
  [[30, -8], [32, -3], [34.5, 3], [36, 8], [37, 12]],
  [[28, -9], [22, -11], [16, -12], [11, -11], [8, -9]],
];

/** Distância até o rio de lava mais próximo (com a borda irregular do modelo). */
export function lavaDistance(x: number, z: number): number {
  let d = 99;
  for (const p of LAVA_RIVERS) {
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = p[i];
      const [c, e] = p[i + 1];
      const vx = c - a;
      const vz = e - b;
      const t = Math.max(0, Math.min(1, ((x - a) * vx + (z - b) * vz) / (vx * vx + vz * vz)));
      d = Math.min(d, hyp(x - a - t * vx, z - b - t * vz));
    }
  }
  return d + nz(x * 1.1, z * 1.1) * 0.15;
}

/** Campo das quatro massas de terra (oeste, leste e duas ilhotas), com o canal cavado entre as duas maiores. */
function fields(x: number, z: number): { e: number; eA: number; eB: number } {
  const eA = 1 - hyp((x + 28) / 30, (z - 6) / 22);
  const eB = 1 - hyp((x - 28) / 27, (z + 6) / 27);
  const e3 = 1 - hyp((x + 6) / 9, (z + 30) / 3.5);
  const e4 = 1 - hyp((x - 46) / 10, (z - 28) / 3.5);
  const e = Math.max(eA, eB, e3, e4) + nz(x * 0.5, z * 0.5) * 0.03 - 0.9 * g2(x, z, 0, 2, 4.5);
  return { e, eA, eB };
}

/** Altura do terreno (mesma forma do modelo). */
export function volcanoHeight(x: number, z: number): number {
  const { e, eA, eB } = fields(x, z);
  let h = e < 0.1 ? e * 9 - 0.9 : ss(0.1, 0.25, e) * 1.2;
  const m = ss(-0.05, 0.2, eB);
  h += 4.2 * g2(x, z, -37, -7, 7) + 2.3 * g2(x, z, -21, -6, 8) + 1.6 * g2(x, z, -44, 0, 6) * ss(0, 0.2, eA);
  const r = hyp(x - CRATER.x, z - CRATER.z);
  const cn = r < 26 ? 26 * Math.pow(1 - r / 26, 1.4) : 0;
  let c = cn + 1.6 * ss(9, 6, r);
  if (r < 6) c = 13.5 + (cn + 1.6 - 13.5) * ss(2.8, 6, r);
  h += (c + (c > 3 ? nz(x * 1.2, z * 1.2) * 1.2 * ss(3, 8, c) : 0)) * m;
  // Leitos dos rios de lava, um pouco cavados na encosta
  if (h > 3) h -= 0.8 * (1 - ss(0, 1.8, lavaDistance(x, z)));
  return h;
}

/** Material do chão (regras de cor do modelo). `slope` ≈ tan do ângulo. */
export function volcanoGround(x: number, z: number, h: number, slope: number): number {
  if (h < -0.3) return GROUND.none;
  const d = lavaDistance(x, z);
  const v = hyp(x - CRATER.x, z - CRATER.z);
  if (h > 2 && d < 1.3) return GROUND.lava;
  if (h > 2 && d < 2.3) return GROUND.lavaCrust;
  if (v < 3.6 && h < 15.8) return GROUND.lava;
  if (v < 27 && h > 13) return GROUND.ash;
  if (v < 27 && h > 2 && (h > 7 || slope > 1.0)) return nz(x * 0.4, z * 0.4) > 0 ? GROUND.scoria : GROUND.moss;
  if (h < 1.6) return GROUND.sand;
  if (slope > 0.98 && h > 3) return GROUND.rock;
  return 0.35 + nz(x * 0.4, z * 0.4) * 0.3 + h * 0.02 > 0.5 ? GROUND.grassDark : GROUND.grass;
}

/** Distância normalizada à costa (1 ≈ linha d'água: o campo vale 0,1 na costa do modelo). */
export function volcanoShoreRadius(x: number, z: number): number {
  return (1 - fields(x, z).e) / 0.9;
}
