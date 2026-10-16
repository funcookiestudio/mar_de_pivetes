// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { CAVEIRA, SPAWN, toLocal, toWorld } from '../src/world/islands/landmarks';
import { caveiraHeight, LAKE, SKULL } from '../src/world/islands/caveiraIsland';
import { BODY_HEIGHT, ColliderSet, PLAYER_RADIUS, STEP_HEIGHT } from '../src/world/islands/colliders';

describe('world/islands: Ilha da Caveira no mapa', () => {
  it('fica a ~700 m da partida, com a caveira de frente para quem vem do posto pirata', () => {
    expect(Math.hypot(CAVEIRA.x - SPAWN.x, CAVEIRA.z - SPAWN.z)).toBeGreaterThan(690);
    expect(Math.hypot(CAVEIRA.x - SPAWN.x, CAVEIRA.z - SPAWN.z)).toBeLessThan(710);
    // +z local (para onde a caveira olha) aponta para a partida
    const [fx, fz] = toWorld(CAVEIRA, 0, 1);
    const dx = fx - CAVEIRA.x;
    const dz = fz - CAVEIRA.z;
    const ex = (SPAWN.x - CAVEIRA.x) / 700;
    const ez = (SPAWN.z - CAVEIRA.z) / 700;
    expect(dx * ex + dz * ez).toBeGreaterThan(0.99);
  });

  it('local ↔ mundo são inversas', () => {
    const [x, z] = toWorld(CAVEIRA, 12.5, -7);
    const [lx, lz] = toLocal(CAVEIRA, x, z);
    expect(lx).toBeCloseTo(12.5);
    expect(lz).toBeCloseTo(-7);
  });

  it('o relevo da ilha é o do modelo e o mar em volta é navegável', async () => {
    for (const [lx, lz] of [[8, 0], [SKULL.x, SKULL.z], [-20, 20], [45.7, 30], [0, -20]]) {
      const [x, z] = toWorld(CAVEIRA, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(caveiraHeight(lx, lz), 5);
    }
    expect(caveiraHeight(SKULL.x, SKULL.z)).toBeCloseTo(5, 1); // platô da caveira
    // Faixa de mar em volta da costa (fora da mistura com o mar procedural): nenhuma terra encosta
    const { caveiraShoreRadius } = await import('../src/world/islands/caveiraIsland');
    for (let lx = -150; lx <= 150; lx += 3) {
      for (let lz = -150; lz <= 150; lz += 3) {
        const r = caveiraShoreRadius(lx, lz);
        if (r < 2.4 || r > 3) continue;
        const [x, z] = toWorld(CAVEIRA, lx, lz);
        expect(baseH(x, z), `(${lx}, ${lz})`).toBeLessThan(-3);
      }
    }
  });
});

async function caveiraWalker() {
  const { landmarkGroundY } = await import('../src/world/islands/groundMesh');
  const { buildCaveiraIsland } = await import('../src/world/islands/caveiraBuild');
  const isl = buildCaveiraIsland();
  const set = new ColliderSet();
  set.addAll(isl.colliders);
  const gy = landmarkGroundY(CAVEIRA);
  const ground = (x: number, z: number, feet: number) => Math.max(gy(x, z), set.topAt(x, z, feet + STEP_HEIGHT));
  const out = { x: 0, z: 0 };
  return {
    isl,
    walk(from: [number, number], to: [number, number]) {
      let [x, z] = from;
      let feet = ground(x, z, 99);
      const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.05);
      for (let i = 0; i < n; i++) {
        x += (to[0] - from[0]) / n;
        z += (to[1] - from[1]) / n;
        set.resolve(x, z, feet + STEP_HEIGHT, feet + BODY_HEIGHT, PLAYER_RADIUS, out);
        x = out.x;
        z = out.z;
        feet = ground(x, z, feet);
      }
      return { x, z, feet };
    },
  };
}

describe('world/islands: colisão da Caveira', () => {
  it('a trilha dos totens leva da praia até diante da caveira, e a caveira não se atravessa', async () => {
    const w = await caveiraWalker();
    const up = w.walk([8, 12], [8.5, -13]);
    expect(up.z).toBeLessThan(-12.5);
    const into = w.walk([8.5, -13], [8, -34]);
    expect(into.z).toBeGreaterThan(-20);
  }, 60000);

  it('dá para entrar na costela gigante pela ponta aberta e no naufrágio pelo rombo do costado', async () => {
    const w = await caveiraWalker();
    // Costela em (14, 6), girada 0,5: a espinha corre no z local; a ponta +z é aberta
    const d: [number, number] = [Math.sin(0.5), Math.cos(0.5)];
    const r = w.walk([14 + d[0] * 8, 6 + d[1] * 8], [14, 6]);
    expect(Math.hypot(r.x - 14, r.z - 6)).toBeLessThan(0.6);
    // Naufrágio em (−25, 21), girado −π/4 + 0,15: rombo a boreste (+x local), entre z −1,4 e 2,6
    const ry = -Math.PI / 4 + 0.15;
    const at = (lx: number, lz: number): [number, number] => [-25 + lx * Math.cos(ry) + lz * Math.sin(ry), 21 - lx * Math.sin(ry) + lz * Math.cos(ry)];
    const inside = w.walk(at(5, 0.6), at(0, 0.6));
    expect(Math.hypot(inside.x - at(0, 0.6)[0], inside.z - at(0, 0.6)[1])).toBeLessThan(0.5);
    // Pelo outro costado (inteiro) não entra
    const blocked = w.walk(at(-5, 0.6), at(0, 0.6));
    expect(Math.hypot(blocked.x - at(0, 0.6)[0], blocked.z - at(0, 0.6)[1])).toBeGreaterThan(1);
  }, 60000);

  it('vegetação fora do lago e do platô da caveira, e com colisores nos troncos e pedras', async () => {
    const { isl } = await caveiraWalker();
    const THREE = await import('three');
    const m = new THREE.Matrix4();
    for (const name of ['caveira_trees', 'caveira_palms', 'caveira_bushes']) {
      const im = isl.vegetation.getObjectByName(name) as import('three').InstancedMesh;
      expect(im.count, name).toBeGreaterThan(50);
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        const [x, z] = [m.elements[12], m.elements[14]];
        expect(Math.hypot(x - LAKE.x, z - LAKE.z), `${name} #${i}`).toBeGreaterThan(LAKE.r - 1.2);
        expect(Math.hypot(x - SKULL.x, z - SKULL.z), `${name} #${i}`).toBeGreaterThan(12);
      }
    }
    for (const name of ['caveira_trees', 'caveira_palms', 'caveira_rocks', 'caveira_mangroves']) {
      const im = isl.vegetation.getObjectByName(name) as import('three').InstancedMesh;
      expect((im.userData.colliders as unknown[]).length, name).toBe(im.count);
    }
  }, 60000);
});
