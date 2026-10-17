// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { resetTuning, setTuning, TUNE_DEFS, TUNING, tuningChanges } from '../src/core/tuning';

describe('core/tuning: ajustes do painel de debug', () => {
  it('começa nos valores do jogo, limita ao intervalo e só lista o que mudou', () => {
    resetTuning();
    expect(tuningChanges()).toEqual({});
    setTuning('walkSpeed', 3.5);
    expect(TUNING.walkSpeed).toBe(3.5);
    expect(tuningChanges()).toEqual({ walkSpeed: 3.5 });
    setTuning('walkSpeed', 999);
    expect(TUNING.walkSpeed).toBe(TUNE_DEFS.find((d) => d.key === 'walkSpeed')!.max);
    setTuning('naoExiste', 1);
    resetTuning();
    expect(tuningChanges()).toEqual({});
  });

  it('todo valor padrão cabe no próprio intervalo do slider', () => {
    for (const d of TUNE_DEFS) {
      expect(d.def, d.key).toBeGreaterThanOrEqual(d.min);
      expect(d.def, d.key).toBeLessThanOrEqual(d.max);
    }
  });
});
