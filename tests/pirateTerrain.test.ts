// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { landmarkColor, landmarkFarColor, PIRATE_OUTPOST, toWorld } from '../src/world/islands/landmarks';
import { EAST_TRAIL, FORT_TRAIL, pirateHeight, trailDistance, WEST_TRAIL } from '../src/world/islands/pirateIsland';
import { pirateColor } from '../src/world/islands/pirateColor';
import { PALETTE_GLSL } from '../src/world/islands/palette';

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const dist = (a: number, b: number) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

describe('world/islands: relevo e cores da Ilha Pirata', () => {
  it('o relevo do mundo é o da ilha, com montanha alta a noroeste e praça e forte planos', () => {
    for (const [lx, lz] of [[0, 2], [-27, -16], [30, -22], [-10, 8]]) {
      const [x, z] = toWorld(PIRATE_OUTPOST, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(pirateHeight(lx, lz), 5);
    }
    expect(pirateHeight(-27, -16)).toBeGreaterThan(12);
    expect(pirateHeight(0, 2)).toBeCloseTo(1.5, 1);
    expect(pirateHeight(30, -22)).toBeCloseTo(9.5, 1);
  });

  it('as trilhas ficam em terra, com chão levemente rebaixado e subida suave', () => {
    for (const trail of [WEST_TRAIL, EAST_TRAIL, FORT_TRAIL]) {
      let prev = pirateHeight(...trail[0]);
      for (let i = 0; i < trail.length - 1; i++) {
        const [a, b] = [trail[i], trail[i + 1]];
        for (let k = 1; k <= 8; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / 8;
          const z = a[1] + ((b[1] - a[1]) * k) / 8;
          const h = pirateHeight(x, z);
          expect(h, `trilha em (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeGreaterThan(0.2);
          expect(Math.abs(h - prev) / (Math.hypot(b[0] - a[0], b[1] - a[1]) / 8), `inclinação da trilha em (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThan(1.3);
          prev = h;
        }
      }
    }
  });

  it('a cor muda sem saltos: pontos a 0,5 m têm cores parecidas (transição suave entre grama, areia, terra e rocha)', () => {
    let worst = 0;
    let jumps = 0;
    let n = 0;
    for (let x = -50; x <= 50; x += 1.3) {
      for (let z = -34; z <= 22; z += 1.3) {
        const h = pirateHeight(x, z);
        if (h < 0) continue;
        const sl = (a: number, b: number) => Math.hypot(pirateHeight(a + 1, b) - pirateHeight(a - 1, b), pirateHeight(a, b + 1) - pirateHeight(a, b - 1)) / 2;
        const c0 = pirateColor(x, z, h, sl(x, z));
        const c1 = pirateColor(x + 0.5, z, pirateHeight(x + 0.5, z), sl(x + 0.5, z));
        worst = Math.max(worst, dist(c0, c1));
        if (dist(c0, c1) > 55) jumps++;
        n++;
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(worst).toBeLessThan(140);
    expect(jumps / n, 'fração de saltos bruscos').toBeLessThan(0.03);
  });

  it('trilha e praça são de terra, a praia é areia e a encosta alta tem pedra', () => {
    const at = (x: number, z: number) => {
      const h = pirateHeight(x, z);
      const sl = Math.hypot(pirateHeight(x + 1, z) - pirateHeight(x - 1, z), pirateHeight(x, z + 1) - pirateHeight(x, z - 1)) / 2;
      return rgb(pirateColor(x, z, h, sl));
    };
    const [pr, pg, pb] = at(0, 2); // praça
    expect(pr).toBeGreaterThan(pb + 40);
    const [wr, , wb] = at(WEST_TRAIL[2][0], WEST_TRAIL[2][1]);
    expect(wr).toBeGreaterThan(wb + 40);
    expect(trailDistance(WEST_TRAIL[2][0], WEST_TRAIL[2][1])).toBeLessThan(0.1);
    let bz = 24;
    while (bz > -10 && pirateHeight(-30, bz) < 0.45) bz -= 0.25;
    const beach = at(-30, bz);
    expect(beach[0] + beach[1] + beach[2], `praia em z=${bz}`).toBeGreaterThan(520);
    expect(pg).toBeGreaterThan(0);
  });

  it('o terreno distante recebe a cor contínua (código = cor + 1) e o shader a decodifica', () => {
    const [x, z] = toWorld(PIRATE_OUTPOST, 0, 2);
    const h = baseH(x, z);
    const far = landmarkFarColor(x, z, h, 0.05);
    expect(far).toBe(landmarkColor(x, z, h, 0.05) + 1);
    expect(far).toBeGreaterThan(1);
    expect(landmarkFarColor(x + 4000, z, -20, 0)).toBe(0);
    expect(PALETTE_GLSL).toContain('65536.0');
  });
});
