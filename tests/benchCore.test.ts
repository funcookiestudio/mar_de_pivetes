import { describe, expect, it } from 'vitest';
import {
  BENCH_PLAN, DayRecorder, EMPTY_STATS, PAUSE_MS, bandOf, buildDayReport, cameraAzimuthAt, dayStats, hourAt, percentile, scoreOf, statsOf, vsyncBound,
} from '../src/bench/benchCore';

describe('benchmark: contas', () => {
  it('as faixas do dia pela hora do jogo', () => {
    expect(bandOf(6)).toBe('amanhecer');
    expect(bandOf(12)).toBe('dia');
    expect(bandOf(17.5)).toBe('entardecer');
    expect(bandOf(22)).toBe('noite');
    expect(bandOf(3)).toBe('noite');
    expect(bandOf(24 + 12)).toBe('dia');
  });

  it('a hora percorre as 24 h em um dia de rodada, a partir das 6 h', () => {
    expect(hourAt(0)).toBe(6);
    expect(hourAt(BENCH_PLAN.daySeconds / 2)).toBeCloseTo(18, 9);
    expect(hourAt(BENCH_PLAN.daySeconds - 1e-9)).toBeCloseTo(6, 6);
  });

  it('a câmera dá uma volta no dia', () => {
    expect(cameraAzimuthAt(0, 1)).toBe(1);
    expect(cameraAzimuthAt(BENCH_PLAN.daySeconds, 1)).toBeCloseTo(1 + Math.PI * 2, 9);
    expect(cameraAzimuthAt(BENCH_PLAN.daySeconds / 2, 0)).toBeCloseTo(Math.PI, 9);
  });

  it('percentil interpolado e estatísticas de tempos de quadro', () => {
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([10], 0.99)).toBe(10);
    expect(percentile([10, 20], 0.5)).toBe(15);
    const frames = Array.from({ length: 100 }, (_, i) => (i === 99 ? 200 : 16.7));
    const s = statsOf(frames);
    expect(s.n).toBe(100);
    expect(s.p50).toBeCloseTo(16.7, 6);
    expect(s.p99).toBeGreaterThan(16.7);
    expect(s.hitches).toBe(1);
    expect(s.long).toBe(1);
    expect(s.fps).toBeCloseTo(1000 / s.avgMs, 9);
    expect(statsOf([])).toEqual(EMPTY_STATS);
  });

  it('a nota: 100 em 60 FPS firmes, cai com FPS baixo e com travadas', () => {
    expect(scoreOf({ fps: 60, fpsLow: 60 })).toBe(100);
    expect(scoreOf({ fps: 90, fpsLow: 90 })).toBe(100);
    expect(scoreOf({ fps: 30, fpsLow: 30 })).toBe(50);
    expect(scoreOf({ fps: 60, fpsLow: 20 })).toBe(67);
    expect(scoreOf({ fps: 0, fpsLow: 0 })).toBe(0);
  });

  it('preso ao vsync: mediana perto de 16,7 ms', () => {
    expect(vsyncBound({ p50: 16.7 })).toBe(true);
    expect(vsyncBound({ p50: 25 })).toBe(false);
    expect(vsyncBound({ p50: 0 })).toBe(false);
  });
});

describe('benchmark: gravação do dia', () => {
  const play = (fn: (t: number) => number, step = 1 / 60) => {
    const rec = new DayRecorder();
    for (let t = 0; t < BENCH_PLAN.daySeconds; t += step) rec.push(fn(t), t, hourAt(t));
    return rec;
  };

  it('separa por faixa e acha a tendência de aquecimento (FPS cai de 60 para 30)', () => {
    const rec = play((t) => 1000 / (60 - 30 * (t / BENCH_PLAN.daySeconds)));
    const d = dayStats(rec);
    for (const b of ['amanhecer', 'dia', 'entardecer', 'noite'] as const) expect(d.bands[b].n).toBeGreaterThan(0);
    expect(d.firstMin.fps).toBeGreaterThan(d.lastMin.fps);
    expect(d.trendPct).toBeLessThan(-30);
    expect(d.overall.n).toBe(rec.all.length);
    expect(d.firstMin.n).toBeGreaterThan(3000); // 60 s a 60 Hz
    expect(d.lastMin.n).toBeGreaterThan(3000);
  });

  it('descarta pausas (aba escondida) e as conta', () => {
    const rec = new DayRecorder();
    rec.push(16.7, 1, 6);
    rec.push(PAUSE_MS + 1, 2, 6);
    expect(rec.all).toHaveLength(1);
    expect(dayStats(rec).paused).toBe(1);
  });

  it('o relatório traz nota, faixas, tendência e avisos', () => {
    const day = dayStats(play(() => 16.7));
    const text = buildDayReport({ when: '2026-01-01T00:00:00Z', device: 'Mali-G76', preset: 'mobile', resolution: 'pixelRatio 1.00', day, gpuMs: 9.5, heapStartMB: 90, heapEndMB: 95, compiled: 2 });
    expect(text).toContain('NOTA 100/100');
    expect(text).toContain('Mali-G76');
    expect(text).toContain('Amanhecer (5–8 h)');
    expect(text).toContain('Noite (20–5 h)');
    expect(text).toContain('GPU média 9.5 ms');
    expect(text).toContain('Heap JS: 90.0 → 95.0 MB (+5.0)');
    expect(text).toContain('Shaders compilados durante a rodada: 2');
    expect(text).toContain('vsync');
    const slow = dayStats(play((t) => 1000 / (60 - 30 * (t / BENCH_PLAN.daySeconds))));
    expect(buildDayReport({ when: 'x', device: 'd', preset: 'p', resolution: 'r', day: slow, gpuMs: null, heapStartMB: null, heapEndMB: null, compiled: 0 })).toContain('provável aquecimento');
  });
});
