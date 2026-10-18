import { clamp } from '../../core/math';
import { wrap } from '../../core/torus';
import { TP } from './terrainParams';
import { applyLandmarks } from '../islands/landmarks';

export const sstep = (a: number, b: number, x: number): number => {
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
 * Ilhas procedurais: pausadas até segunda ordem. Desligadas, o relevo procedural é só o fundo do mar aberto e
 * sobram as ilhas desenhadas (`landmarks.ts`). Os testes do gerador ligam de volta com `setProceduralIslands(true)`.
 */
let PROCEDURAL_ISLANDS = false;

export function setProceduralIslands(on: boolean): void {
  PROCEDURAL_ISLANDS = on;
}

export function proceduralIslands(): boolean {
  return PROCEDURAL_ISLANDS;
}

// Ilha mais próxima de um ponto: t = 1 - distância normalizada (>0 em terra) e altura de pico
const ISLAND = { t: TP.openSea, peak: 0 };

/** t = 1 - distância normalizada ao centro de uma elipse rotacionada (>0 em terra). */
function blobT(dx: number, dz: number, radius: number, ang: number, aspect: number, wobble: number): number {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const u = dx * c + dz * s;
  const v = (-dx * s + dz * c) / aspect;
  return 1 - (Math.sqrt(u * u + v * v) / radius) * wobble;
}

/**
 * Campo de ilhas: no máximo uma ilha por célula de grade (centro, raio, elipse e pico vindos de
 * hash inteiro), costa distorcida por ruído. Só as 9 células vizinhas contam; o máximo de t é
 * contínuo entre células e ilhas vizinhas não se tocam, deixando canais navegáveis.
 */
function islandField(wx: number, wz: number): void {
  if (!PROCEDURAL_ISLANDS) {
    ISLAND.t = TP.openSea;
    ISLAND.peak = 0;
    return;
  }
  const cx = Math.floor(wx / TP.islandCell);
  const cz = Math.floor(wz / TP.islandCell);
  const wobble = 1 + (terrainFbm(wx * TP.coastFreq + 91.7, wz * TP.coastFreq - 47.3, 3) - 0.5) * TP.coastWobble;
  let bestT = TP.openSea;
  let bestPeak = 0;
  for (let iz = cz - 1; iz <= cz + 1; iz++) {
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      const cluster = terrainNoise(ix * TP.clusterScale + 3.1, iz * TP.clusterScale - 8.7);
      const chance = Math.min(TP.chanceMax, Math.max(0, cluster * TP.clusterGain + TP.clusterBias));
      if (terrainHash(ix * 3 + 1, iz * 7 + 2) >= chance) continue;
      const span = 1 - 2 * TP.islandJitter;
      const px = (ix + TP.islandJitter + span * terrainHash(ix * 5 + 3, iz * 11 + 4)) * TP.islandCell;
      const pz = (iz + TP.islandJitter + span * terrainHash(ix * 13 + 5, iz * 17 + 6)) * TP.islandCell;
      const rh = terrainHash(ix * 19 + 7, iz * 23 + 8);
      const radius = TP.islandRadiusMin + (TP.islandRadiusMax - TP.islandRadiusMin) * Math.sqrt(rh);
      const ang = 6.2831853 * terrainHash(ix * 29 + 9, iz * 31 + 10);
      const aspect = TP.islandAspectMin + (1 - TP.islandAspectMin) * terrainHash(ix * 37 + 11, iz * 41 + 12);
      const t = blobT(wx - px, wz - pz, radius, ang, aspect, wobble);
      if (t > bestT) {
        bestT = t;
        bestPeak = TP.islandPeakMin + (TP.islandPeakMax - TP.islandPeakMin) * terrainHash(ix * 43 + 13, iz * 47 + 14);
      }
      // Ilhotas satélites ao redor da ilha principal
      for (let k = 0; k < TP.isletCount; k++) {
        const hk = (ix * 53 + k * 101 + 15) | 0;
        const ia = 6.2831853 * terrainHash(hk, iz * 59 + 16);
        const ir = TP.isletRadiusMin + (TP.isletRadiusMax - TP.isletRadiusMin) * terrainHash(hk + 1, iz * 61 + 17);
        const dist = radius * (TP.isletDistMin + (TP.isletDistMax - TP.isletDistMin) * terrainHash(hk + 2, iz * 67 + 18)) + ir;
        const it = blobT(wx - px - Math.cos(ia) * dist, wz - pz - Math.sin(ia) * dist, ir, ia, 0.6, wobble);
        if (it > bestT) {
          bestT = it;
          bestPeak = TP.isletPeakMin + (TP.isletPeakMax - TP.isletPeakMin) * terrainHash(hk + 3, iz * 71 + 19);
        }
      }
    }
  }
  ISLAND.t = bestT;
  ISLAND.peak = bestPeak;
}

/**
 * Função de altura base procedural: pura e determinística em (x, z).
 */
export function baseH(x: number, z: number): number {
  // Mundo em toro: qualquer imagem (x + k·W) dá a mesma altura que a canônica. Dentro de ±W/2 não muda nada.
  x = wrap(x);
  z = wrap(z);
  let wx = x + SX, wz = z + SZ;
  const qx = terrainNoise(wx * TP.warpFreq + 11.7, wz * TP.warpFreq - 5.3) - 0.5;
  const qz = terrainNoise(wx * TP.warpFreq - 31.1, wz * TP.warpFreq + 17.9) - 0.5;
  wx += qx * 2 * TP.warpAmp; wz += qz * 2 * TP.warpAmp;
  islandField(wx, wz);
  const h0 = ISLAND.t >= 0 ? ISLAND.peak * ISLAND.t : ISLAND.t * TP.seaGradient;
  let h: number;
  if (h0 >= 0) {
    // Praia larga: inclinação suave perto da costa, íngreme só no interior
    h = h0 * (TP.shelfSlope + (1 - TP.shelfSlope) * sstep(TP.shelfRange, 3 * TP.shelfRange, h0));
    // Lagoa: rebaixa o terreno em vales específicos
    const lagoonNoise = terrainFbm(wx * TP.lagoonFreq, wz * TP.lagoonFreq, 2);
    if (h0 > 5 && h0 < 20 && lagoonNoise < 0.4) {
      h -= (0.4 - lagoonNoise) * 15;
    }
  } else {
    const m = -h0;
    const m2 = m * (TP.seaSlope + (1 - TP.seaSlope) * sstep(TP.seaRange, 3 * TP.seaRange, m));
    h = -TP.seaDepth * (1 - Math.exp(-m2 / 9));
  }
  const w = sstep(TP.detailStart, TP.detailFull, h);
  h += (terrainFbm(wx * TP.detailFreq + 300, wz * TP.detailFreq - 300, 4) - 0.5) * TP.detailAmp * w;
  h -= sstep(0.58, 0.7, terrainFbm(wx * TP.pitFreq - 77, wz * TP.pitFreq + 55, 3)) * w * TP.pitDepth;
  // Ilhas desenhadas (posto pirata de partida etc.) ficam em coordenadas fixas do mundo, independentes da seed.
  return applyLandmarks(x, z, h);
}
