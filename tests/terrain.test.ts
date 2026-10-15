import { afterEach, describe, expect, it } from 'vitest';
import {
  baseH,
  getTerrainSeedOffset,
  setTerrainSeedOffset,
  terrainFbm,
  terrainHash,
  terrainNoise,
} from '../src/world/terrain/heightField';

describe('world/terrain/heightField', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('terrainHash é determinístico e fica em [0, 1)', () => {
    expect(terrainHash(3, 7)).toBe(terrainHash(3, 7));
    for (let i = -20; i < 20; i++) {
      const h = terrainHash(i, i * 3 - 1);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it('terrainNoise coincide com o hash nos vértices inteiros e é contínuo', () => {
    expect(terrainNoise(4, 9)).toBeCloseTo(terrainHash(4, 9), 12);
    expect(Math.abs(terrainNoise(4.0001, 9) - terrainNoise(4, 9))).toBeLessThan(1e-3);
  });

  it('terrainFbm fica normalizado em [0, 1]', () => {
    for (let i = 0; i < 50; i++) {
      const v = terrainFbm(i * 1.37, i * -0.71, 5);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('baseH é pura: mesma entrada, mesma altura', () => {
    expect(baseH(123.4, -567.8)).toBe(baseH(123.4, -567.8));
  });

  it('o deslocamento de seed muda o relevo e pode ser restaurado', () => {
    const a = baseH(200, 300);
    setTerrainSeedOffset(1234, -5678);
    expect(getTerrainSeedOffset()).toEqual({ x: 1234, z: -5678 });
    expect(baseH(200, 300)).not.toBe(a);
    setTerrainSeedOffset(0, 0);
    expect(baseH(200, 300)).toBe(a);
  });

  it('o mundo tem mar e terra numa amostra ampla', () => {
    let sea = 0;
    let land = 0;
    for (let x = -2000; x <= 2000; x += 100) {
      for (let z = -2000; z <= 2000; z += 100) {
        if (baseH(x, z) > 0) land++;
        else sea++;
      }
    }
    expect(sea).toBeGreaterThan(0);
    expect(land).toBeGreaterThan(0);
  });
});

describe('world/terrain/terrainGlsl', () => {
  it('o GLSL usa os mesmos parâmetros e hashes de ilha que baseH', async () => {
    const { TERRAIN_GLSL } = await import('../src/world/terrain/terrainGlsl');
    const { TP } = await import('../src/world/terrain/terrainParams');
    for (const v of [
      TP.warpAmp, TP.islandCell, TP.islandJitter, TP.clusterScale, TP.clusterGain, TP.chanceMax, TP.islandRadiusMin, TP.islandAspectMin,
      TP.islandPeakMin, TP.coastFreq, TP.coastWobble, TP.seaDepth, TP.seaGradient, TP.openSea,
      TP.isletDistMin, TP.isletRadiusMin, TP.isletPeakMin,
      TP.lagoonFreq, TP.detailFreq, TP.detailAmp, TP.pitFreq, TP.pitDepth,
    ]) {
      expect(TERRAIN_GLSL).toContain(v.toFixed(5));
    }
    expect(TERRAIN_GLSL).toContain('tNoise(float(ix) *');
    expect(TERRAIN_GLSL).toContain('tHash(ix * 3 + 1, iz * 7 + 2)');
    expect(TERRAIN_GLSL).toContain('tHash(ix * 43 + 13, iz * 47 + 14)');
    expect(TERRAIN_GLSL).toContain('tHash(hk + 3, iz * 71 + 19)');
    expect(TERRAIN_GLSL).toContain(`k < ${TP.isletCount}`);
  });
});

describe('world/terrain arquipélago', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  const SIZE = 4000;
  const STEP = 25;
  const N = SIZE / STEP;

  /** Amostra uma janela do mundo e devolve alturas em grade. */
  function sample(seedX: number, seedZ: number): Float32Array {
    setTerrainSeedOffset(seedX, seedZ);
    const g = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) g[j * N + i] = baseH(-SIZE / 2 + i * STEP, -SIZE / 2 + j * STEP);
    }
    return g;
  }

  /** Maior componente conectada de água navegável (calado do navio ~0.85 m, folga até -2 m). */
  function navigableStats(g: Float32Array): { total: number; largest: number } {
    const water = (k: number) => g[k] < -2;
    const seen = new Uint8Array(N * N);
    let total = 0;
    let largest = 0;
    for (let k0 = 0; k0 < N * N; k0++) {
      if (water(k0)) total++;
      if (seen[k0] || !water(k0)) continue;
      let size = 0;
      const stack = [k0];
      seen[k0] = 1;
      while (stack.length) {
        const k = stack.pop()!;
        size++;
        const i = k % N;
        const j = (k / N) | 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nk = nj * N + ni;
          if (!seen[nk] && water(nk)) {
            seen[nk] = 1;
            stack.push(nk);
          }
        }
      }
      largest = Math.max(largest, size);
    }
    return { total, largest };
  }

  it('as ilhas não se fundem: o mar navegável forma uma só massa em várias seeds', () => {
    for (const [sx, sz] of [[0, 0], [1234, -5678], [-9000, 4321]]) {
      const { total, largest } = navigableStats(sample(sx, sz));
      expect(largest / total).toBeGreaterThan(0.97);
    }
  });

  it('há ilhas, mas o mar domina (arquipélago, não continente)', () => {
    for (const [sx, sz] of [[0, 0], [1234, -5678], [-9000, 4321]]) {
      const g = sample(sx, sz);
      let land = 0;
      for (const h of g) if (h > 0) land++;
      const frac = land / g.length;
      expect(frac).toBeGreaterThan(0.03);
      expect(frac).toBeLessThan(0.3);
    }
  });

  it('o oceano aberto é fundo e a praia é larga', () => {
    const g = sample(0, 0);
    let min = 0;
    for (const h of g) min = Math.min(min, h);
    expect(min).toBeLessThan(-18);
    expect(min).toBeGreaterThanOrEqual(-24);
    // faixa de areia: células com 0 < h < 1.5 são uma fração relevante da terra
    let land = 0;
    let sand = 0;
    for (const h of g) {
      if (h > 0) land++;
      if (h > 0 && h < 1.5) sand++;
    }
    expect(sand / land).toBeGreaterThan(0.25);
  });
});
