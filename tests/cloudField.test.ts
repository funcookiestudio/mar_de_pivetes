import { describe, it, expect } from 'vitest';
import { cloudShapeDensity, sunTransmittance, CLOUD_BASE, CLOUD_TOP } from '../src/ocean/cloudField';

describe('cloudField', () => {
  it('densidade fica em 0..1 e é zero fora da camada', () => {
    for (let i = 0; i < 200; i++) {
      const d = cloudShapeDensity(i * 731.3, CLOUD_BASE + (i % 10) * 120, i * -411.7, i * 3);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1);
    }
    expect(cloudShapeDensity(100, CLOUD_BASE - 50, 100, 0)).toBe(0);
    expect(cloudShapeDensity(100, CLOUD_TOP + 50, 100, 0)).toBe(0);
  });

  it('é determinística', () => {
    expect(cloudShapeDensity(1234, 1800, -999, 5)).toBe(cloudShapeDensity(1234, 1800, -999, 5));
  });

  it('transmitância do sol fica em 0..1 e é 1 com o sol abaixo do horizonte', () => {
    expect(sunTransmittance(0, 5, 0, 0, -0.5, 0.8, 0)).toBe(1);
    let min = 1;
    for (let i = 0; i < 100; i++) {
      const t = sunTransmittance(i * 900, 5, i * 500, 0.3, 0.9, 0.2, i * 7);
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThanOrEqual(1);
      min = Math.min(min, t);
    }
    expect(min).toBeLessThan(1);
  });
});
