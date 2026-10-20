import { describe, expect, it } from 'vitest';
import { OCEAN_FX, OCEAN_FX_GLSL, OCEAN_FX_KEYS, oceanOffMask } from '../src/ocean/shaders/oceanFx';
import { oceanFragmentShader } from '../src/ocean/shaders/oceanShader';
import { DEBUG_FLAGS } from '../src/core/debugProfiler';

const all = (v: boolean) => Object.fromEntries(OCEAN_FX_KEYS.map((k) => [k, v])) as Record<(typeof OCEAN_FX_KEYS)[number], boolean>;

describe('chaves do shader do mar', () => {
  it('bits distintos, potências de 2, e todas existem no painel', () => {
    const bits = Object.values(OCEAN_FX);
    expect(new Set(bits).size).toBe(bits.length);
    for (const b of bits) expect(b & (b - 1)).toBe(0);
    for (const k of OCEAN_FX_KEYS) expect(k in DEBUG_FLAGS).toBe(true);
  });
  it('máscara: tudo ligado = 0, tudo desligado = todos os bits, uma só = o bit dela', () => {
    expect(oceanOffMask(all(true))).toBe(0);
    expect(oceanOffMask(all(false))).toBe(Object.values(OCEAN_FX).reduce((a, b) => a | b, 0));
    expect(oceanOffMask({ ...all(true), oceanSpec: false })).toBe(OCEAN_FX.oceanSpec);
  });
  it('o GLSL declara uma constante por chave e o shader usa todas', () => {
    for (const k of OCEAN_FX_KEYS) {
      const name = `FX_${k.slice(5).toUpperCase()}`;
      expect(OCEAN_FX_GLSL).toContain(`${name} = ${OCEAN_FX[k]}`);
      expect(oceanFragmentShader).toContain(`fxOn(${name})`);
    }
  });
});
