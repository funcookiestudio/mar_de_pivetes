// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FishingSystem } from '../src/world/fishing/FishingSystem';
import { sideButtonDown, sideButtonUp } from '../src/world/fishing/buttons';
import { setupInputs } from '../src/world/fishing/inputs';
import { updateCast } from '../src/world/fishing/states';
import { RODS } from '../src/world/fishing/rods';

const systems: FishingSystem[] = [];
const make = () => {
  const s = new FishingSystem();
  systems.push(s);
  return s;
};
afterEach(() => {
  vi.restoreAllMocks();
  while (systems.length) systems.pop()!.dispose();
});

const pointer = (type: string, pointerType: string, clientX = 0, clientY = 0) =>
  window.dispatchEvent(new PointerEvent(type, { pointerType, clientX, clientY, bubbles: true }));

describe('world/fishing: controles de toque', () => {
  it('soltar ◀ ou ▶ para a resistência; se o outro lado segue segurado, vale ele', () => {
    const sys = make();
    sideButtonDown(sys, 1);
    expect(sys.mx).toBe(1);
    sideButtonUp(sys, 1);
    expect(sys.mx).toBe(0);
    sideButtonDown(sys, -1);
    sideButtonDown(sys, 1);
    sideButtonUp(sys, 1);
    expect(sys.mx).toBe(-1);
    sideButtonUp(sys, -1);
    expect(sys.mx).toBe(0);
  });

  it('arrastar um dedo (analógico da câmera) não mexe na vara; o mouse continua mirando', () => {
    const sys = make();
    const off = setupInputs(sys);
    pointer('pointermove', 'touch', window.innerWidth, window.innerHeight);
    expect(sys.mx).toBe(0);
    expect(sys.my).toBe(0);
    pointer('pointermove', 'mouse', window.innerWidth, window.innerHeight / 2);
    expect(sys.mx).toBeCloseTo(1);
    off();
  });

  it('levantar outro dedo não solta o recolher; o mouse solta ao levantar o botão', () => {
    const sys = make();
    const off = setupInputs(sys);
    sys.hold = 1;
    pointer('pointerup', 'touch');
    pointer('pointercancel', 'touch');
    expect(sys.hold).toBe(1);
    pointer('pointerup', 'mouse');
    expect(sys.hold).toBe(0);
    off();
  });
});

describe('world/fishing: som do lançamento', () => {
  it('o assobio da linha toca no máximo uma vez por segundo (o relógio é em segundos)', () => {
    const sys = make();
    sys.currentRodIdx = 5;
    sys.castDuration = 99;
    const sfx = vi.spyOn(sys, 'playSfx');
    const dt = 1 / 30;
    for (let t = 1; t < 3; t += dt) updateCast(sys, { dt, t, S: RODS[5], ld: 0, k5: 0 });
    const whistles = sfx.mock.calls.filter(([k]) => k === 'cast_whistle').length;
    expect(whistles).toBeGreaterThanOrEqual(1);
    expect(whistles).toBeLessThanOrEqual(2);
  });
});

describe('ocean/systems/entitiesSystem', () => {
  it('passa o relógio da pesca em segundos (antes milissegundos: assobio a cada quadro, boia tremendo na mordida)', async () => {
    const { entitiesSystem } = await import('../src/ocean/systems/entitiesSystem');
    const { fishingSystem } = await import('../src/world/fishing');
    const { DEBUG_FLAGS } = await import('../src/core/debugProfiler');
    const flags = { fish: DEBUG_FLAGS.fish, weatherRipples: DEBUG_FLAGS.weatherRipples };
    DEBUG_FLAGS.fish = false;
    DEBUG_FLAGS.weatherRipples = false;
    vi.spyOn(performance, 'now').mockReturnValue(12_345);
    const upd = vi.spyOn(fishingSystem, 'update').mockImplementation(() => {});
    entitiesSystem.update({} as never, { dt: 1 / 60 } as never);
    expect(upd).toHaveBeenCalledWith(1 / 60, 12.345);
    Object.assign(DEBUG_FLAGS, flags);
  });
});
