import { afterEach, describe, expect, it } from 'vitest';
import { TerrainHeightmap } from '../src/ocean/sea/TerrainHeightmap';
import { archipelagoTerrain, CELL } from '../src/world/archipelago';
import { setTerrainSeedOffset } from '../src/world/terrain/heightField';

function build(hm: TerrainHeightmap, x: number, z: number, force = false): void {
  for (let n = 0; n < 40 && !hm.update(x, z, force); n++) force = false;
}

describe('ocean/TerrainHeightmap', () => {
  afterEach(() => {
    setTerrainSeedOffset(0, 0);
    archipelagoTerrain.edits.clear();
  });

  it('reaproveitar texels ao deslocar a grade dá o mesmo resultado de reconstruir do zero', () => {
    const shifted = new TerrainHeightmap({ resolution: 64 });
    build(shifted, 0, 0, true);
    build(shifted, 10 * CELL, -6 * CELL);
    const fresh = new TerrainHeightmap({ resolution: 64 });
    build(fresh, 10 * CELL, -6 * CELL, true);
    for (let k = 0; k < 40; k++) {
      const x = 10 * CELL + (k * 37) % 50 - 25;
      const z = -6 * CELL + (k * 53) % 50 - 25;
      expect(shifted.sampleAtWorldPos(x, z)).toBe(fresh.sampleAtWorldPos(x, z));
    }
    shifted.dispose();
    fresh.dispose();
  });

  it('não reaproveita texels quando a seed muda', () => {
    const hm = new TerrainHeightmap({ resolution: 64 });
    build(hm, 0, 0, true);
    setTerrainSeedOffset(777, -333);
    build(hm, 4 * CELL, 0);
    const fresh = new TerrainHeightmap({ resolution: 64 });
    build(fresh, 4 * CELL, 0, true);
    expect(hm.sampleAtWorldPos(2 * CELL, 0)).toBe(fresh.sampleAtWorldPos(2 * CELL, 0));
    hm.dispose();
    fresh.dispose();
  });
});
