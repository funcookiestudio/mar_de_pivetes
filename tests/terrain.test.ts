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
  it('o GLSL usa os mesmos parâmetros e oitavas que baseH', async () => {
    const { TERRAIN_GLSL } = await import('../src/world/terrain/terrainGlsl');
    const { TP } = await import('../src/world/terrain/terrainParams');
    for (const v of [
      TP.baseFreq, TP.baseAmp, TP.farStart, TP.farEnd, TP.farFreqCut,
      TP.lagoonFreq, TP.detailFreq, TP.detailAmp, TP.pitFreq, TP.pitDepth,
    ]) {
      expect(TERRAIN_GLSL).toContain(v.toFixed(5));
    }
    expect(TERRAIN_GLSL).toContain(`, ${TP.baseOctaves}) - 0.5)`);
    expect(TERRAIN_GLSL).toContain('k < 5');
  });
});
