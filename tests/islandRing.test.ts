// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { baseH, proceduralIslands } from '../src/world/terrain/heightField';
import { CAVEIRA, KRAKEN, LANDMARKS, LUA, PIRATE_OUTPOST, RING, SPAWN, toLocal, toWorld, VOLCANO } from '../src/world/islands/landmarks';
import { PROPS_VISIBLE_DIST, VEGETATION_VISIBLE_DIST } from '../src/world/islands/islandProps';

const AROUND = [CAVEIRA, LUA, VOLCANO, KRAKEN];
/** Direção local que cada ilha vira para quem chega (a praia, a baía, a vila...). */
const FRONT: Record<string, [number, number]> = { caveira: [0, 1], lua: [1, 0], volcano: [-1, 0], kraken: [0, 1] };

describe('world/islands: Ilha Pirata no centro, as outras em volta', () => {
  it('as quatro ficam a RING m da Ilha Pirata, viradas para ela, espalhadas em volta', () => {
    const bearings: number[] = [];
    for (const L of AROUND) {
      const dx = PIRATE_OUTPOST.x - L.x;
      const dz = PIRATE_OUTPOST.z - L.z;
      const d = Math.hypot(dx, dz);
      expect(d, L.id).toBeGreaterThan(RING - 2);
      expect(d, L.id).toBeLessThan(RING + 2);
      const [fx, fz] = toWorld(L, ...FRONT[L.id]);
      expect(((fx - L.x) * dx + (fz - L.z) * dz) / d, L.id).toBeGreaterThan(0.99);
      bearings.push(Math.atan2(L.x - PIRATE_OUTPOST.x, L.z - PIRATE_OUTPOST.z));
    }
    // nenhuma vizinha a menos de 60° de outra (vista do centro)
    for (let a = 0; a < bearings.length; a++) {
      for (let b = a + 1; b < bearings.length; b++) {
        const g = Math.abs(((bearings[a] - bearings[b] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        expect(g, `${AROUND[a].id}/${AROUND[b].id}`).toBeGreaterThan(Math.PI / 3);
      }
    }
  });

  it('dá para ver as vizinhas da partida, mas a vegetação delas só aparece chegando perto', () => {
    for (const L of AROUND) {
      const d = Math.hypot(L.x - SPAWN.x, L.z - SPAWN.z);
      expect(d, L.id).toBeLessThan(PROPS_VISIBLE_DIST);
      expect(d, L.id).toBeGreaterThan(VEGETATION_VISIBLE_DIST);
    }
  });

  it('nenhuma ilha encosta em outra: as faixas de mistura com o mar não se cruzam', () => {
    for (let x = -700; x <= 700; x += 6) {
      for (let z = -700; z <= 700; z += 6) {
        let n = 0;
        for (const L of LANDMARKS) {
          if (Math.hypot(x - L.x, z - L.z) > L.reach) continue;
          if (L.shore(...toLocal(L, x, z)) < L.blend[1]) n++;
        }
        expect(n, `(${x}, ${z})`).toBeLessThan(2);
      }
    }
  });

  it('o terreno procedural está pausado: fora das ilhas desenhadas é só mar aberto', () => {
    expect(proceduralIslands()).toBe(false);
    for (let x = -3000; x <= 3000; x += 37) {
      for (let z = -3000; z <= 3000; z += 41) {
        const near = LANDMARKS.some((L) => Math.hypot(x - L.x, z - L.z) < L.reach);
        if (!near) expect(baseH(x, z), `(${x}, ${z})`).toBeLessThan(-20);
      }
    }
  });
});
