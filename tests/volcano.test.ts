// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH } from '../src/world/terrain/heightField';
import { CAVEIRA, LUA, SPAWN, toWorld, VOLCANO } from '../src/world/islands/landmarks';
import { volcanoHeight, volcanoShoreRadius, CRATER } from '../src/world/islands/volcanoIsland';
import { BODY_HEIGHT, ColliderSet, PLAYER_RADIUS, STEP_HEIGHT } from '../src/world/islands/colliders';

describe('world/islands: Ilha do Vulcão no mapa', () => {
  it('fica a ~1,7 km da partida, longe das outras ilhas, com a vila virada para quem chega', () => {
    const d = Math.hypot(VOLCANO.x - SPAWN.x, VOLCANO.z - SPAWN.z);
    expect(d).toBeGreaterThan(1690);
    expect(d).toBeLessThan(1710);
    for (const L of [CAVEIRA, LUA]) expect(Math.hypot(VOLCANO.x - L.x, VOLCANO.z - L.z), L.id).toBeGreaterThan(800);
    const [fx, fz] = toWorld(VOLCANO, -1, 0);
    expect(((fx - VOLCANO.x) * (SPAWN.x - VOLCANO.x) + (fz - VOLCANO.z) * (SPAWN.z - VOLCANO.z)) / d).toBeGreaterThan(0.99);
  });

  it('o relevo é o do modelo (vulcão com cratera, canal no meio) e há mar livre em volta', () => {
    for (const [lx, lz] of [[-37, -7], [-20, -5], [30, -2], [CRATER.x, CRATER.z]]) {
      const [x, z] = toWorld(VOLCANO, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(volcanoHeight(lx, lz), 5);
    }
    expect(volcanoHeight(30, -2)).toBeGreaterThan(18); // encosta alta do vulcão
    expect(volcanoHeight(0, 2)).toBeLessThan(-3); // canal sob a ponte
    for (let lx = -150; lx <= 150; lx += 3) {
      for (let lz = -150; lz <= 150; lz += 3) {
        const r = volcanoShoreRadius(lx, lz);
        if (r < 2.4 || r > 3) continue;
        const [x, z] = toWorld(VOLCANO, lx, lz);
        expect(baseH(x, z), `(${lx}, ${lz})`).toBeLessThan(-3);
      }
    }
  });
});

async function walker() {
  const { landmarkGroundY } = await import('../src/world/islands/groundMesh');
  const { buildVolcanoIsland } = await import('../src/world/islands/volcanoBuild');
  const isl = buildVolcanoIsland();
  const set = new ColliderSet();
  set.addAll(isl.colliders);
  const gy = landmarkGroundY(VOLCANO);
  const ground = (x: number, z: number, feet: number) => Math.max(gy(x, z), set.topAt(x, z, feet + STEP_HEIGHT));
  const out = { x: 0, z: 0 };
  /** Percorre os pontos em sequência; devolve onde parou e a altura dos pés. */
  const path = (pts: [number, number][], feet0?: number) => {
    let [x, z] = pts[0];
    let feet = feet0 ?? ground(x, z, gy(x, z) + 0.2);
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
      }
    }
    return { x, z, feet };
  };
  return { isl, set, path, gy };
}

describe('world/islands: construções da Ilha do Vulcão', () => {
  it('sobe-se o farol pela escada em caracol até a galeria', async () => {
    const { LIGHTHOUSE } = await import('../src/world/islands/volcanoBuild');
    const w = await walker();
    const ry = Math.PI / 2;
    const L = (lx: number, lz: number): [number, number] => [LIGHTHOUSE.x + lx * Math.cos(ry) + lz * Math.sin(ry), LIGHTHOUSE.z - lx * Math.sin(ry) + lz * Math.cos(ry)];
    const ang = (i: number) => (i / 14) * Math.PI * 2 + Math.PI;
    const pts: [number, number][] = [L(0, 6), L(0, 1.6)];
    // ao redor do mastro, na linha do meio dos degraus
    pts.push(L(Math.sin(ang(0.5)) * 1.5, Math.cos(ang(0.5)) * 1.5));
    for (let i = 1; i <= LIGHTHOUSE.steps; i++) pts.push(L(Math.sin(ang(i)) * 1.5, Math.cos(ang(i)) * 1.5));
    // do último degrau, por cima do topo da parede, para o balcão
    const a = ang(LIGHTHOUSE.steps);
    pts.push(L(Math.sin(a) * 2.9, Math.cos(a) * 2.9));
    const r = w.path(pts);
    const base = w.path([L(0, 1.6)]).feet;
    expect(r.feet - base, `subiu de ${base.toFixed(2)} a ${r.feet.toFixed(2)}`).toBeGreaterThan(LIGHTHOUSE.wallH - 0.1);
  }, 60000);

  it('atravessa-se a ponte de corda de uma margem à outra sem cair no canal', async () => {
    const { BRIDGE } = await import('../src/world/islands/volcanoBuild');
    const w = await walker();
    const r = w.path([[BRIDGE.x0 - 5, BRIDGE.z], [BRIDGE.x0 - 1, BRIDGE.z], [BRIDGE.x1 + 1, BRIDGE.z], [BRIDGE.x1 + 5, BRIDGE.z]]);
    expect(r.x).toBeGreaterThan(BRIDGE.x1 + 4);
    // no meio da ponte os pés ficam bem acima do canal
    const mid = w.path([[BRIDGE.x0 - 5, BRIDGE.z], [(BRIDGE.x0 + BRIDGE.x1) / 2, BRIDGE.z]]);
    expect(mid.feet).toBeGreaterThan(1.8);
  }, 60000);

  it('o lago de lava da cratera é uma zona de perigo registrada no mundo (joga o jogador para fora)', async () => {
    const { IslandProps } = await import('../src/world/islands/islandProps');
    const { hazardAt } = await import('../src/world/islands/colliders');
    const props = new IslandProps();
    await props.loadAll();
    const [x, z] = toWorld(VOLCANO, CRATER.x, CRATER.z);
    expect(hazardAt(x, z, CRATER.lavaY - 1)?.label).toBe('Lava!');
    expect(hazardAt(x, z, CRATER.lavaY + 2)).toBeNull(); // acima da lava, nada
    const [ox, oz] = toWorld(VOLCANO, CRATER.x + 6, CRATER.z);
    expect(hazardAt(ox, oz, CRATER.lavaY - 1)).toBeNull(); // fora do lago
    props.dispose();
    expect(hazardAt(x, z, CRATER.lavaY - 1)).toBeNull();
  }, 60000);
});
