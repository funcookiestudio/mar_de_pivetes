import { describe, expect, it } from 'vitest';
import { TERRAIN_SEND_MS, TerrainOutbox, type TerrainOutboxDeps } from '../src/net/terrainSync';
import { cellKey, TERRAIN_MAX_CELLS, TERRAIN_REACH, type TerrainCell } from '../src/net/protocol';

function setup(at = { x: 0, z: 0 }) {
  let t = 1000;
  const timers: { at: number; fn: () => void }[] = [];
  const coarse = new Map<number, number[]>();
  const fine = new Map<number, number[]>();
  const sent: { at: number; coarse: TerrainCell[]; fine: TerrainCell[] }[] = [];
  const deps: TerrainOutboxDeps = {
    readCoarse: (k) => coarse.get(k) ?? null,
    readFine: (k) => fine.get(k) ?? null,
    where: () => at,
    send: (c, f) => (sent.push({ at: t, coarse: c, fine: f }), true),
    now: () => t,
    setTimeout: (fn, ms) => timers.push({ at: t + ms, fn }),
  };
  const run = (ms: number) => {
    const end = t + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift();
      t = next.at;
      next.fn();
    }
    t = end;
  };
  return { box: new TerrainOutbox(deps), coarse, fine, sent, run };
}

describe('multiplayer: envio do terreno', () => {
  it('junta golpes seguidos e manda o valor atual de cada célula uma vez', () => {
    const s = setup();
    const k = cellKey(2, 3);
    s.fine.set(k, [-0.1, 0.5, 0]);
    s.box.mark([], [k]);
    s.fine.set(k, [-0.3, 0.9, 0]);
    s.box.mark([], [k]);
    s.run(0);
    expect(s.sent).toEqual([{ at: 1000, coarse: [], fine: [[k, -0.3, 0.9, 0]] }]);
    expect(s.box.pending).toBe(0);
  });

  it('no máximo uma mensagem a cada TERRAIN_SEND_MS (a sala aceita 8 por segundo)', () => {
    const s = setup();
    for (let i = 0; i < 10; i++) {
      s.coarse.set(cellKey(i, 0), [-0.5, 0, 0]);
      s.box.mark([cellKey(i, 0)], []);
      s.run(20);
    }
    s.run(2000);
    const gaps = s.sent.slice(1).map((m, i) => m.at - s.sent[i].at);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(TERRAIN_SEND_MS);
    expect(s.sent.flatMap((m) => m.coarse).length).toBe(10);
    expect(1000 / TERRAIN_SEND_MS).toBeLessThanOrEqual(8);
  });

  it('uma bomba grande vai em mais de uma mensagem, sem passar do limite de células', () => {
    const s = setup();
    const keys: number[] = [];
    for (let a = -20; a < 20; a++) for (let b = -20; b < 20; b++) {
      s.fine.set(cellKey(a, b), [-1, 1, 1]);
      keys.push(cellKey(a, b));
    }
    s.box.mark([], keys);
    s.run(2000);
    expect(s.sent.length).toBe(Math.ceil(keys.length / TERRAIN_MAX_CELLS));
    for (const m of s.sent) expect(m.coarse.length + m.fine.length).toBeLessThanOrEqual(TERRAIN_MAX_CELLS);
    expect(s.sent.flatMap((m) => m.fine).length).toBe(keys.length);
  });

  it('não manda célula fora do alcance da sala nem a que sumiu', () => {
    const s = setup({ x: 100, z: 0 });
    const near = cellKey(50, 0); // (100, 0) m
    const far = cellKey(50 + Math.ceil(TERRAIN_REACH / 2) + 1, 0);
    const gone = cellKey(51, 0);
    s.coarse.set(near, [-1, 0, 0]).set(far, [-1, 0, 0]);
    s.box.mark([near, far, gone], []);
    s.run(0);
    expect(s.sent).toEqual([{ at: 1000, coarse: [[near, -1, 0, 0]], fine: [] }]);
  });

  it('esquece o pendente ao sair da sala', () => {
    const s = setup();
    s.coarse.set(1, [0, 0, 0]);
    s.box.mark([cellKey(0, 0)], []);
    s.box.clear();
    s.run(500);
    expect(s.sent).toEqual([]);
  });
});
