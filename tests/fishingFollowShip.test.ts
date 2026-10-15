// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cam } from '../src/core/renderer';
import { cameraState, shipState } from '../src/core/state';
import { FishingSystem } from '../src/world/fishing/FishingSystem';
import { updateReel } from '../src/world/fishing/reelState';
import { CAP, RODS } from '../src/world/fishing/rods';

afterEach(() => {
  vi.restoreAllMocks();
  shipState.px = shipState.pz = 0;
  cameraState.fpv = false;
  cam.position.set(0, 0, 0);
  cam.updateMatrixWorld();
});

/** Gerador determinístico para a briga sempre sortear os mesmos peixes e arrancadas. */
function seeded(seed: number): () => number {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}

describe('world/fishing: a isca acompanha o navio', () => {
  it('followShip leva boia, peixe e pontos do lançamento junto com o casco', () => {
    const sys = new FishingSystem();
    sys.to.set(1, 0, -6);
    sys.fishPos.set(2, 0, -7);
    sys.from.set(0, 2, -1);
    sys.catchFrom = sys.to.clone();
    sys.followShip(3, -4);
    expect(sys.to.toArray()).toEqual([4, 0, -10]);
    expect(sys.fishPos.toArray()).toEqual([5, 0, -11]);
    expect(sys.from.toArray()).toEqual([3, 2, -5]);
    expect(sys.catchFrom.toArray()).toEqual([4, 0, -10]);
    sys.dispose();
  });

  it('update() aplica o deslocamento do navio com a vara equipada, ignorando o 1º quadro e teletransportes', () => {
    cameraState.fpv = true;
    const sys = new FishingSystem();
    sys.equipRod(0);
    sys.state = 'wait';
    sys.timer = 99;
    sys.to.set(0, 0, -6);
    sys.update(1 / 30, 0); // 1º quadro: só guarda a posição do navio
    expect(sys.to.z).toBe(-6);
    shipState.pz += 0.5;
    sys.update(1 / 30, 33);
    expect(sys.to.z).toBeCloseTo(-5.5);
    shipState.pz += 50; // reinício do mundo: não arrasta a isca
    sys.update(1 / 30, 66);
    expect(sys.to.z).toBeCloseTo(-5.5);
    sys.dispose();
  });

  it('com o navio andando a 2 m/s, a briga continua vencível (antes a isca ficava para trás e o peixe fugia)', () => {
    vi.spyOn(Math, 'random').mockImplementation(seeded(7));
    const results: Record<string, number> = {};
    for (let i = 0; i < 40; i++) {
      const sys = new FishingSystem();
      const S = RODS[0];
      sys.currentRodIdx = 0;
      sys.castDist = 6.5;
      sys.to.set(0, 0, -sys.castDist);
      cam.position.set(0, 0, 0);
      const f = sys.pickFish();
      sys.startReel(f);
      const dt = 1 / 30;
      for (let t = 0; t < 120 && sys.state === 'reel'; t += dt) {
        // Navio se afastando a 2 m/s; a isca vem junto.
        cam.position.z += 2 * dt;
        cam.updateMatrixWorld();
        sys.followShip(0, 2 * dt);
        // Jogador simples: segura para recolher e solta durante a arrancada (sem os botões ◀ ▶).
        sys.hold = sys.fish && sys.fish.ph === 2 ? 0 : 1;
        updateReel(sys, { dt, t, S, ld: f.w / CAP[0], k5: Math.min(1, dt * 5) });
      }
      const out = sys.state === 'catch' ? 'pegou' : sys.state;
      results[out] = (results[out] || 0) + 1;
      sys.dispose();
    }
    expect(results.pegou ?? 0).toBeGreaterThanOrEqual(30);
  });
});
