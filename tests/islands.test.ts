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

describe('world/islands: construções e vegetação do posto pirata', () => {
  it('nada fica no espaço do casco do navio atracado', async () => {
    const { buildPirateOutpost } = await import('../src/world/islands/pirateOutpost');
    const { buildPirateDock } = await import('../src/world/islands/pirateDock');
    const { buildPirateVegetation } = await import('../src/world/islands/pirateVegetation');
    const outpost = buildPirateOutpost();
    const inHull = (x: number, z: number) =>
      Math.abs(x - BERTH.x) < HULL.half + 0.1 && z - BERTH.z > HULL.aft - 0.1 && z - BERTH.z < HULL.fwd + 0.1;
    const dock = buildPirateDock();
    for (const mesh of [outpost.mesh, dock.near, dock.far]) {
      const a = mesh.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < a.length; i += 3) if (a[i + 1] > -0.5) expect(inHull(a[i], a[i + 2]), `${mesh.name} (${a[i]}, ${a[i + 2]})`).toBe(false);
    }
    const veg = buildPirateVegetation(outpost.occupied);
    const m = new (await import('three')).Matrix4();
    for (const im of veg.children as import('three').InstancedMesh[]) {
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        expect(inHull(m.elements[12], m.elements[14]), `${im.name} #${i}`).toBe(false);
      }
    }
  });

  it('vegetação dentro do orçamento, em terra (exceto pedras da arrebentação) e fora da praça e das construções', async () => {
    const { buildPirateOutpost, isFree } = await import('../src/world/islands/pirateOutpost');
    const { buildPirateVegetation, VEG_BUDGET } = await import('../src/world/islands/pirateVegetation');
    const { pirateHeight } = await import('../src/world/islands/pirateIsland');
    const outpost = buildPirateOutpost();
    const veg = buildPirateVegetation(outpost.occupied);
    const byName = Object.fromEntries((veg.children as import('three').InstancedMesh[]).map((m) => [m.name, m]));
    // pouca vegetação: poucas palmeiras em pontos escolhidos e arbustos pequenos
    expect(byName.pirate_bushes.count).toBeGreaterThan(30);
    expect(byName.pirate_bushes.count).toBeLessThanOrEqual(VEG_BUDGET.bushes * 2);
    expect(byName.pirate_palms.count).toBeGreaterThan(15);
    expect(byName.pirate_palms.count).toBeLessThanOrEqual(VEG_BUDGET.palms);
    const rockCount = [byName.pirate_rocks, byName.pirate_rocks_1, byName.pirate_rocks_2].reduce((n, r) => n + r.count, 0);
    expect(rockCount).toBe(VEG_BUDGET.cliffRocks + VEG_BUDGET.shoreRocks);
    expect(byName.pirate_spires.count).toBeGreaterThan(0);
    const m = new (await import('three')).Matrix4();
    for (const name of ['pirate_bushes', 'pirate_palms']) {
      const im = byName[name];
      for (let i = 0; i < im.count; i += name === 'pirate_bushes' ? 2 : 1) {
        im.getMatrixAt(i, m);
        const [x, z] = [m.elements[12], m.elements[14]];
        expect(pirateHeight(x, z), `${name} #${i} em terra`).toBeGreaterThan(0.3);
        expect(isFree(outpost.occupied, x, z, 0), `${name} #${i} livre`).toBe(true);
      }
    }
  });
});

describe('world/islands: enfeites de perto e nível de detalhe', () => {
  it('enfeites e peças extras ficam fora do casco do navio e acima do fundo', async () => {
    const { buildPirateOutpost } = await import('../src/world/islands/pirateOutpost');
    const { buildPirateDetails } = await import('../src/world/islands/pirateDetails');
    const THREE = await import('three');
    const outpost = buildPirateOutpost();
    const details = buildPirateDetails(outpost.occupied, outpost.fortY).group;
    const inHull = (x: number, z: number) =>
      Math.abs(x - BERTH.x) < HULL.half + 0.1 && z - BERTH.z > HULL.aft - 0.1 && z - BERTH.z < HULL.fwd + 0.1;
    const m = new THREE.Matrix4();
    let n = 0;
    details.traverse((o) => {
      const im = o as import('three').InstancedMesh;
      if (im.isInstancedMesh) {
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m);
          expect(inHull(m.elements[12], m.elements[14]), `${im.name} #${i}`).toBe(false);
          n++;
        }
      } else if ((o as import('three').Mesh).isMesh) {
        const a = (o as import('three').Mesh).geometry.attributes.position.array as Float32Array;
        for (let i = 0; i < a.length; i += 3) expect(inHull(a[i], a[i + 2]), `${o.name}`).toBe(false);
      }
    });
    expect(n).toBeGreaterThan(500);
  });

  it('o nível "Detalhe das ilhas" muda a densidade sem reconstruir, e os enfeites somem de longe', async () => {
    const { IslandProps, DETAILS_VISIBLE_DIST, PROPS_VISIBLE_DIST } = await import('../src/world/islands/islandProps');
    const { VEG_BUDGET } = await import('../src/world/islands/pirateVegetation');
    const props = new IslandProps();
    const find = (name: string) => props.group.getObjectByName(name) as import('three').InstancedMesh;
    props.setDetail('high');
    const bushes = find('pirate_bushes').userData.total as number;
    const palms = find('pirate_palms').userData.total as number;
    expect(find('pirate_bushes').count).toBe(bushes);
    // sem capim, flores nem algas: a vegetação é só palmeiras e arbustos
    for (const gone of ['pirate_tufts', 'pirate_flowers', 'pirate_kelp']) expect(find(gone), gone).toBeUndefined();
    props.setDetail('medium');
    expect(find('pirate_bushes').count).toBe(Math.round((bushes * 0.6) / 2) * 2);
    props.setDetail('low');
    expect(find('pirate_palms').count).toBe(Math.round(palms * 0.3));
    const details = props.group.getObjectByName('pirate_details')!;
    const pirate = details.parent!;
    props.setDetail('high');
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + DETAILS_VISIBLE_DIST - 10, 0);
    expect(details.visible && pirate.visible).toBe(true);
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + DETAILS_VISIBLE_DIST + 10, 0);
    expect(details.visible).toBe(false);
    expect(pirate.visible).toBe(true);
    props.update(PIRATE_OUTPOST.x, PIRATE_OUTPOST.z + PROPS_VISIBLE_DIST + 10, 0);
    expect(pirate.visible).toBe(false);
    props.dispose();
  });
});
