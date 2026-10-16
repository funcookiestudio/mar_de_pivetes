// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { applyLandmarks, PIRATE_OUTPOST, SPAWN } from '../src/world/islands/landmarks';
import { BERTH, PIER } from '../src/world/islands/pirateIsland';

const local = (lx: number, lz: number) => baseH(PIRATE_OUTPOST.x + lx, PIRATE_OUTPOST.z + lz);
/** Casco do navio (medido no modelo): boca ±3,05 m, de -6,1 m (popa) a +9,3 m (gurupés) ao longo da proa. */
const HULL = { half: 3.05, aft: -6.1, fwd: 9.3 };

describe('world/islands: posto pirata de partida', () => {
  it('o navio nasce na vaga do píer, na origem, com a proa para o mar (+z, longe da ilha)', () => {
    expect(SPAWN).toEqual({ x: 0, z: 0, heading: 0 });
    expect(PIRATE_OUTPOST.z).toBeLessThan(0); // a ilha fica atrás da popa
  });

  it('a vaga tem água funda sob todo o casco', () => {
    for (let x = -HULL.half; x <= HULL.half; x += 0.5) {
      for (let z = HULL.aft; z <= HULL.fwd; z += 0.5) {
        expect(baseH(SPAWN.x + x, SPAWN.z + z), `(${x}, ${z})`).toBeLessThan(-3);
      }
    }
  });

  it('o casco não invade o píer', () => {
    const fingerEdge = Math.max(...PIER.fingers) + PIER.finger.width / 2 + 0.2; // + estacas
    expect(BERTH.x - HULL.half).toBeGreaterThan(fingerEdge);
    expect(BERTH.z + HULL.aft).toBeGreaterThan(PIER.walk.z + PIER.walk.depth / 2);
  });

  it('o relevo segue o modelo: vila plana, platô do forte, morro', () => {
    expect(local(0, 2)).toBeCloseTo(1.5, 1);
    expect(local(30, -22)).toBeCloseTo(9.5, 1);
    expect(local(-26, -14)).toBeGreaterThan(15);
    expect(local(0, 18)).toBeGreaterThan(0);
  });

  it('a ilha fica cercada de mar navegável e a transição para o mar procedural não tem degraus', () => {
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      // além da costa (elipse 54 x 30 m), na faixa onde o procedural é afundado
      const lx = Math.cos(ang) * 54 * 2.6;
      const lz = -6 + Math.sin(ang) * 30 * 2.6;
      expect(local(lx, lz), `ângulo ${a}`).toBeLessThan(-7.9);
      // Faixa onde a ilha se mistura ao mar procedural (r de 1,6 a 3,4 vezes o raio da costa), em passos de ~1 m.
      let prev = local(Math.cos(ang) * 54 * 1.6, -6 + Math.sin(ang) * 30 * 1.6);
      for (let r = 1.6 + 1 / 54; r <= 3.4; r += 1 / 54) {
        const h = local(Math.cos(ang) * 54 * r, -6 + Math.sin(ang) * 30 * r);
        expect(Math.abs(h - prev), `ângulo ${a}, r ${r.toFixed(2)}`).toBeLessThan(2.5);
        prev = h;
      }
    }
  });

  it('longe da ilha o relevo procedural não muda', () => {
    for (const [x, z] of [[1200, -300], [-2000, 900], [400, 1500]]) expect(applyLandmarks(x, z, 7.25)).toBe(7.25);
  });
});
