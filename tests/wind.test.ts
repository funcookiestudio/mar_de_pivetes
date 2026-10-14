import { describe, expect, it } from 'vitest';
import { WIND_CFG, idealYardAngle, pointOfSail, sailPowerFactor, setWind, stepSwellHeading, windSeaFactor } from '../src/world/wind';

const deg = (d: number) => (d * Math.PI) / 180;

describe('world/wind', () => {
  describe('pointOfSail', () => {
    // Convenção: windAng = para onde o vento sopra; hd = rumo do navio.
    // Vento soprando contra a proa (oposto ao rumo) = zona morta.
    it('classifica vento de proa como zona morta', () => {
      const r = pointOfSail(0, Math.PI);
      expect(r.twa).toBeCloseTo(0, 5);
      expect(r.name).toBe('Zona morta (contra o vento)');
    });

    it('classifica vento de popa como Popa', () => {
      const r = pointOfSail(0, 0);
      expect(r.twa).toBeCloseTo(180, 5);
      expect(r.name).toBe('Popa');
    });

    it('classifica as faixas intermediárias', () => {
      expect(pointOfSail(0, deg(180 - 60)).name).toBe('Bolina');
      expect(pointOfSail(0, deg(180 - 90)).name).toBe('Través');
      expect(pointOfSail(0, deg(180 - 130)).name).toBe('Largo');
    });

    it('é simétrico entre bombordo e estibordo', () => {
      expect(pointOfSail(0, deg(100)).twa).toBeCloseTo(pointOfSail(0, deg(-100)).twa, 8);
    });
  });

  describe('idealYardAngle', () => {
    it('é zero quando o vento sopra reto para frente (+Z)', () => {
      expect(idealYardAngle(0, 0, 5)).toBeCloseTo(0, 8);
    });

    it('respeita o limite máximo da verga', () => {
      expect(idealYardAngle(0, 5, 0.001, 1.2)).toBeLessThanOrEqual(1.2);
      expect(idealYardAngle(0, -5, 0.001, 1.2)).toBeGreaterThanOrEqual(-1.2);
    });
  });

  describe('setWind', () => {
    it('limita a velocidade entre mínimo e máximo e normaliza a direção', () => {
      setWind(Math.PI * 3, 999);
      expect(WIND_CFG.speed).toBe(WIND_CFG.maxSpeed);
      expect(WIND_CFG.dir).toBeCloseTo(Math.PI, 8);
      setWind(0, -10);
      expect(WIND_CFG.speed).toBe(WIND_CFG.minSpeed);
    });
  });

  describe('sailPowerFactor', () => {
    it('é zero na zona morta e cresce até o través', () => {
      expect(sailPowerFactor(0)).toBe(0);
      expect(sailPowerFactor(29)).toBe(0);
      expect(sailPowerFactor(45)).toBeGreaterThan(0);
      expect(sailPowerFactor(90)).toBe(1);
    });

    it('a popa compensa o vento aparente fraco com mais pano, e rende mais que a zona morta', () => {
      expect(sailPowerFactor(180)).toBeGreaterThan(sailPowerFactor(90));
      expect(sailPowerFactor(180)).toBeGreaterThan(sailPowerFactor(20));
    });

    it('é simétrica em bombordo e estibordo e fica limitada a 0..2,5', () => {
      expect(sailPowerFactor(-70)).toBeCloseTo(sailPowerFactor(70), 10);
      for (let a = -200; a <= 200; a += 10) {
        const f = sailPowerFactor(a);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThanOrEqual(2.5);
      }
    });
  });

  describe('mar acompanhando o vento', () => {
    it('windSeaFactor é neutro com o vento padrão, cresce com vento forte e fica limitado', () => {
      expect(windSeaFactor(0.35 + 0.075 * 8)).toBeCloseTo(1, 10);
      expect(windSeaFactor(1.5)).toBeGreaterThan(1);
      expect(windSeaFactor(0.25)).toBeLessThan(1);
      expect(windSeaFactor(100)).toBe(1.6);
      expect(windSeaFactor(0)).toBe(0.5);
    });

    it('stepSwellHeading não muda com vento padrão e gira devagar rumo ao vento', () => {
      expect(stepSwellHeading(0, 1, 0)).toBe(0);
      const one = stepSwellHeading(0, 1, Math.PI / 2);
      expect(one).toBeLessThan(0); // gira no sentido de -ang
      expect(Math.abs(one)).toBeLessThanOrEqual(0.04 + 1e-9);
      let h = 0;
      for (let i = 0; i < 600; i++) h = stepSwellHeading(h, 0.5, Math.PI / 2);
      expect(h).toBeCloseTo(-Math.PI / 2, 1);
    });
  });
});
