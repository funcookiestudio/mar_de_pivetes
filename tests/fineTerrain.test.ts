// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { cellInterp, FINE, FineLayer, SUB } from '../src/world/terrain/fineTerrain';
import { ArchipelagoTerrainManager, CELL, CS } from '../src/world/archipelago';
import { setTerrainSeedOffset } from '../src/world/terrain/heightField';
import { parseTerrainWorld } from '../src/world/terrain/worldState';

describe('terrain/fine: interpolação e marcação', () => {
  it('cellInterp devolve os cantos e é contínua na diagonal das duas orientações', () => {
    for (const flip of [0, 1]) {
      expect(cellInterp(0, 0, flip, 1, 2, 3, 4)).toBeCloseTo(1);
      expect(cellInterp(1, 0, flip, 1, 2, 3, 4)).toBeCloseTo(2);
      expect(cellInterp(0, 1, flip, 1, 2, 3, 4)).toBeCloseTo(3);
      expect(cellInterp(1, 1, flip, 1, 2, 3, 4)).toBeCloseTo(4);
    }
    // Sobre a diagonal os dois triângulos dão o mesmo valor
    const e = 1e-9;
    expect(cellInterp(0.3 + e, 0.3, 0, 0, 5, 1, 9)).toBeCloseTo(cellInterp(0.3, 0.3 + e, 0, 0, 5, 1, 9), 6);
    expect(cellInterp(0.3 - e, 0.7 - e, 1, 0, 5, 1, 9)).toBeCloseTo(cellInterp(0.3 + e, 0.7 + e, 1, 0, 5, 1, 9), 6);
  });

  it('um vértice fino na aresta marca as duas células; num canto, as quatro', () => {
    const f = new FineLayer();
    f.ensure(SUB, 1);
    expect(f.hasCell(0, 0) && f.hasCell(1, 0)).toBe(true);
    expect(f.cells.size).toBe(2);
    const g = new FineLayer();
    g.ensure(SUB, SUB);
    expect(g.cells.size).toBe(4);
  });

  it('delta interpola o desvio fino e é zero fora das células finas', () => {
    const f = new FineLayer();
    f.ensure(2, 2)[0] = -1;
    expect(f.delta(2 * FINE, 2 * FINE)).toBeCloseTo(-1);
    expect(f.delta(2.5 * FINE, 2 * FINE)).toBeCloseTo(-0.5);
    expect(f.delta(10, 10)).toBe(0);
  });

  it('exporta e importa os mesmos vértices (inclusive negativos)', () => {
    const f = new FineLayer();
    f.ensure(-7, 13).set([-0.5, 0.3, 0.1]);
    f.ensure(400, -2).set([1, 0, 0]);
    const g = new FineLayer();
    g.import(f.export());
    expect(Array.from(g.get(-7, 13)!)).toEqual(Array.from(f.get(-7, 13)!));
    expect(g.get(400, -2)![0]).toBeCloseTo(1);
    expect(g.cells.size).toBe(f.cells.size);
  });
});

describe('world/archipelago: escavação em detalhe fino', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('a pá abre um buraco de ~0,5 m de detalhe sem mexer a 2 m dali', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    const x = 5.3, z = 6.1;
    const h0 = t.getHeight(x, z), far0 = t.getHeight(x + 2, z);
    const moved = t.shovelAt(x, h0, z, 'dig');
    expect(moved).toBeGreaterThan(0);
    expect(t.getHeight(x, z)).toBeLessThan(h0 - 0.2);
    expect(t.getHeight(x + 2, z)).toBeCloseTo(far0, 6);
    expect(t.fine.cells.size).toBeGreaterThan(0);
    // O chunk passou a ter mais triângulos que os 512 da malha grossa
    const ch = t.chunks.get('0,0')!;
    expect(ch.pos.length / 9).toBeGreaterThan(CS * CS * 2);
    t.dispose();
  });

  it('a altura é contínua ao cruzar de uma célula fina para uma grossa', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    t.shovelAt(5, 0, 5, 'dig');
    // Percorre uma linha que sai da área escavada
    let prev = t.getHeight(3, 5);
    for (let x = 3.01; x < 10; x += 0.01) {
      const h = t.getHeight(x, 5);
      expect(Math.abs(h - prev)).toBeLessThan(0.05);
      prev = h;
    }
    t.dispose();
  });

  it('o detalhe fino vai no mundo salvo e volta ao carregar', () => {
    const a = new ArchipelagoTerrainManager();
    a.shovelAt(3, 0, 3, 'dig');
    const h = a.getHeight(3, 3);
    const saved = parseTerrainWorld(JSON.stringify(a.exportState()))!;
    expect(saved.fine!.length).toBe(a.fine.size);
    const b = new ArchipelagoTerrainManager();
    b.importState(saved);
    expect(b.getHeight(3, 3)).toBeCloseTo(h, 5);
    // Mundo salvo antes do detalhe fino ainda carrega
    expect(parseTerrainWorld(JSON.stringify({ seedX: 0, seedZ: 0, edits: [] }))).not.toBeNull();
    a.dispose();
    b.dispose();
  });

  it('a cratera da bomba é funda no centro e tem borda', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    const h0 = t.getHeight(8, 8), rim0 = t.getHeight(8 + 2.4, 8);
    t.boom(8, h0, 8, 2.2);
    expect(t.getHeight(8, 8)).toBeLessThan(h0 - 2);
    expect(t.getHeight(8 + 2.4, 8)).toBeGreaterThan(rim0);
    expect(CELL / FINE).toBe(SUB);
    t.dispose();
  });
});
