// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { MARINHA, toWorld } from '../src/world/islands/landmarks';
import { BASIN, DOCK_Y, EAST_TRAIL, marinhaGround, marinhaHeight, marinhaShoreRadius, NAVY_BERTHS, NAVY_PIER, PLATEAU_Y, WALL } from '../src/world/islands/marinhaIsland';
import { KEEP } from '../src/world/islands/marinhaFort';
import { BODY_HEIGHT, ColliderSet, PLAYER_RADIUS, STEP_HEIGHT } from '../src/world/islands/colliders';
import { GROUND } from '../src/world/islands/palette';

describe('world/islands: Posto da Marinha no mapa', () => {
  it('o relevo é o da ilha e há mar livre em volta', () => {
    for (const [lx, lz] of [[0, 0], [-30, -10], [20, 25], [KEEP.x, KEEP.z]]) {
      const [x, z] = toWorld(MARINHA, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(marinhaHeight(lx, lz), 5);
    }
    for (let lx = -300; lx <= 300; lx += 5) {
      for (let lz = -300; lz <= 300; lz += 5) {
        const r = marinhaShoreRadius(lx, lz);
        if (r < 2.5 || r > 3.1) continue;
        const [x, z] = toWorld(MARINHA, lx, lz);
        expect(baseH(x, z), `(${lx}, ${lz})`).toBeLessThan(-3);
      }
    }
  });

  it('platô plano atrás da muralha, terraço do cais à frente, enseada rasa navegável e cliff alto a oeste', () => {
    expect(marinhaHeight(KEEP.x, KEEP.z)).toBeCloseTo(PLATEAU_Y, 0);
    expect(marinhaHeight(-8, -12)).toBeCloseTo(PLATEAU_Y, 0);
    expect(marinhaHeight(-4, 16)).toBeCloseTo(DOCK_Y, 0);
    expect(marinhaHeight(BASIN.x, BASIN.z)).toBeLessThan(-3);
    expect(marinhaHeight(BASIN.x, BASIN.z)).toBeGreaterThan(-5);
    expect(marinhaHeight(-45, -25)).toBeGreaterThan(PLATEAU_Y + 6);
    expect(marinhaGround(0, 10, DOCK_Y, 0.02)).toBe(GROUND.village);
    expect(marinhaGround(-45, -25, 20, 1.2)).toBeGreaterThanOrEqual(GROUND.taupe);
  });

  it('a muralha em V separa o platô do cais e a trilha leste sobe por igual até o platô', () => {
    expect(WALL.length).toBe(4);
    let prev = -Infinity;
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const p = EAST_TRAIL.length - 1;
      const k = Math.min(p - 1, Math.floor(t * p));
      const a = EAST_TRAIL[k];
      const b = EAST_TRAIL[k + 1];
      const f = t * p - k;
      const h = marinhaHeight(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
      expect(h, `t=${t}`).toBeGreaterThan(prev - 0.35);
      prev = Math.max(prev, h);
    }
    expect(prev).toBeGreaterThan(PLATEAU_Y - 1);
  });
});

async function walker() {
  const { landmarkGroundY } = await import('../src/world/islands/groundMesh');
  const { buildMarinhaIsland } = await import('../src/world/islands/marinhaBuild');
  const isl = buildMarinhaIsland();
  const set = new ColliderSet();
  set.addAll(isl.colliders);
  const gy = landmarkGroundY(MARINHA);
  const ground = (x: number, z: number, feet: number) => Math.max(gy(x, z), set.topAt(x, z, feet + STEP_HEIGHT));
  const out = { x: 0, z: 0 };
  const path = (pts: [number, number][]) => {
    let [x, z] = pts[0];
    let feet = ground(x, z, gy(x, z) + 0.2);
    let max = feet;
    for (let k = 1; k < pts.length; k++) {
      const [tx, tz] = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.05));
      const sx = (tx - x) / n;
      const sz = (tz - z) / n;
      for (let i = 0; i < n; i++) {
        set.resolve(x + sx, z + sz, feet + STEP_HEIGHT, feet + BODY_HEIGHT, PLAYER_RADIUS, out);
        x = out.x;
        z = out.z;
        feet = ground(x, z, feet);
        max = Math.max(max, feet);
      }
    }
    return { x, z, feet, max };
  };
  return { isl, path, gy };
}

describe('world/islands: montagem do Posto da Marinha', () => {
  it('monta com colisores, vegetação e enfeites e anima a bandeira e o farol, sem moinho', async () => {
    const w = await walker();
    expect(w.isl.colliders.length).toBeGreaterThan(200);
    expect(w.isl.vegetation.children.length).toBeGreaterThan(3);
    expect(w.isl.root.getObjectByName('marinha_flag')).toBeTruthy();
    expect(w.isl.root.getObjectByName('marinha_sails')).toBeUndefined();
    const glow = (w.isl.root.getObjectByName('marinha_lantern') as import('three').Mesh).material as import('three').MeshBasicMaterial;
    w.isl.animate(1, 0);
    const a = glow.opacity;
    w.isl.animate(2, 1);
    expect(glow.opacity).toBeGreaterThan(a);
  }, 60000);

  it('cais das vagas: do terraço, pela ponte e pela passarela, até o dedo ao lado de cada vaga; cascos livres de estacas', async () => {
    const w = await walker();
    const top = NAVY_PIER.deckTop;
    const { walk, bridge } = NAVY_PIER;
    for (const b of [NAVY_BERTHS[0], NAVY_BERTHS[4], NAVY_BERTHS[8]]) {
      const fx = b.x + 5;
      const r = w.path([[-4, 16], [bridge.x, 27], [bridge.x, walk.z], [fx, walk.z], [fx, b.z - 3]]);
      expect(Math.hypot(r.x - fx, r.z - (b.z - 3)), `vaga ${b.x}`).toBeLessThan(0.3);
      expect(r.feet).toBeCloseTo(top, 1);
    }
    // Nenhum colisor dentro do casco atracado (boca ±3,05 m, de −6,1 m a +9,3 m) com 0,4 m de folga
    const { ColliderSet: CS } = await import('../src/world/islands/colliders');
    const set = new CS();
    set.addAll(w.isl.colliders);
    const out = { x: 0, z: 0 };
    for (const b of NAVY_BERTHS) {
      for (let x = -3.45; x <= 3.45; x += 0.3) {
        for (let z = -6.1; z <= 9.3; z += 0.5) {
          expect(set.resolve(b.x + x, b.z + z, -1, 3, 0.05, out), `(${b.x + x}, ${b.z + z})`).toBe(false);
        }
      }
    }
  }, 60000);

  it('sobe a pé pela trilha leste até o platô', async () => {
    const w = await walker();
    const r = w.path([...EAST_TRAIL, [34, -18]]);
    expect(r.feet).toBeGreaterThan(PLATEAU_Y - 0.6);
  }, 60000);

  it('sobe a pé pela escada da muralha até o parapeito do platô', async () => {
    const w = await walker();
    const [a, b] = [WALL[1], WALL[2]];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    // s ao longo da muralha, o para fora (sul): (−dz, dx)/L
    const at = (s: number, o: number): [number, number] => [mx + (dx / L) * s - (dz / L) * o, mz + (dz / L) * s + (dx / L) * o];
    const r = w.path([at(7, 11), at(7, 1.3), at(7, -2.5), at(7, -5)]);
    expect(r.feet).toBeGreaterThan(PLATEAU_Y - 0.5);
  }, 60000);

  it('entra na torre de menagem, sobe a escada em espiral e chega ao terraço', async () => {
    const w = await walker();
    const { x, z, a, t } = KEEP;
    const ci = a - t - 0.55;
    const r = w.path([
      [x, z + a + 3],
      [x, z + 2.9],
      [x - ci, z + 2.9],
      [x - ci, z - ci],
      [x + ci, z - ci],
      [x + ci, z + ci],
      [x - ci, z + ci],
    ]);
    expect(r.max, JSON.stringify([r.x - x, r.z - z])).toBeGreaterThan(PLATEAU_Y + KEEP.h - 0.4);
  }, 60000);

  it('sobe pela escada de dentro e anda no caminho de ronda da muralha externa, de ponta a ponta', async () => {
    const w = await walker();
    const ring = w.isl.root.userData.ring as import('../src/world/islands/marinhaRing').RingResult;
    expect(ring.entries.length).toBeGreaterThanOrEqual(3);
    const e = ring.entries[0];
    // índice do ponto do caminho mais perto da escada
    let k = 0;
    ring.walk.forEach((p, i) => {
      if (Math.hypot(p[0] - e.walk[0], p[1] - e.walk[1]) < Math.hypot(ring.walk[k][0] - e.walk[0], ring.walk[k][1] - e.walk[1])) k = i;
    });
    const up = w.path([e.foot, e.walk, ring.walk[k]]);
    expect(up.feet, 'chegou no alto da muralha').toBeGreaterThan(w.gy(...e.walk) + 3);
    // anda de ponta a ponta sem ficar preso (nos dois sentidos a partir da escada)
    const fwd = w.path([e.foot, e.walk, ...ring.walk.slice(k)]);
    const stop = ring.walk.findIndex((p) => Math.hypot(p[0] - fwd.x, p[1] - fwd.z) < 1.6);
    expect(Math.hypot(fwd.x - ring.walk[ring.walk.length - 1][0], fwd.z - ring.walk[ring.walk.length - 1][1]), `fim do caminho (adiante): parou perto de ${JSON.stringify(ring.walk[stop])} (ponto ${stop})`).toBeLessThan(3);
    const back = w.path([e.foot, e.walk, ...ring.walk.slice(0, k + 1).reverse()]);
    expect(Math.hypot(back.x - ring.walk[0][0], back.z - ring.walk[0][1]), 'início do caminho (atrás)').toBeLessThan(3);
  }, 120000);
});
