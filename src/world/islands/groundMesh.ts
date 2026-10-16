import { baseH } from '../terrain/heightField';
import { toWorld, type Landmark } from './landmarks';

/** Lado da célula da malha do terreno perto do jogador (igual a `CELL` em archipelago.ts). */
const CELL = 2;

/** `baseH` é cara; as construções consultam os mesmos vértices muitas vezes ao serem montadas. */
const cache = new Map<number, number>();
function vh(i: number, j: number): number {
  const k = (i + 32768) * 65536 + (j + 32768);
  let h = cache.get(k);
  if (h === undefined) {
    if (cache.size > 50000) cache.clear();
    h = baseH(i * CELL, j * CELL);
    cache.set(k, h);
  }
  return h;
}

/**
 * Altura do chão como ele é desenhado e pisado: a malha do terreno interpola `baseH` a cada 2 m (mesmos triângulos de
 * `ArchipelagoTerrain.getHeight`), então difere um pouco da função suave da ilha. As construções se apoiam nesta altura
 * para não sobrar fresta entre a base e o chão.
 */
export function meshHeight(x: number, z: number): number {
  const gx = x / CELL;
  const gz = z / CELL;
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const u = gx - i;
  const v = gz - j;
  const ha = vh(i, j);
  const hd = vh(i + 1, j + 1);
  if ((i + j) & 1) {
    const hb = vh(i + 1, j);
    const hc = vh(i, j + 1);
    return u + v <= 1 ? ha + (hb - ha) * u + (hc - ha) * v : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }
  if (v >= u) {
    const hc = vh(i, j + 1);
    return ha + (hc - ha) * v + (hd - hc) * u;
  }
  const hb = vh(i + 1, j);
  return ha + (hb - ha) * u + (hd - hb) * v;
}

/** Menor e maior altura da malha sob um retângulo (centro, giro, meias medidas), amostrado a cada ~1 m. */
export function footprintRange(meshH: (x: number, z: number) => number, x: number, z: number, hw: number, hd: number, ry: number): [number, number] {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const nx = Math.max(1, Math.ceil(hw * 2));
  const nz = Math.max(1, Math.ceil(hd * 2));
  let lo = Infinity;
  let hi = -Infinity;
  for (let a = 0; a <= nx; a++) {
    for (let b = 0; b <= nz; b++) {
      const lx = -hw + (2 * hw * a) / nx;
      const lz = -hd + (2 * hd * b) / nz;
      const h = meshH(x + lx * c + lz * s, z - lx * s + lz * c);
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  }
  return [lo, hi];
}

/** Altura do chão desenhado nas coordenadas locais da ilha `L` (onde as construções e plantas se apoiam). */
export function landmarkGroundY(L: Landmark): (lx: number, lz: number) => number {
  return (lx, lz) => {
    const [x, z] = toWorld(L, lx, lz);
    return meshHeight(x, z);
  };
}
