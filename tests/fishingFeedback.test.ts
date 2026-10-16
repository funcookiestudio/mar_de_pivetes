// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKPACK_SIZE, GAME } from '../src/core/state';
import { FishingSystem } from '../src/world/fishing/FishingSystem';
import { updateApproach, updateCatch, updateIdle } from '../src/world/fishing/states';
import { RODS } from '../src/world/fishing/rods';

const systems: FishingSystem[] = [];
const make = () => {
  const s = new FishingSystem();
  systems.push(s);
  return s;
};
const ctx = (dt = 1 / 30) => ({ dt, t: 0, S: RODS[0], ld: 0, k5: 0 });
const fish = () => ({ k: 7, t: 0, str: 0.5, n: 'Peixe-palhaço', w: 0.1, u: 0, s: 0, sta: 1, ph: 1, tm: 1, fd: 0 });

afterEach(() => {
  vi.restoreAllMocks();
  GAME.backpack = [];
  while (systems.length) systems.pop()!.dispose();
});

describe('world/fishing: vibração', () => {
  it('vibra na mordida, na fisgada e quando a linha arrebenta', () => {
    const vibrate = vi.fn((_pattern: number | number[]) => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const sys = make();
    sys.state = 'approach';
    sys.timer = 0;
    updateApproach(sys, ctx());
    expect(sys.state).toBe('bite');
    sys.startReel(fish());
    sys.lose();
    expect(vibrate.mock.calls.map(([p]) => p)).toEqual([35, 60, [120, 60, 120]]);
  });

  it('sem suporte a vibração, nada quebra', () => {
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    expect(() => make().buzz(50)).not.toThrow();
  });
});

describe('world/fishing: mochila cheia', () => {
  const fill = () => {
    GAME.backpack = Array.from({ length: BACKPACK_SIZE }, (_, i) => ({ id: i, speciesId: 0, name: 'x', weight: 1, tier: 0, icon: '🐟' }));
  };

  it('avisa ao lançar, ao fisgar e ao tentar coletar; o peixe não entra', () => {
    fill();
    const sys = make();
    sys.equipped = true;
    sys.pressed = 1;
    updateIdle(sys, ctx());
    expect(sys.statusMsg).toMatch(/Mochila cheia/);
    sys.fish = fish();
    sys.finish();
    expect(sys.statusMsg).toMatch(/Descarte um peixe/);
    sys.collectFish();
    expect(GAME.backpack).toHaveLength(BACKPACK_SIZE);
    expect(sys.statusMsg).toMatch(/Descarte um peixe/);
  });

  it('se ninguém coleta, avisa que o peixe voltou para o mar em vez de sumir calado', () => {
    const sys = make();
    sys.state = 'catch';
    sys.fish = fish();
    sys.showTime = 12;
    updateCatch(sys, ctx(0.1));
    expect(sys.state).toBe('idle');
    expect(sys.statusMsg).toBe('Peixe-palhaço voltou para o mar.');
  });
});
