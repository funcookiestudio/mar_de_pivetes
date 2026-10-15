import { afterEach, describe, expect, it } from 'vitest';
import { ArchipelagoTerrainManager, CELL, CS, CW, TARGET_ACTIVE_CHUNKS, W } from '../src/world/archipelago';
import { baseH, setTerrainSeedOffset } from '../src/world/terrain/heightField';

describe('world/archipelago ArchipelagoTerrainManager', () => {
  afterEach(() => setTerrainSeedOffset(0, 0));

  it('getHeight coincide com baseH + edição nos vértices', () => {
    const t = new ArchipelagoTerrainManager();
    expect(t.getHeight(10 * CELL, -7 * CELL)).toBe(baseH(10 * CELL, -7 * CELL));
    t.getEdit(10, -7, true)![0] = 1.5;
    expect(t.getHeight(10 * CELL, -7 * CELL)).toBeCloseTo(baseH(10 * CELL, -7 * CELL) + 1.5, 10);
    t.dispose();
  });

  it('getHeight interpola de forma contínua e dentro dos limites da célula', () => {
    const t = new ArchipelagoTerrainManager();
    for (const [i, j] of [[3, 4], [4, 4], [-5, 2], [-6, -3]]) {
      const x0 = i * CELL;
      const z0 = j * CELL;
      const hs = [t.getHeight(x0, z0), t.getHeight(x0 + CELL, z0), t.getHeight(x0, z0 + CELL), t.getHeight(x0 + CELL, z0 + CELL)];
      const lo = Math.min(...hs) - 1e-9;
      const hi = Math.max(...hs) + 1e-9;
      for (const [fx, fz] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.5, 0.5]]) {
        const h = t.getHeight(x0 + fx * CELL, z0 + fz * CELL);
        expect(h).toBeGreaterThanOrEqual(lo);
        expect(h).toBeLessThanOrEqual(hi);
      }
      // continuidade perto de um vértice
      expect(Math.abs(t.getHeight(x0 + 1e-6, z0 + 1e-6) - hs[0])).toBeLessThan(1e-3);
    }
    t.dispose();
  });

  it('stream mantém 64 chunks e não recalcula com o foco no mesmo chunk', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(5, 5, true);
    expect(t.chunks.size).toBe(TARGET_ACTIVE_CHUNKS);
    const first = new Set(t.chunks.keys());
    t.stream(5 + CW * 0.5, 5, false);
    expect(new Set(t.chunks.keys())).toEqual(first);
    t.stream(5 + CW * 3, 5, true);
    expect(t.chunks.size).toBe(TARGET_ACTIVE_CHUNKS);
    expect(new Set(t.chunks.keys())).not.toEqual(first);
    t.dispose();
  });

  it('stream em fatias entrega os mesmos chunks, com as mesmas alturas, que o carregamento imediato', () => {
    const a = new ArchipelagoTerrainManager();
    a.stream(0, 0, true);
    const b = new ArchipelagoTerrainManager();
    b.streamBudgetMs = 0; // uma linha de vértices por chamada: o caso mais fatiado possível
    let calls = 0;
    while (b.chunks.size < TARGET_ACTIVE_CHUNKS && calls < 100000) {
      b.stream(0, 0, false);
      calls++;
    }
    expect(b.chunks.size).toBe(TARGET_ACTIVE_CHUNKS);
    expect(calls).toBeGreaterThan(TARGET_ACTIVE_CHUNKS); // levou vários quadros, não um só
    for (const [key, ca] of a.chunks) {
      const cb = b.chunks.get(key)!;
      expect(Array.from(cb.base)).toEqual(Array.from(ca.base));
      expect(Array.from(cb.pos)).toEqual(Array.from(ca.pos));
    }
    a.dispose();
    b.dispose();
  });

  it('stream em fatias: andando, nenhum quadro constrói mais de um chunk com orçamento mínimo', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    t.streamBudgetMs = 0;
    t.stream(CW * 1.5, 0, false); // um chunk adiante: as novas fileiras ficam na borda, longe do anel de 3x3
    let worst = 0;
    for (let k = 0; k < 400; k++) {
      const before = t.chunks.size;
      t.stream(CW * 1.5, 0, false);
      worst = Math.max(worst, t.chunks.size - before);
    }
    expect(worst).toBeLessThanOrEqual(1);
    expect(t.chunks.size).toBe(TARGET_ACTIVE_CHUNKS);
    t.dispose();
  });

  it('stream em fatias: o anel de 3x3 ao redor do foco é criado na hora, mesmo sem orçamento', () => {
    const t = new ArchipelagoTerrainManager();
    t.streamBudgetMs = 0;
    t.stream(CW * 20 + 5, 5, false); // salto longe (ou FPS tão baixo que o carregamento não acompanhou)
    const cx = Math.floor((CW * 20 + 5) / CW);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) expect(t.chunks.has(`${cx + dx},${dz}`)).toBe(true);
    expect(t.chunks.size).toBeLessThan(TARGET_ACTIVE_CHUNKS); // o resto continua em fatias
    t.dispose();
  });

  it('o anel criado na hora tem as mesmas alturas que o carregamento imediato', () => {
    const a = new ArchipelagoTerrainManager();
    a.stream(CW * 7, 0, true);
    const b = new ArchipelagoTerrainManager();
    b.streamBudgetMs = 0;
    b.stream(CW * 7, 0, false);
    for (const [key, cb] of b.chunks) expect(Array.from(cb.base)).toEqual(Array.from(a.chunks.get(key)!.base));
    a.dispose();
    b.dispose();
  });

  it('trocar a seed no meio de um chunk em construção descarta o trabalho antigo', () => {
    const t = new ArchipelagoTerrainManager();
    t.streamBudgetMs = 0;
    t.setSeed(0, 0);
    t.stream(0, 0, false); // deixa um chunk pela metade
    t.setSeed(123, 456);
    const ref = new ArchipelagoTerrainManager();
    ref.setSeed(123, 456);
    ref.stream(0, 0, true);
    let calls = 0;
    while (t.chunks.size < TARGET_ACTIVE_CHUNKS && calls++ < 100000) t.stream(0, 0, false);
    for (const [key, c] of ref.chunks) expect(Array.from(t.chunks.get(key)!.base)).toEqual(Array.from(c.base));
    t.dispose();
    ref.setSeed(0, 0); // a seed é global: devolve ao padrão para os outros testes
    ref.dispose();
  });

  it('o base do chunk (via cache compartilhado) é idêntico a baseH calculado direto, também com cache já preenchido', () => {
    const t = new ArchipelagoTerrainManager();
    // Pré-aquece o cache como o mapa de altura do oceano faz: lê alturas da mesma grade de vértices
    for (let j = -4; j <= 20; j++) for (let i = -4; i <= 40; i++) t.getHeight(i * CELL, j * CELL);
    const ch = t.addChunk(1, 0);
    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++) expect(ch.base[j * W + i]).toBe(Math.fround(baseH((CS + i) * CELL, j * CELL)));
    }
    t.dispose();
  });

  it('modifyArea altera a altura e preserva o delta ao recarregar o chunk', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    const before = t.getHeight(0, 0);
    t.carve(0, 0, 1.5, 2.0, true);
    expect(t.getHeight(0, 0)).toBeLessThan(before);
    const after = t.getHeight(0, 0);
    t.stream(CW * 20, 0, true);
    t.stream(0, 0, true);
    expect(t.getHeight(0, 0)).toBe(after);
    expect(CS * CELL).toBe(CW);
    t.dispose();
  });

  it('fillChunk parcial produz a mesma malha que um refill completo', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    t.carve(3, 3, 3.0, 2.0, true);
    const ch = t.chunks.get('0,0')!;
    const partial = { pos: ch.pos.slice(), col: ch.col.slice() };
    t.fillChunk(ch);
    expect(Array.from(ch.pos)).toEqual(Array.from(partial.pos));
    expect(Array.from(ch.col)).toEqual(Array.from(partial.col));
    t.dispose();
  });

  it('exportState/importState preservam seed e edições (via JSON)', () => {
    const a = new ArchipelagoTerrainManager();
    setTerrainSeedOffset(321, -654);
    a.carve(10, 12, 2.0, 1.5, true);
    const h = a.getHeight(10, 12);
    const saved = JSON.parse(JSON.stringify(a.exportState()));
    setTerrainSeedOffset(0, 0);
    a.edits.clear();
    const b = new ArchipelagoTerrainManager();
    b.importState(saved);
    expect(b.getSeed()).toEqual({ sx: 321, sz: -654 });
    expect(b.getHeight(10, 12)).toBeCloseTo(h, 5);
    a.dispose();
    b.dispose();
  });

  it('boom cria partículas e tremor que se dissipam com updateEffects', () => {
    const t = new ArchipelagoTerrainManager();
    t.stream(0, 0, true);
    t.boom(2, 1, 2);
    expect(t.cameraShake).toBe(1);
    expect(t.getParticleCount()).toBe(40);
    for (let k = 0; k < 120; k++) t.updateEffects(1 / 30);
    expect(t.cameraShake).toBe(0);
    expect(t.getParticleCount()).toBe(0);
    t.dispose();
  });

  it('resetWorld devolve a seed usada e aceita um gerador determinístico', () => {
    const t = new ArchipelagoTerrainManager();
    const a = t.resetWorld(undefined, undefined, undefined, undefined, () => 0.25);
    expect([a.seedX, a.seedZ]).toEqual([2500, 2500]);
    expect(t.getSeed()).toEqual({ sx: 2500, sz: 2500 });
    const b = t.resetWorld(11, 22);
    expect([b.seedX, b.seedZ]).toEqual([11, 22]);
    t.dispose();
  });
});

describe('world/terrain/worldState parseTerrainWorld', () => {
  it('aceita o que exportState gera e recusa JSON malformado', async () => {
    const { parseTerrainWorld } = await import('../src/world/terrain/worldState');
    const t = new ArchipelagoTerrainManager();
    t.carve(4, 4, 2.0, 1.0, true);
    const json = JSON.stringify(t.exportState());
    expect(parseTerrainWorld(json)).toEqual(t.exportState());
    expect(parseTerrainWorld('não é json')).toBeNull();
    expect(parseTerrainWorld('{"seedX":1,"seedZ":2,"edits":[[1,2,3]]}')).toBeNull();
    expect(parseTerrainWorld('{"seedX":"a","seedZ":2,"edits":[]}')).toBeNull();
    t.dispose();
  });
});
