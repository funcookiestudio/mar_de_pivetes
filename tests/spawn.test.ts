// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { FACTION_MAX } from '../src/net/faction';
import { BERTH_GAP, pickBerth } from '../src/net/spawn';
import { baseH } from '../src/world/terrain/heightField';
import { FACTION_BERTHS } from '../src/world/islands/berths';
import { DOCK_SPAWNS, MARINHA, SPAWN } from '../src/world/islands/landmarks';

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** Casco do navio (medido no modelo): boca ±3,05 m, de -6,1 m (popa) a +9,3 m (gurupés) ao longo da proa. */
const HULL = { half: 3.05, aft: -6.1, fwd: 9.3 };

describe('multiplayer: vagas de partida de cada lado', () => {
  it('cada lado tem uma vaga por jogador possível (9), lado a lado a 10 m; a primeira pirata é onde o jogo começa', () => {
    for (const f of ['pirata', 'marinha'] as const) {
      const b = FACTION_BERTHS[f];
      expect(b.length).toBe(FACTION_MAX);
      for (let k = 1; k < b.length; k++) expect(near(b[k], b[k - 1])).toBeCloseTo(10, 6);
    }
    expect(FACTION_BERTHS.pirata[0]).toMatchObject(SPAWN);
    expect(FACTION_BERTHS.pirata.map(({ x, z, heading }) => ({ x, z, heading }))).toEqual(DOCK_SPAWNS);
  });

  it('a Marinha atraca no cais dela, com a proa para o mar (rumo à Ilha Pirata)', () => {
    for (const b of FACTION_BERTHS.marinha) {
      expect(near(b, MARINHA)).toBeLessThan(90);
      // Proa para longe da ilha
      const ahead = { x: b.x + Math.sin(b.heading) * 20, z: b.z + Math.cos(b.heading) * 20 };
      expect(near(ahead, MARINHA)).toBeGreaterThan(near(b, MARINHA));
    }
  });

  for (const f of ['pirata', 'marinha'] as const) {
    it(`${f}: mar fundo (< −3 m) sob todo o casco de cada vaga, no mapa de verdade`, () => {
      for (const b of FACTION_BERTHS[f]) {
        const c = Math.cos(b.heading), s = Math.sin(b.heading);
        for (let x = -HULL.half; x <= HULL.half; x += 0.5) {
          for (let z = HULL.aft; z <= HULL.fwd; z += 0.5) {
            const wx = b.x + x * c + z * s, wz = b.z - x * s + z * c;
            expect(baseH(wx, wz), `${f} (${wx.toFixed(1)}, ${wz.toFixed(1)})`).toBeLessThan(-3);
          }
        }
      }
    });

    it(`${f}: o dono fica de pé no dedo ao lado do navio (fora do casco, a menos de 6 m), olhando para ele`, () => {
      for (const b of FACTION_BERTHS[f]) {
        const d = near(b.foot, b);
        expect(d).toBeGreaterThan(HULL.half + 0.5);
        expect(d).toBeLessThan(6.5);
        // A câmera olha para (−sin yaw, −cos yaw): rumo ao navio
        const look = { x: -Math.sin(b.foot.yaw), z: -Math.cos(b.foot.yaw) };
        const to = { x: b.x - b.foot.x, z: b.z - b.foot.z };
        expect((look.x * to.x + look.z * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.8);
        expect(b.foot.y).toBeGreaterThan(0.5);
      }
    });
  }

  it('a própria vaga, ou a próxima livre do mesmo píer; píer cheio fica na própria', () => {
    const b = FACTION_BERTHS.pirata;
    expect(pickBerth(b, 3, [])).toBe(3);
    expect(pickBerth(b, 3, [{ x: b[3].x + 1, z: b[3].z }])).toBe(4);
    // Navio na vizinha (a 10 m) não toma a vaga
    expect(pickBerth(b, 3, [{ x: b[4].x, z: b[4].z }])).toBe(3);
    expect(pickBerth(b, 8, [{ x: b[8].x, z: b[8].z }])).toBe(0);
    expect(pickBerth(b, 2, b.map((v) => ({ x: v.x, z: v.z })))).toBe(2);
    expect(pickBerth(b, 11, [])).toBe(2);
    expect(pickBerth([], 0, [])).toBe(-1);
    expect(BERTH_GAP).toBeLessThan(10);
  });
});
