// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { archipelagoTerrain } from '../src/world/archipelago';
import { GAME } from '../src/core/state';
import { resolveGrounding, GroundingInput } from '../src/ship/physics/grounding';

const base: GroundingInput = { px: 0, pz: 0, hd: 0, y: 0, v: 5, sw: 0, helm: 0, dt: 1 / 60 };

describe('ship/physics/grounding', () => {
  beforeEach(() => {
    GAME.hp = 100;
    // Fundo plano: o resultado não depende do relevo gerado na origem do mundo
    vi.spyOn(archipelagoTerrain, 'getHeight').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sem contato com o fundo devolve o estado inalterado', () => {
    const r = resolveGrounding({ ...base, y: 500 });
    expect(r.contact).toBe(false);
    expect(r.stuck).toBe(false);
    expect(r.v).toBe(base.v);
    expect(r.px).toBe(base.px);
    expect(r.pz).toBe(base.pz);
    expect(GAME.hp).toBe(100);
  });

  it('com a quilha abaixo do fundo há contato, encalhe e perda de velocidade', () => {
    const r = resolveGrounding({ ...base, y: -1000 });
    expect(r.contact).toBe(true);
    expect(r.stuck).toBe(true);
    expect(Math.abs(r.v)).toBeLessThan(base.v);
  });

  it('impacto forte causa dano ao casco; impacto leve não', () => {
    resolveGrounding({ ...base, y: -1000, v: 12 });
    const afterHard = GAME.hp;
    expect(afterHard).toBeLessThan(100);

    GAME.hp = 100;
    resolveGrounding({ ...base, y: -1000, v: 0.2 });
    expect(GAME.hp).toBe(100);
  });

  it('o dano nunca leva o casco abaixo de zero', () => {
    GAME.hp = 3;
    resolveGrounding({ ...base, y: -1000, v: 30 });
    expect(GAME.hp).toBe(0);
  });

  it('o resultado é finito (sem NaN) mesmo parado', () => {
    const r = resolveGrounding({ ...base, y: -1000, v: 0, sw: 0 });
    for (const k of ['px', 'pz', 'v', 'sw', 'rDelta', 'nx', 'nz'] as const) expect(Number.isFinite(r[k])).toBe(true);
  });
});
