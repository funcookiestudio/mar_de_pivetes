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

  it('o passo cai no ponto mais baixo da cabeça, alternando os pés', () => {
    const dys: number[] = [];
    const feet: ('L' | 'R' | null)[] = [];
    for (let i = 0; i < 300; i++) {
      const b = walkBob(1 / 60, 2.75, true);
      dys.push(b.dy);
      feet.push(b.foot);
    }
    const falls = feet.flatMap((f, i) => (f ? [i] : []));
    expect(falls.length).toBeGreaterThanOrEqual(4);
    for (const i of falls) {
      if (i < 20 || i > 280) continue;
      // Perto do mínimo local de dy (±2 quadros): é onde a câmera "pisa"
      const near = dys.slice(i - 2, i + 3);
      expect(dys[i]).toBeLessThanOrEqual(Math.min(...near) + 0.0006);
    }
    for (let k = 1; k < falls.length; k++) expect(feet[falls[k]]).not.toBe(feet[falls[k - 1]]);
  });
});
