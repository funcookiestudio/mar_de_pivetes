// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { buildPirateDock, DOCK_DETAIL_DIST, DOCK_PLANK } from '../src/world/islands/pirateDock';
import { PIER } from '../src/world/islands/pirateIsland';
import { ColliderSet, STEP_HEIGHT } from '../src/world/islands/colliders';

describe('world/islands: píer de tábuas', () => {
  const dock = buildPirateDock();

  it('de perto, tábuas soltas com fresta; de longe, o assoalho liso (uma malha por nível)', () => {
    expect(dock.object.levels.map((l) => l.distance)).toEqual([0, DOCK_DETAIL_DIST]);
    expect(dock.object.levels[0].object).toBe(dock.near);
    // Na passarela, as tábuas de 20 cm uma ao lado da outra (os topos ficam separados pelas frestas)
    const a = dock.near.geometry.attributes.position.array as Float32Array;
    const top = PIER.deckY + 0.15;
    const xs: number[] = [];
    for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 1] - top) < 0.02 && Math.abs(a[i + 2] - PIER.walk.z) < PIER.walk.depth / 2 + 0.1 && a[i] > PIER.walk.x0 && a[i] < PIER.walk.x1) xs.push(a[i]);
    const planks = new Set(xs.map((x) => Math.round(x / (DOCK_PLANK.width + DOCK_PLANK.gap)))).size;
    expect(planks).toBeGreaterThan(90);
    // Custo: só alguns milhares de triângulos a mais que o liso (o píer tem 9 vagas: ~1.100 por vaga)
    const tris = (m: typeof dock.near) => m.geometry.attributes.position.count / 3;
    expect(tris(dock.near) - tris(dock.far)).toBeLessThan(11000);
  });

  it('o chão de andar continua contínuo (ninguém cai nem tropeça nas frestas)', () => {
    const set = new ColliderSet();
    set.addAll(dock.colliders);
    const top = PIER.deckY + 0.15;
    for (let x = PIER.walk.x0 + 0.2; x < PIER.walk.x1 - 0.2; x += 0.05) expect(set.topAt(x, PIER.walk.z, top + STEP_HEIGHT)).toBeCloseTo(top, 3);
    for (const fx of PIER.fingers) {
      for (let z = PIER.finger.z0 + 0.2; z < PIER.finger.z0 + PIER.finger.len - 0.2; z += 0.05) expect(set.topAt(fx, z, top + STEP_HEIGHT)).toBeCloseTo(top, 3);
    }
  });
});
