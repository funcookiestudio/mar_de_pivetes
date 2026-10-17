// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { CAVEIRA, landmarkFarColor, toWorld } from '../src/world/islands/landmarks';
import { caveiraHeight, caveiraTrailDistance, LAKE, SKULL, TRAILS } from '../src/world/islands/caveiraIsland';
import { caveiraColor } from '../src/world/islands/caveiraColor';

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const dist = (a: number, b: number) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const slopeAt = (x: number, z: number) => Math.hypot(caveiraHeight(x + 1, z) - caveiraHeight(x - 1, z), caveiraHeight(x, z + 1) - caveiraHeight(x, z - 1)) / 2;

describe('world/islands: relevo e cores da Ilha da Caveira', () => {
  it('o relevo do mundo é o da ilha, com colinas em volta do lago e o platô da caveira plano', () => {
    for (const [lx, lz] of [[SKULL.x, SKULL.z], [-15, -9], [22, -12], [0, 10]]) {
      const [x, z] = toWorld(CAVEIRA, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(caveiraHeight(lx, lz), 5);
    }
    expect(caveiraHeight(SKULL.x, SKULL.z)).toBeCloseTo(5, 1);
    expect(caveiraHeight(-15, -9)).toBeGreaterThan(8);
    expect(caveiraHeight(22, -12)).toBeGreaterThan(8);
  });

  it('as trilhas ficam em terra e sobem suave', () => {
    for (const trail of TRAILS) {
      let prev = caveiraHeight(...trail[0]);
      for (let i = 0; i < trail.length - 1; i++) {
        const [a, b] = [trail[i], trail[i + 1]];
        for (let k = 1; k <= 8; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / 8;
          const z = a[1] + ((b[1] - a[1]) * k) / 8;
          const h = caveiraHeight(x, z);
          expect(h, `trilha em (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeGreaterThan(-0.15);
          expect(Math.abs(h - prev) / (Math.hypot(b[0] - a[0], b[1] - a[1]) / 8), `inclinação em (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThan(1.3);
          prev = h;
        }
      }
    }
  });

  it('a cor muda sem saltos bruscos e cada material aparece onde deve', () => {
    let jumps = 0;
    let n = 0;
    for (let x = -30; x <= 40; x += 1.3) {
      for (let z = -36; z <= 22; z += 1.3) {
        const h = caveiraHeight(x, z);
        if (h < 0.2) continue;
        const c0 = caveiraColor(x, z, h, slopeAt(x, z));
        const c1 = caveiraColor(x + 0.5, z, caveiraHeight(x + 0.5, z), slopeAt(x + 0.5, z));
        if (dist(c0, c1) > 55) jumps++;
        n++;
      }
    }
    expect(n).toBeGreaterThan(800);
    expect(jumps / n, 'fração de saltos bruscos').toBeLessThan(0.06);
    // pântano escuro junto ao lago, terra na trilha, areia na praia
    const at = (x: number, z: number) => rgb(caveiraColor(x, z, caveiraHeight(x, z), slopeAt(x, z)));
    const swamp = at(LAKE.x + LAKE.r - 0.5, LAKE.z);
    expect(swamp[0] + swamp[1] + swamp[2]).toBeLessThan(400);
    const t = TRAILS[0][2];
    expect(caveiraTrailDistance(t[0], t[1])).toBeLessThan(0.1);
    const path = at(t[0], t[1]);
    expect(path[0]).toBeGreaterThan(path[2] + 40);
  });

  it('o terreno distante recebe a cor contínua da ilha', () => {
    const [x, z] = toWorld(CAVEIRA, 8, 0);
    const far = landmarkFarColor(x, z, baseH(x, z), 0.1);
    expect(far).toBeGreaterThan(1);
  });
});
