import { describe, expect, it } from 'vitest';
import { COARSE_CELLS, FINE_CELLS, HALF_WORLD, WORLD_SIZE, nearestImage, wrap, wrapCell, wrapDelta } from '../src/core/torus';

/** Gerador determinístico simples. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const samples = (n: number, span: number, seed = 7): number[] => {
  const r = rng(seed);
  return Array.from({ length: n }, () => (r() - 0.5) * span);
};

describe('core/torus', () => {
  it('constantes: múltiplo do chunk, do terreno distante e da célula', () => {
    expect(WORLD_SIZE).toBe(8192);
    expect(WORLD_SIZE % 32).toBe(0);
    expect(WORLD_SIZE % 8).toBe(0);
    expect(COARSE_CELLS).toBe(4096);
    expect(FINE_CELLS).toBe(16384);
  });

  it('wrap cai em [-W/2, W/2) e é idempotente', () => {
    for (const v of [...samples(2000, 100000), 5000, -9000, 1e9, -1e9]) {
      const w = wrap(v);
      expect(w).toBeGreaterThanOrEqual(-HALF_WORLD);
      expect(w).toBeLessThan(HALF_WORLD);
      expect(wrap(w)).toBe(w);
    }
  });

  it('wrap: bordas e valores grandes', () => {
    expect(wrap(HALF_WORLD)).toBe(-HALF_WORLD);
    expect(wrap(-HALF_WORLD)).toBe(-HALF_WORLD);
    expect(wrap(HALF_WORLD - 1e-9)).toBeCloseTo(HALF_WORLD, 6);
    expect(wrap(5000)).toBe(5000 - WORLD_SIZE);
    expect(wrap(-9000)).toBe(-9000 + WORLD_SIZE);
    expect(wrap(3 * WORLD_SIZE + 17)).toBe(17);
    expect(wrap(-1000 * WORLD_SIZE + 0.25)).toBe(0.25);
  });

  it('wrap: dentro do intervalo devolve o mesmo valor (mesmos bits); zero negativo continua zero', () => {
    for (const v of samples(2000, WORLD_SIZE - 1)) expect(Object.is(wrap(v), v)).toBe(true);
    expect(wrap(-0) === 0).toBe(true);
    expect(wrap(0)).toBe(0);
    expect(wrapDelta(-0, 0) === 0).toBe(true);
    expect(wrapDelta(3, 3) === 0).toBe(true);
    expect(Number.isNaN(wrap(NaN))).toBe(true);
  });

  it('wrap é exato: wrap(v + k·W) == wrap(v)', () => {
    for (const v of samples(500, WORLD_SIZE)) {
      for (const k of [-3, -1, 1, 2, 7]) expect(wrap(v + k * WORLD_SIZE)).toBeCloseTo(wrap(v), 9);
    }
  });

  it('wrapDelta: caminho mais curto, antissimétrico e invariante a imagens', () => {
    expect(wrapDelta(4090, -4090)).toBe(12); // dá a volta pela emenda
    expect(wrapDelta(-4090, 4090)).toBe(-12);
    expect(wrapDelta(0, HALF_WORLD)).toBe(-HALF_WORLD); // empate cai no -W/2
    for (const a of samples(300, 40000, 1)) {
      for (const b of samples(5, 40000, 2)) {
        const d = wrapDelta(a, b);
        expect(d).toBeGreaterThanOrEqual(-HALF_WORLD);
        expect(d).toBeLessThan(HALF_WORLD);
        if (Math.abs(d) < HALF_WORLD - 1e-6) expect(wrapDelta(b, a)).toBeCloseTo(-d, 9);
        expect(wrapDelta(a + WORLD_SIZE, b - 2 * WORLD_SIZE)).toBeCloseTo(d, 6);
        // a + d é uma imagem de b
        expect(wrap(a + d)).toBeCloseTo(wrap(b), 6);
      }
    }
  });

  it('nearestImage: a imagem de v mais perto de ref', () => {
    expect(nearestImage(-4090, 4090)).toBe(-4090 + WORLD_SIZE);
    expect(nearestImage(4090, -4090)).toBe(4090 - WORLD_SIZE);
    expect(nearestImage(100, 130)).toBe(100); // já perto: intacto
    for (const ref of samples(200, 100000, 3)) {
      for (const v of samples(5, 100000, 4)) {
        const n = nearestImage(v, ref);
        expect(Math.abs(n - ref)).toBeLessThanOrEqual(HALF_WORLD);
        expect(wrap(n)).toBeCloseTo(wrap(v), 6);
        // idempotente
        expect(nearestImage(n, ref)).toBe(n);
      }
    }
  });

  it('wrapCell: índices de célula módulo N em [-N/2, N/2)', () => {
    for (const n of [COARSE_CELLS, FINE_CELLS]) {
      expect(wrapCell(n / 2, n)).toBe(-n / 2);
      expect(wrapCell(-n / 2, n)).toBe(-n / 2);
      expect(wrapCell(n / 2 - 1, n)).toBe(n / 2 - 1);
      expect(wrapCell(5 + n, n)).toBe(5);
      expect(wrapCell(5 - 3 * n, n)).toBe(5);
      expect(wrapCell(-7, n)).toBe(-7);
      for (let i = -3; i <= 3; i++) expect(wrapCell(i + 2 * n, n)).toBe(i);
    }
    // consistente com wrap em metros
    for (const x of samples(500, 40000)) {
      const i = Math.floor(x / 2);
      expect(wrapCell(i, COARSE_CELLS)).toBe(Math.floor(wrap(x) / 2));
    }
  });
});
