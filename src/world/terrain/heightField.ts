import { clamp } from '../../core/math';
import { TP } from './terrainParams';

const sstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Deslocamento de seed procedural do mundo
let SX = 0;
let SZ = 0;

export function getTerrainSeedOffset() {
  return { x: SX, z: SZ };
}

export function setTerrainSeedOffset(sx: number, sz: number) {
  SX = sx;
  SZ = sz;
}

// Função pura de hash para geração procedural determinística
export function terrainHash(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Value Noise 2D suave
export function terrainNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = terrainHash(xi, yi);
  const b = terrainHash(xi + 1, yi);
  const c = terrainHash(xi, yi + 1);
  const d = terrainHash(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Fractal Brownian Motion (FBM)
export function terrainFbm(x: number, z: number, octaves: number): number {
  let a = 1;
  let f = 1;
  let s = 0;
  let n = 0;
  for (let k = 0; k < octaves; k++) {
    s += terrainNoise(x * f + k * 17.3, z * f - k * 9.1) * a;
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

/**
 * Função de altura base procedural: pura e determinística em (x, z).
 */
export function baseH(x: number, z: number): number {
  let wx = x + SX, wz = z + SZ;
  const qx = terrainNoise(wx * TP.warpFreq + 11.7, wz * TP.warpFreq - 5.3) - 0.5;
  const qz = terrainNoise(wx * TP.warpFreq - 31.1, wz * TP.warpFreq + 17.9) - 0.5;
  wx += qx * 2 * TP.warpAmp; wz += qz * 2 * TP.warpAmp;
  const h0 = (terrainFbm(wx * 0.0045, wz * 0.0045, 3) - 0.55) * 80;
  let h: number;
  if (h0 >= 0) {
    h = h0 * (TP.shelfSlope + (1 - TP.shelfSlope) * sstep(TP.shelfRange, 3 * TP.shelfRange, h0));
  } else {
    const m = -h0;
    const m2 = m * (TP.seaSlope + (1 - TP.seaSlope) * sstep(TP.seaRange, 3 * TP.seaRange, m));
    h = -16 * (1 - Math.exp(-m2 / 9));
  }
  const w = sstep(TP.detailStart, TP.detailFull, h);
  h += (terrainFbm(wx * 0.022 + 300, wz * 0.022 - 300, 3) - 0.5) * 22 * w;
  h -= sstep(0.58, 0.7, terrainFbm(wx * 0.035 - 77, wz * 0.035 + 55, 2)) * w * 9;
  return h;
}
