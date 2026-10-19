// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FishingSystem } from '../src/world/fishing/FishingSystem';
import { fightStickEnd, fightStickMove } from '../src/world/fishing/buttons';
import { updateReel } from '../src/world/fishing/reelState';
import { CAP } from '../src/world/fishing/rods';
import { cameraState } from '../src/core/state';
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
  it('resistir é puxar o analógico para o lado contrário da fuga (inclusive para baixo, quando o peixe foge para longe)', () => {
    const counter = (fd: number, mx: number, my: number) => {
      const sys = make();
      sys.currentRodIdx = 4;
      sys.castDist = 15;
      sys.to.set(0, 0, -15);
      sys.startReel({ k: 7, t: 0, str: 1, n: 'x', w: 1, u: 0, s: 0, sta: 1, ph: 2, tm: 99, fd });
      sys.mx = mx;
      sys.my = my;
      updateReel(sys, { dt: 1 / 30, t: 0, S: RODS[4], ld: 1 / CAP[4], k5: 0 });
      return sys.counterControl;
    };
    expect(counter(-1, 1, 0)).toBe(1); // fuga à esquerda, puxa à direita
    expect(counter(-1, -1, 0)).toBe(0); // puxar para o mesmo lado não segura
    expect(counter(1, -1, 0)).toBe(1);
    expect(counter(0, 0, 1)).toBe(1); // fuga para longe, puxa para baixo
    expect(counter(0, 0, 0)).toBe(0); // antes ganhava 0,7 de graça
    expect(counter(0, 0, -1)).toBe(0);
  });

  it('a vara segue o analógico da briga e volta ao centro ao soltar', () => {
    cameraState.fpv = true;
    const sys = make();
    sys.equipRod(0);
    fightStickMove(sys, 0, 1);
    for (let i = 0; i < 30; i++) sys.update(1 / 30, i / 30);
    expect(sys.my).toBeGreaterThan(0.95);
    fightStickEnd(sys);
    for (let i = 0; i < 90; i++) sys.update(1 / 30, 1 + i / 30);
    expect(Math.abs(sys.my)).toBeLessThan(0.1);
    cameraState.fpv = false;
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
    const { entitiesSystem } = await import('../src/ocean/systems/world/entitiesSystem');
    const { fishingSystem } = await import('../src/world/fishing');
    const { DEBUG_FLAGS } = await import('../src/core/debugProfiler');
    const flags = { fish: DEBUG_FLAGS.fish, weatherRipples: DEBUG_FLAGS.weatherRipples, windFx: DEBUG_FLAGS.windFx };
    DEBUG_FLAGS.fish = false;
    DEBUG_FLAGS.weatherRipples = false;
    DEBUG_FLAGS.windFx = false;
    vi.spyOn(performance, 'now').mockReturnValue(12_345);
    const upd = vi.spyOn(fishingSystem, 'update').mockImplementation(() => {});
    entitiesSystem.update({} as never, { dt: 1 / 60 } as never);
    expect(upd).toHaveBeenCalledWith(1 / 60, 12.345);
    Object.assign(DEBUG_FLAGS, flags);
  });
});
