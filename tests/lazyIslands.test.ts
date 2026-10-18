// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { IslandProps, ISLAND_LOAD_DIST, PROPS_VISIBLE_DIST } from '../src/world/islands/islandProps';
import { CAVEIRA, PIRATE_OUTPOST, VOLCANO } from '../src/world/islands/landmarks';
import { WORLD_COLLIDERS } from '../src/world/islands/colliders';

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('world/islands: ilhas longe da partida sob demanda', () => {
  it('a abertura monta só a Ilha Pirata; as outras ficam pendentes', () => {
    const props = new IslandProps();
    expect(props.islands.map((i) => i.landmark)).toEqual([PIRATE_OUTPOST]);
    expect(props.pendingCount).toBe(5);
    props.dispose();
  });

  it('carrega antes de a ilha entrar na vista', () => {
    expect(ISLAND_LOAD_DIST).toBeGreaterThan(PROPS_VISIBLE_DIST + 200);
  });

  it('chegar perto de uma ilha baixa e monta ela, com colisores', async () => {
    const props = new IslandProps();
    const before = WORLD_COLLIDERS.size;
    props.update(CAVEIRA.x + ISLAND_LOAD_DIST - 50, CAVEIRA.z, 0);
    await props.loadAll();
    expect(props.islands.some((i) => i.landmark === CAVEIRA)).toBe(true);
    expect(props.pendingCount).toBe(0);
    expect(WORLD_COLLIDERS.size).toBeGreaterThan(before);
    // Ilha recém-chegada aparece pelo critério de distância
    props.update(VOLCANO.x, VOLCANO.z, 0);
    const volcano = props.islands.find((i) => i.landmark === VOLCANO)!;
    expect(volcano.root.visible).toBe(true);
    props.dispose();
  }, 60000);

  it('uma ilha que chega depois de descartar a cena não entra', async () => {
    const props = new IslandProps();
    props.update(CAVEIRA.x, CAVEIRA.z, 0);
    props.dispose();
    await settle();
    await props.loadAll();
    expect(props.islands.length).toBe(1);
    expect(props.group.children.length).toBe(2); // a Ilha Pirata + o grupo das ilhotas
  }, 60000);
});
