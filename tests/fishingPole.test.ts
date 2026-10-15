// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cam } from '../src/core/renderer';
import { FishingSystem } from '../src/world/fishing/FishingSystem';
import { updateReel } from '../src/world/fishing/reelState';
import { CAP, POLE, RODS } from '../src/world/fishing/rods';

afterEach(() => {
  vi.restoreAllMocks();
  cam.position.set(0, 0, 0);
  cam.updateMatrixWorld();
});

const frame = (sys: FishingSystem, rod: number, dt = 1 / 30) =>
  updateReel(sys, { dt, t: 0, S: RODS[rod], ld: sys.fish ? sys.fish.w / CAP[rod] : 0, k5: Math.min(1, dt * 5) });

describe('world/fishing: vara sem molinete (linha fixa)', () => {
  it('a boia cai logo além da ponta da vara; com molinete o lançamento continua longo', () => {
    const sys = new FishingSystem();
    for (const [rod, power, min, max] of [[0, 0, 3.6, 3.8], [0, 1, 5.1, 5.3], [3, 0.5, 4.3, 4.6], [4, 0, 9.9, 10.1], [4, 1, 33.9, 34.1]]) {
      sys.currentRodIdx = rod;
      sys.power = power;
      sys.cast();
      expect(sys.castDist, `vara ${rod}, força ${power}`).toBeGreaterThan(min);
      expect(sys.castDist, `vara ${rod}, força ${power}`).toBeLessThan(max);
    }
    sys.dispose();
  });

  it('o peixe não leva linha além do lançamento + folga, nem "foge" por distância', () => {
    const sys = new FishingSystem();
    sys.currentRodIdx = 0;
    sys.castDist = 4.5;
    sys.to.set(0, 0, -sys.castDist);
    sys.startReel({ k: 7, t: 0, str: 1.5, n: 'teste', w: 0.1, u: 0, s: 0, sta: 1, ph: 2, tm: 99, fd: 0 });
    for (let i = 0; i < 300; i++) {
      sys.hold = 0;
      frame(sys, 0);
    }
    const dist = Math.hypot(sys.fishPos.x, sys.fishPos.z + POLE.tip);
    expect(dist).toBeLessThanOrEqual(sys.castDist - POLE.tip + POLE.slack + 1e-6);
    expect(sys.state).toBe('reel');
    sys.dispose();
  });
});

describe('world/fishing: recolher sem peixe', () => {
  it('soltar no meio do caminho deixa a isca ali e volta a esperar mordida', () => {
    const sys = new FishingSystem();
    sys.currentRodIdx = 4;
    sys.castDist = 20;
    sys.to.set(0, 0, -20);
    sys.startReel(null);
    for (let i = 0; i < 30; i++) {
      sys.hold = 1;
      frame(sys, 4);
    }
    expect(sys.state).toBe('reel');
    const reeledZ = sys.fishPos.z;
    expect(reeledZ).toBeGreaterThan(-20);
    sys.hold = 0;
    frame(sys, 4);
    expect(sys.state).toBe('wait');
    expect(sys.to.z).toBeCloseTo(reeledZ);
    expect(sys.castDist).toBeCloseTo(-reeledZ);
    expect(sys.timer).toBeGreaterThan(0);
    sys.dispose();
  });
});
