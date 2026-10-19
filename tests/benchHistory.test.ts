import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_RUNS, diffRuns, diffText, loadRuns, previousOf, saveRun, clearRuns, type SavedRun } from '../src/bench/benchHistory';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  } as Storage;
});

const run = (when: string, o: Partial<SavedRun> = {}): SavedRun => ({ when, device: 'G76', preset: 'mobile', resolution: 'x', score: 50, fps: 40, fpsLow: 30, p99: 30, trendPct: 0, cost: { ocean: 5, sky: 1 }, ...o });

describe('benchHistory', () => {
  it('guarda a mais nova primeiro, limita e limpa', () => {
    let l: SavedRun[] = [];
    for (let i = 0; i < MAX_RUNS + 3; i++) l = saveRun(run(`2026-01-${String(i + 1).padStart(2, '0')}`), l);
    expect(loadRuns().length).toBe(MAX_RUNS);
    expect(loadRuns()[0].when).toBe('2026-01-13');
    clearRuns();
    expect(loadRuns()).toEqual([]);
  });
  it('lixo no armazenamento vira lista vazia', () => {
    store.set('mar-de-pivetes:bench-runs', '{oops');
    expect(loadRuns()).toEqual([]);
  });
  it('compara só com o mesmo aparelho e preset', () => {
    const a = run('b', { device: 'outro' }), b = run('a');
    expect(previousOf(run('c'), [a, b])).toBe(b);
    expect(previousOf(run('c', { preset: 'high' }), [a, b])).toBeNull();
  });
  it('diferença de nota, FPS e custo (ignora mudanças pequenas)', () => {
    const d = diffRuns(run('n', { score: 60, fps: 50, p99: 20, cost: { ocean: 2, sky: 1.2 } }), run('o'));
    expect(d.scoreDelta).toBe(10);
    expect(d.fpsDelta).toBe(10);
    expect(d.cost).toEqual([{ key: 'ocean', deltaMs: -3 }]);
    expect(diffText(run('n'), run('o'))).toContain('Comparação');
  });
});
