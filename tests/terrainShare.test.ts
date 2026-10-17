// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ArchipelagoTerrainManager, CELL, CS } from '../src/world/archipelago';
import { setTerrainSeedOffset } from '../src/world/terrain/heightField';
import { cellIndex, type FxKind, type TerrainCell } from '../src/net/protocol';

/** O que o terreno avisou: chaves mudadas e efeitos. */
function listen(t: ArchipelagoTerrainManager) {
  const coarse = new Set<number>();
  const fine = new Set<number>();
  const fx: FxKind[] = [];
  t.onCellsChanged = (c, f) => {
    c.forEach((k) => coarse.add(k));
    f.forEach((k) => fine.add(k));
  };
  t.onFx = (k) => fx.push(k);
  return { coarse, fine, fx };
}

/** Como o multiplayer manda: o valor atual de cada célula avisada. */
function cells(t: ArchipelagoTerrainManager, coarse: Iterable<number>, fine: Iterable<number>): [TerrainCell[], TerrainCell[]] {
  const c: TerrainCell[] = [...coarse].map((k) => {
    const e = t.edits.get(k)!;
    return [k, e[0], e[1], e[2]];
  });
  const f: TerrainCell[] = [...fine].map((k) => {
    const [a, b] = cellIndex(k);
    const e = t.fine.get(a, b)!;
    return [k, e[0], e[1], e[2]];
  });
  return [c, f];
}

const tris = (t: ArchipelagoTerrainManager, x: number, z: number) => {
  const ch = t.chunks.get(`${Math.floor(x / CELL / CS)},${Math.floor(z / CELL / CS)}`)!;
  return ch.geo.attributes.position.count;
};

describe('multiplayer: terreno compartilhado', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('a pá avisa as células finas e o efeito; aplicadas em outro jogador, dão o mesmo buraco, sem eco', () => {
    const a = new ArchipelagoTerrainManager();
    const b = new ArchipelagoTerrainManager();
    a.stream(5, 5, true);
    b.stream(5, 5, true);
    const heard = listen(a);
    const before = tris(b, 5, 5);
    const moved = a.shovelAt(5, a.getHeight(5, 5), 5, 'dig');
    expect(moved).toBeGreaterThan(0);
    expect(heard.fine.size).toBeGreaterThan(0);
    expect(heard.fx).toEqual(['dig']);

    const echo = listen(b);
    const [c, f] = cells(a, heard.coarse, heard.fine);
    b.applyCells(c, f);
    expect(echo.fine.size + echo.coarse.size).toBe(0);
    expect(echo.fx).toEqual([]);
    for (const [x, z] of [[5, 5], [5.3, 4.8], [4.6, 5.4]]) expect(b.getHeight(x, z)).toBeCloseTo(a.getHeight(x, z), 6);
    // O chunk do outro foi redesenhado com o detalhe fino
    expect(tris(b, 5, 5)).toBeGreaterThan(before);
  });

  it('mudança na malha grossa (casco raspando o fundo) também é avisada e aplicada', () => {
    const a = new ArchipelagoTerrainManager();
    const b = new ArchipelagoTerrainManager();
    const heard = listen(a);
    a.carve(12, 12, 3, 1);
    expect(heard.coarse.size).toBeGreaterThan(0);
    const [c, f] = cells(a, heard.coarse, heard.fine);
    b.applyCells(c, f);
    expect(b.getHeight(12, 12)).toBeCloseTo(a.getHeight(12, 12), 6);
  });

  it('a bomba avisa o estouro; o efeito dos outros não muda o relevo nem é repassado', () => {
    const a = new ArchipelagoTerrainManager();
    a.stream(0, 0, true);
    const heard = listen(a);
    a.explodeAt(20, a.getHeight(20, 20), 20);
    a.blastOnly(0, 0, 0);
    a.splashBoom(0, 0);
    expect(heard.fx).toEqual(['boom', 'blast', 'splash']);

    const b = new ArchipelagoTerrainManager();
    const echo = listen(b);
    const h = b.getHeight(20, 20);
    for (const k of ['boom', 'blast', 'splash', 'dig', 'fill', 'pick'] as const) b.remoteFx(k, 20, h, 20, true);
    expect(b.getHeight(20, 20)).toBe(h);
    expect(echo.fx).toEqual([]);
    expect(echo.fine.size + echo.coarse.size).toBe(0);
    expect(b.getParticleCount()).toBeGreaterThan(0);
  });

  it('ao entrar na sala, o mundo dela substitui as alterações locais', () => {
    const room = new ArchipelagoTerrainManager();
    const me = new ArchipelagoTerrainManager();
    room.stream(0, 0, true);
    me.stream(0, 0, true);
    room.shovelAt(6, 0, 6, 'dig');
    me.shovelAt(-6, 0, -6, 'fill');
    const hBefore = new ArchipelagoTerrainManager().getHeight(-6, -6);
    expect(me.getHeight(-6, -6)).not.toBeCloseTo(hBefore, 3);

    const saved = room.exportState();
    me.replaceWorld({ edits: saved.edits as TerrainCell[], fine: (saved.fine ?? []) as TerrainCell[] });
    expect(me.getHeight(-6, -6)).toBeCloseTo(hBefore, 6);
    expect(me.getHeight(6, 6)).toBeCloseTo(room.getHeight(6, 6), 6);
    expect(me.fine.size).toBe(room.fine.size);
  });
});
