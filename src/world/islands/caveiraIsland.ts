import { g2, hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';

/**
 * Ilha da Caveira, portada do modelo "Ilha da Caveira": corpo de selva com um lago-pântano no meio, cauda de areia a
 * sudoeste, atol em anel a sudeste e, ao norte, a rocha da caveira sobre um platô. Coordenadas locais em metros
 * (x para leste, z para o sul); a caveira olha para +z.
 */

/** Centro da caveira (local). */
export const SKULL = { x: 8, z: -26 };
/** Lago-pântano do meio da ilha (centro e raio), com a superfície em `y`. */
export const LAKE = { x: -4, z: -4, r: 9, y: 1 };

/** Campo do corpo principal (1 no centro, 0 na borda da elipse). */
function bodyField(x: number, z: number): number {
  const u = (x - 6) * 0.94 - (z + 12) * 0.343;
  const v = (x - 6) * 0.343 + (z + 12) * 0.94;
  return 1 - hyp(u / 34, v / 26);
}

/** Campo da ilha: corpo, cauda de areia e atol em anel (o maior dos três). */
function islandField(x: number, z: number): number {
  const u = (x + 22) * 0.71 - (z - 18) * 0.71;
  const v = (x + 22) * 0.71 + (z - 18) * 0.71;
  const tail = 1 - hyp(u / 24, v / 6.5);
  const ring = (1 - Math.abs(hyp((x - 34) / 15, (z - 30) / 12) - 0.78) * 5) * 0.9;
  return Math.max(bodyField(x, z), tail, ring) + nz(x * 0.5, z * 0.5) * 0.03;
}

/** Altura do terreno (mesma forma do modelo). */
export function caveiraHeight(x: number, z: number): number {
  const e = islandField(x, z);
  if (e < 0.1) {
    const d = 0.1 - e;
    return -(d * 5 + d * d * 18);
  }
  const em = bodyField(x, z) + nz(x * 0.5, z * 0.5) * 0.03;
  let h =
    ss(0.1, 0.28, e) * 1.4 +
    nz(x * 0.6, z * 0.6) * 0.1 +
    4.5 * ss(0.38, 0.7, em) * (1 + 0.6 * nz(x * 0.2, z * 0.2)) +
    (4 * g2(x, z, -8, -14, 9) + 3 * g2(x, z, 24, -4, 8)) * ss(0.3, 0.5, em);
  h -= 5.5 * g2(x, z, LAKE.x, LAKE.z, 6) * ss(0.3, 0.5, em);
  // Platô sob a caveira
  h += (5 - h) * ss(22, 12, hyp(x - SKULL.x, z - SKULL.z));
  // O fundo do lago fica acima do mar (o lago tem a própria água)
  if (hyp(x - LAKE.x, z - LAKE.z) < LAKE.r + 1) h = Math.max(h, 0.15);
  return h;
}

/** Trilhas: da praia até a caveira, passando pelos totens, e o ramal até o lago. */
const PATHS: [number, number][][] = [
  [[8, -11], [9, -5], [8, 0], [7, 6], [8, 12]],
  [[8, -3], [2, -4], [-2, -4]],
];

export function caveiraPathDistance(x: number, z: number): number {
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

/** Material do chão (regras de cor do modelo). `slope` ≈ tan do ângulo. */
export function caveiraGround(x: number, z: number, h: number, slope: number): number {
  if (h < -0.3) return GROUND.none;
  if (h < 1.5 && hyp(x - LAKE.x, z - LAKE.z) < 10) return GROUND.swamp;
  if (h > 0.5 && caveiraPathDistance(x, z) < 1.2) return GROUND.path;
  if (h < 0.5) return GROUND.wetSand;
  if (h < 1.8) return GROUND.sand;
  if (hyp(x - SKULL.x, z - SKULL.z) < 13 && h > 4) return GROUND.boneRock;
  if (slope > 0.96 && h > 2.5) return GROUND.cliff;
  return 0.3 + nz(x * 0.4, z * 0.4) * 0.3 + h * 0.06 > 0.5 ? GROUND.jungleDark : GROUND.jungle;
}

/** Distância normalizada à costa (1 ≈ linha d'água), para misturar com o mar procedural. */
export function caveiraShoreRadius(x: number, z: number): number {
  return (1 - islandField(x, z)) / 0.9;
}
