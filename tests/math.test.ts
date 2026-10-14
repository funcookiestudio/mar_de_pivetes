import { describe, expect, it } from 'vitest';
import { clamp, lerp, wrapA, D2 } from '../src/core/math';

describe('core/math', () => {
  it('clamp limita ao intervalo', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });

  it('lerp interpola linearmente', () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });

  it('wrapA normaliza ângulos para [-PI, PI]', () => {
    expect(wrapA(Math.PI * 3)).toBeCloseTo(Math.PI, 10);
    expect(wrapA(-Math.PI * 2.5)).toBeCloseTo(-Math.PI / 2, 10);
    expect(wrapA(0.3)).toBe(0.3);
  });

  it('D2 converte graus em radianos', () => {
    expect(180 * D2).toBeCloseTo(Math.PI, 12);
  });
});
