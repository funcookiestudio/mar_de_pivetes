// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { walkBob } from '../src/player/playerController';

describe('player: balanço ao caminhar', () => {
  it('andando, a cabeça sobe e desce alguns centímetros e inclina; parado, o balanço some', () => {
    let maxDy = 0;
    let maxRoll = 0;
    for (let i = 0; i < 240; i++) {
      const b = walkBob(1 / 60, 2.4, true);
      maxDy = Math.max(maxDy, Math.abs(b.dy));
      maxRoll = Math.max(maxRoll, Math.abs(b.roll));
    }
    expect(maxDy).toBeGreaterThan(0.008);
    expect(maxDy).toBeLessThan(0.03);
    expect(maxRoll).toBeGreaterThan(0.002);
    let rest = 0;
    for (let i = 0; i < 120; i++) rest = Math.abs(walkBob(1 / 60, 0, true).dy);
    expect(rest).toBeLessThan(0.002);
    for (let i = 0; i < 120; i++) rest = Math.abs(walkBob(1 / 60, 3, false).dy);
    expect(rest).toBeLessThan(0.002);
  });
});
