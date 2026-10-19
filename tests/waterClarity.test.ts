// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { getWaterOpacity, setWaterOpacity, WATER_K, WATER_OPACITY_DEFAULT, WATER_T, waterParams } from '../src/ocean/sea/waterClarity';

describe('ocean/waterClarity: opacidade da água', () => {
  it('o padrão é 55% e a escala da barra não mudou (30% é o visual original da água transparente)', () => {
    expect(WATER_OPACITY_DEFAULT).toBe(55);
    expect(getWaterOpacity()).toBe(55);
    expect(WATER_K.value).toBeCloseTo(waterParams(55).k);
    expect(WATER_T.value).toBeCloseTo(waterParams(55).t);
    const p = waterParams(30);
    expect(p.k).toBeCloseTo(0.24, 6);
    expect(p.t).toBeCloseTo(0.9, 6);
  });

  it('0% é mais límpida e 100% é opaca (nada do fundo aparece)', () => {
    expect(waterParams(0).k).toBeLessThan(0.1);
    expect(waterParams(0).t).toBeGreaterThan(0.9);
    expect(waterParams(100).t).toBe(0);
    // Mais opacidade, menos transparência, sempre
    let prev = Infinity;
    for (let o = 0; o <= 100; o += 5) {
      const { k, t } = waterParams(o);
      const seen = Math.exp(-2 * k) * t; // quanto do fundo a 2 m aparece
      expect(seen).toBeLessThanOrEqual(prev + 1e-9);
      prev = seen;
    }
  });

  it('mexer na barra muda os uniforms do mar e fica salvo', () => {
    setWaterOpacity(70);
    expect(getWaterOpacity()).toBe(70);
    expect(WATER_K.value).toBeCloseTo(waterParams(70).k);
    expect(WATER_T.value).toBeCloseTo(waterParams(70).t);
    expect(localStorage.getItem('mdp.waterOpacity')).toBe('70');
    setWaterOpacity(150);
    expect(getWaterOpacity()).toBe(100);
    setWaterOpacity(WATER_OPACITY_DEFAULT);
  });
});
