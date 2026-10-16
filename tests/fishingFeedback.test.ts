// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKPACK_SIZE, GAME } from '../src/core/state';
import { FishingSystem } from '../src/world/fishing/FishingSystem';
import { updateApproach, updateCast, updateCatch, updateIdle } from '../src/world/fishing/states';
import { RODS } from '../src/world/fishing/rods';
import { FishingHaptics, VIBE, type ReelFeel, type VibePattern } from '../src/world/fishing/haptics';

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

describe('world/fishing: vibração nos momentos da pesca', () => {
  it('mordiscada, fisgada, linha arrebentando, fuga assustada e peixe erguido', () => {
    const vibrate = vi.fn((_pattern: number | number[]) => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const sys = make();
    sys.state = 'approach';
    sys.timer = 0;
    updateApproach(sys, ctx());
    expect(sys.state).toBe('bite');
    sys.startReel(fish());
    sys.lose();
    sys.triggerEscape('fugiu');
    sys.state = 'reel';
    sys.triggerEscape('desconfiou', true); // fuga calma não vibra
    sys.fish = fish();
    sys.finish();
    expect(vibrate.mock.calls.map(([p]) => p)).toEqual([[...VIBE.nibble], VIBE.hook, [...VIBE.snap], [...VIBE.escape], [...VIBE.catch]]);
  });

  it('boia caindo na água e peixe guardado na mochila', () => {
    const vibrate = vi.fn((_pattern: number | number[]) => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const sys = make();
    sys.state = 'cast';
    sys.castDuration = 0.5;
    sys.castTimer = 0.5;
    updateCast(sys, { ...ctx(), t: 10 });
    expect(sys.state).toBe('wait');
    sys.fish = fish();
    sys.collectFish();
    expect(vibrate.mock.calls.map(([p]) => p)).toEqual([VIBE.land, VIBE.collect]);
  });

  it('sem suporte a vibração, nada quebra', () => {
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    expect(() => make().buzz(50)).not.toThrow();
  });
});

describe('world/fishing/haptics: pulsos da briga e do recolher', () => {
  const run = (feel: Partial<ReelFeel>, seconds = 2) => {
    const out: VibePattern[] = [];
    const h = new FishingHaptics((p) => out.push(p));
    const f: ReelFeel = { running: false, holding: false, hooked: true, force: 1, tension: 0.5, ...feel };
    for (let t = 0; t < seconds; t += 1 / 60) h.reel(t, f);
    return out as number[];
  };

  it('parado e sem segurar: não vibra', () => {
    expect(run({})).toEqual([]);
    expect(run({ hooked: false })).toEqual([]);
  });

  it('arrancada: pulsos mais fortes e frequentes com o peixe descansado; segurando ali, mais longos', () => {
    const fresh = run({ running: true, force: 1 });
    const tired = run({ running: true, force: 0.35 });
    expect(fresh.length).toBeGreaterThan(tired.length);
    expect(fresh[0]).toBeGreaterThan(tired[0]);
    expect(run({ running: true, holding: true, tension: 0.7 })[0]).toBeGreaterThan(fresh[0]);
  });

  it('linha quase arrebentando: zumbido rápido; recolhendo: cliques leves', () => {
    const danger = run({ holding: true, tension: 0.95 });
    const clicks = run({ holding: true, tension: 0.3 });
    expect(danger[0]).toBe(40);
    expect(danger.length).toBeGreaterThan(clicks.length);
    expect(clicks[0]).toBe(10);
    expect(run({ holding: true, hooked: false })[0]).toBe(6);
  });

  it('um padrão de evento não é atropelado pelos pulsos', () => {
    const out: VibePattern[] = [];
    const h = new FishingHaptics((p) => out.push(p));
    h.event(VIBE.catch, 0); // 250 ms
    for (let t = 0; t < 0.29; t += 1 / 60) h.reel(t, { running: true, holding: false, hooked: true, force: 1, tension: 0.5 });
    expect(out).toEqual([VIBE.catch]);
    h.reel(0.31, { running: true, holding: false, hooked: true, force: 1, tension: 0.5 });
    expect(out).toHaveLength(2);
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
