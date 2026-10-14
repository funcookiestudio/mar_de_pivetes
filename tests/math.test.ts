import { describe, expect, it } from 'vitest';
import { clamp } from '../src/core/math';

describe('clamp', () => {
  it('limita valores ao intervalo', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });
});
