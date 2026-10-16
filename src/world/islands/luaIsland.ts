import { hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';

/**
 * Ilha da Lua Minguante, portada do modelo "Ilha Lua Minguante": uma lua crescente de areia e mato (um disco de 40 m
 * menos um círculo de 33 m), com a baía aberta para +x. No lado de dentro da baía, um galeão partido em dois.
 * Coordenadas locais em metros.
 */

/** Campo do crescente (1 no meio da faixa de terra, < 0 no mar e na baía). */
function moonField(x: number, z: number): number {
  return Math.min(1 - hyp(x, z) / 40, (hyp(x - 14, z + 3) / 33 - 1) * 0.9) + nz(x * 0.5, z * 0.5) * 0.03;
}

/** Altura do terreno (mesma forma do modelo). */
export function luaHeight(x: number, z: number): number {
  const e = moonField(x, z) * 2.2;
  if (e < 0.1) {
    const d = 0.1 - e;
    return -(d * 2.2 + d * d * 9);
  }
  return ss(0.1, 0.3, e) * 1.2 + nz(x * 0.6, z * 0.6) * 0.1 + 3.8 * ss(0.45, 0.65, e) * (1 + 0.5 * nz(x * 0.25, z * 0.25));
}

/** Material do chão (regras de cor do modelo). `slope` ≈ tan do ângulo. */
export function luaGround(x: number, z: number, h: number, slope: number): number {
  if (h < -0.3) return GROUND.none;
  if (h < 0.5) return GROUND.wetSand;
  if (h < 1.9) return GROUND.sand;
  if (slope > 0.96) return GROUND.rock;
  return 0.35 + nz(x * 0.4, z * 0.4) * 0.3 + h * 0.05 > 0.5 ? GROUND.grassDark : GROUND.grass;
}

/** Distância normalizada à costa (1 ≈ linha d'água). A costa do modelo fica onde o campo vale ~0,045. */
export function luaShoreRadius(x: number, z: number): number {
  return (1 - moonField(x, z)) / 0.955;
}
