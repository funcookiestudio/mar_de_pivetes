import { afterEach, describe, expect, it } from 'vitest';
import { SEAS } from '../src/core/state';
import { getWaveDisplacement, setWaveHeading, waveHeightAt } from '../src/world/ocean';

describe('world/ocean', () => {
  afterEach(() => {
    setWaveHeading(0);
    SEAS.amp = 1;
    SEAS.wt = 0;
  });

  it('girar as ondas muda a altura num ponto fora da origem e voltar a 0 restaura', () => {
    SEAS.amp = 1;
    SEAS.wt = 2;
    const before = waveHeightAt(40, 25);
    setWaveHeading(Math.PI / 2);
    expect(waveHeightAt(40, 25)).not.toBeCloseTo(before, 3);
    setWaveHeading(0);
    expect(waveHeightAt(40, 25)).toBeCloseTo(before, 10);
  });

  it('o deslocamento horizontal fica finito e some com amplitude zero', () => {
    SEAS.amp = 0;
    const d = getWaveDisplacement(10, 10);
    expect(d.x).toBe(0);
    expect(d.z).toBe(0);
  });
});
