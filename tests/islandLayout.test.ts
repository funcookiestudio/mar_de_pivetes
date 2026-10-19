// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { archipelagoTerrain } from '../src/world/archipelago';
import { PROTOCOL_VERSION } from '../src/net/protocol';
import { FishWorldManager } from '../src/world/fish';
import { FACTION_BERTHS } from '../src/world/islands/berths';
import { ISLAND_LOAD_DIST, IslandProps } from '../src/world/islands/islandProps';
import { CAVEIRA, KRAKEN, LANDMARKS, TERRAIN_LANDMARKS, LUA, MARINHA, PIRATE_OUTPOST, SPAWN, VOLCANO, applyLandmarks, landmarkGround, toLocal, type Landmark } from '../src/world/islands/landmarks';
import { LAYOUT, LAYOUT_VERSION, minPairwiseTorusDistance, seamOverrun, torusDistance } from '../src/world/islands/layout';
import { baseH, proceduralIslands } from '../src/world/terrain/heightField';

/** Posições antigas (layout 1): em anel em volta do posto pirata, que ficava com a vaga na origem. */
const OLD_PIRATE = { x: -14.8, z: -35.5 };
const ring = (r: number, b: number) => ({ x: Math.round(OLD_PIRATE.x + r * Math.sin(b)), z: Math.round(OLD_PIRATE.z + r * Math.cos(b)) });
const OLD: Record<string, { x: number; z: number }> = {
  pirate: OLD_PIRATE,
  caveira: ring(340, 0.5),
  lua: ring(340, -1.0),
  volcano: ring(340, -2.55),
  kraken: ring(340, 2.0),
  marinha: ring(580, -0.3)
};

const insideAny = (x: number, z: number) => LANDMARKS.some((L) => Math.hypot(x - L.x, z - L.z) < L.reach + 30);
/** Maior altura (m) do terreno desenhado numa grade local de 10 m em volta da origem da ilha. */
function peak(L: Landmark): number {
  let m = -Infinity;
  for (let lx = -L.reach; lx <= L.reach; lx += 10) {
    for (let lz = -L.reach; lz <= L.reach; lz += 10) {
      const [x, z] = [L.x + lx, L.z + lz];
      m = Math.max(m, applyLandmarks(x, z, -24));
    }
  }
  return m;
}

describe('world/islands: layout no toro', () => {
  it('as ilhas estão onde o layout manda: Kraken na origem, pirata e Marinha em lados opostos', () => {
    expect(LAYOUT_VERSION).toBe(2);
    for (const L of LANDMARKS) expect({ x: L.x, z: L.z }, L.id).toEqual(LAYOUT[L.id as keyof typeof LAYOUT]);
    expect(KRAKEN).toMatchObject({ x: 0, z: 0 });
    expect(Math.abs(PIRATE_OUTPOST.x + 2048)).toBeLessThanOrEqual(2);
    expect(Math.abs(MARINHA.x - 2048)).toBeLessThanOrEqual(2);
  });

  it('tabela de distâncias (caminho mais curto no toro): vizinhas ≥ 2,5 km e pirata–Marinha ≥ 5 km', () => {
    const table: string[] = [];
    for (let a = 0; a < LANDMARKS.length; a++) {
      for (let b = a + 1; b < LANDMARKS.length; b++) {
        const d = torusDistance(LANDMARKS[a], LANDMARKS[b]);
        table.push(`${LANDMARKS[a].id}-${LANDMARKS[b].id}=${Math.round(d)}`);
        expect(d, table[table.length - 1]).toBeGreaterThanOrEqual(2500);
      }
    }
    const pm = torusDistance(PIRATE_OUTPOST, MARINHA);
    expect(pm).toBeGreaterThanOrEqual(5000);
    expect(pm).toBeGreaterThan(5700); // o máximo possível no toro é W/2·√2 ≈ 5793 m
    expect(minPairwiseTorusDistance(LANDMARKS)).toBeGreaterThanOrEqual(2800);
  });

  it('minPairwiseTorusDistance dá a volta na emenda', () => {
    expect(torusDistance({ x: -4000, z: 0 }, { x: 4000, z: 0 })).toBe(192);
    expect(minPairwiseTorusDistance([{ x: 0, z: 0 }, { x: 4000, z: 0 }, { x: -4000, z: 100 }])).toBeLessThan(300);
    expect(minPairwiseTorusDistance([{ x: 1, z: 1 }])).toBe(Infinity);
  });

  it('o alcance de cada ilha fica a ≥ 800 m da emenda (±(W/2 − 800))', () => {
    for (const L of LANDMARKS) expect(seamOverrun(L, L.reach), L.id).toBeLessThanOrEqual(0);
  });

  it('terreno: os locais antigos viram mar aberto (−24 m) e os novos têm a ilha', () => {
    for (const L of LANDMARKS) {
      const o = OLD[L.id];
      if (!insideAny(o.x, o.z)) {
        expect(baseH(o.x, o.z), `${L.id} antigo`).toBeLessThan(-20);
        expect(archipelagoTerrain.getHeight(o.x, o.z), `${L.id} antigo`).toBeLessThan(-20);
        expect(landmarkGround(o.x, o.z, -24, 0), `${L.id} antigo`).toBe(0);
      }
      expect(peak(L), `${L.id} novo`).toBeGreaterThan(2);
    }
    // o centro do mundo é terra firme: a Ilha do Kraken
    expect(baseH(0, 0)).toBeGreaterThan(0);
    expect(archipelagoTerrain.getHeight(0, 0)).toBeGreaterThan(0);
    // e a ilha do Kraken mesmo (coordenada local) vale no ponto do mundo
    const [lx, lz] = toLocal(KRAKEN, 0, 0);
    expect(Math.hypot(lx, lz)).toBe(0);
  });

  it('o terreno procedural está pausado: fora das ilhas desenhadas é só mar aberto', () => {
    expect(proceduralIslands()).toBe(false);
    for (let x = -3300; x <= 3300; x += 53) {
      for (let z = -3300; z <= 3300; z += 59) {
        const near = TERRAIN_LANDMARKS.some((L) => Math.hypot(x - L.x, z - L.z) < L.reach);
        if (!near) expect(baseH(x, z), `(${x}, ${z})`).toBeLessThan(-20);
      }
    }
  });

  it('nenhuma ilha encosta em outra: as faixas de mistura com o mar não se cruzam (grade em volta de cada uma)', () => {
    for (const A of LANDMARKS) {
      for (let dx = -A.reach; dx <= A.reach; dx += 6) {
        for (let dz = -A.reach; dz <= A.reach; dz += 6) {
          const x = A.x + dx, z = A.z + dz;
          let n = 0;
          for (const L of LANDMARKS) {
            if (Math.hypot(x - L.x, z - L.z) > L.reach) continue;
            if (L.shore(...toLocal(L, x, z)) < L.blend[1]) n++;
          }
          expect(n, `(${x}, ${z})`).toBeLessThan(2);
        }
      }
    }
  });
});

describe('world/islands: partida e vagas no novo layout', () => {
  it('o jogo começa na vaga do píer pirata, em água funda, longe do Kraken (que fica na origem)', () => {
    expect(FACTION_BERTHS.pirata[0]).toMatchObject(SPAWN);
    expect(baseH(SPAWN.x, SPAWN.z)).toBeLessThan(-3);
    expect(torusDistance(SPAWN, KRAKEN)).toBeGreaterThan(2500);
    expect(torusDistance(SPAWN, PIRATE_OUTPOST)).toBeLessThan(60);
  });

  it('cada lado nasce no próprio píer: Pirata no posto pirata, Marinha no cais da Marinha, a ≥ 5 km uma da outra', () => {
    for (const b of FACTION_BERTHS.pirata) expect(torusDistance(b, PIRATE_OUTPOST)).toBeLessThan(90);
    for (const b of FACTION_BERTHS.marinha) expect(torusDistance(b, MARINHA)).toBeLessThan(90);
    expect(torusDistance(FACTION_BERTHS.pirata[0], FACTION_BERTHS.marinha[0])).toBeGreaterThan(5000);
    for (const f of ['pirata', 'marinha'] as const) {
      for (const b of FACTION_BERTHS[f]) {
        expect(baseH(b.x, b.z), f).toBeLessThan(-3);
        expect(b.foot.y, f).toBeGreaterThan(0.5); // o dono fica de pé no píer
      }
    }
  });
});

describe('world/islands: carga sob demanda no novo layout', () => {
  const started = (props: IslandProps) => (props as unknown as { pending: { name: string; started: boolean }[] }).pending.filter((p) => p.started).map((p) => p.name);

  it('na partida (píer pirata) nenhuma ilha pendente é baixada: todas estão ≫ ISLAND_LOAD_DIST', () => {
    for (const L of [CAVEIRA, LUA, VOLCANO, KRAKEN, MARINHA]) expect(torusDistance(SPAWN, L), L.id).toBeGreaterThan(2 * ISLAND_LOAD_DIST);
    const props = new IslandProps();
    props.update(SPAWN.x, SPAWN.z, 0);
    expect(started(props)).toEqual([]);
    expect(props.pendingCount).toBe(5);
    props.dispose();
  });

  it('cada ilha só é baixada com a câmera dentro de ISLAND_LOAD_DIST dela', () => {
    for (const [name, L] of [['Kraken', KRAKEN], ['Caveira', CAVEIRA], ['Lua Minguante', LUA], ['Vulcão', VOLCANO], ['Posto da Marinha', MARINHA]] as const) {
      const props = new IslandProps();
      props.update(L.x + ISLAND_LOAD_DIST + 50, L.z, 0);
      expect(started(props), `${name} fora`).toEqual([]);
      props.update(L.x + ISLAND_LOAD_DIST - 50, L.z, 0);
      expect(started(props), `${name} dentro`).toEqual([name]);
      props.dispose();
    }
  }, 30000);
});

describe('ecossistema e protocolo no novo layout', () => {
  it('a espécie de peixe de cada ilha existe (bioma "Mar Aberto" quando não há mapa de biomas)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.3);
    const fish = new FishWorldManager();
    for (const L of LANDMARKS) expect(fish.getSpeciesForLocation(L.x + 120, L.z), L.id).toMatch(/^[a-z_]+$/);
    vi.restoreAllMocks();
  });

  it('protocolo 6: cliente 5 não conversa mais com a sala', () => {
    expect(PROTOCOL_VERSION).toBe(6);
  });
});
