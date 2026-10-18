import { describe, expect, it } from 'vitest';
import { HOUR_STEP, navChanged, nextHour, quantize, terrainStatsChanged } from '../src/ocean/telemetryDiff';
import type { NavTelemetry } from '../src/ocean/OceanScene';

const nav = (o: Partial<NavTelemetry> = {}): NavTelemetry => ({
  speedKnots: 5,
  headingDeg: 90,
  windSpeed: 4,
  windDirDeg: 45,
  beaufort: 3,
  pointOfSail: 'POPA',
  anchorDown: false,
  anchorSet: false,
  playerMode: 'ship',
  sailsPercent: 50,
  isFpv: false,
  ...o,
});

describe('ocean/telemetryDiff', () => {
  it('a primeira telemetria sempre conta como mudança', () => {
    expect(navChanged(undefined, nav())).toBe(true);
  });

  it('variação contínua pequena de vento e qualquer variação da velocidade do navio não mudam nada exibido', () => {
    const a = nav({ speedKnots: 5.02, windSpeed: 4.01, windDirDeg: 45 });
    expect(navChanged(a, nav({ speedKnots: 5.1, windSpeed: 4.1 }))).toBe(false);
    expect(navChanged(a, nav({ speedKnots: 9, windSpeed: 4.2, windDirDeg: 45 }))).toBe(false);
    expect(navChanged(a, nav({ windDirDeg: 45.9 }))).toBe(false);
  });

  it('mudança de verdade (rumo, velas, âncora, modo, ponto de vela) dispara', () => {
    const a = nav();
    expect(navChanged(a, nav({ headingDeg: 91 }))).toBe(true);
    expect(navChanged(a, nav({ sailsPercent: 51 }))).toBe(true);
    expect(navChanged(a, nav({ anchorDown: true }))).toBe(true);
    expect(navChanged(a, nav({ anchorSet: true }))).toBe(true);
    expect(navChanged(a, nav({ playerMode: 'swim' }))).toBe(true);
    expect(navChanged(a, nav({ pointOfSail: 'TRAVÉS' }))).toBe(true);
    expect(navChanged(a, nav({ windDirDeg: 47 }))).toBe(true);
    expect(navChanged(a, nav({ isFpv: true }))).toBe(true);
    expect(navChanged(a, nav({ beaufort: 4 }))).toBe(true);
  });

  it('vento só dispara ao cruzar um degrau inteiro de quantização', () => {
    expect(navChanged(nav({ windSpeed: 4.0 }), nav({ windSpeed: 5.2 }))).toBe(true);
    expect(navChanged(nav({ windDirDeg: 44 }), nav({ windDirDeg: 47 }))).toBe(true);
  });

  it('velocidade de cruzeiro estável por um minuto: nenhuma atualização (ruído de ±0,1)', () => {
    let prev: NavTelemetry | undefined = nav({ speedKnots: 6 });
    let updates = 0;
    for (let i = 0; i < 600; i++) {
      const next = nav({ speedKnots: 6 + Math.sin(i) * 0.1, windSpeed: 4 + Math.cos(i) * 0.05, windDirDeg: 45 });
      if (navChanged(prev, next)) {
        prev = next;
        updates++;
      }
    }
    expect(updates).toBe(0);
  });

  it('quantize arredonda ao degrau mais próximo', () => {
    expect(quantize(5.26, 0.5)).toBe(5.5);
    expect(quantize(5.24, 0.5)).toBe(5);
  });

  it('terrainStatsChanged compara os dois contadores', () => {
    expect(terrainStatsChanged({ chunks: 64, edits: 0 }, { chunks: 64, edits: 0 })).toBe(false);
    expect(terrainStatsChanged({ chunks: 64, edits: 0 }, { chunks: 63, edits: 0 })).toBe(true);
    expect(terrainStatsChanged({ chunks: 64, edits: 0 }, { chunks: 64, edits: 2 })).toBe(true);
  });

  it('nextHour devolve o valor anterior dentro do degrau e o novo ao cruzá-lo', () => {
    expect(nextHour(6, 6.05)).toBe(6);
    expect(nextHour(6, 6 + HOUR_STEP)).toBe(6 + HOUR_STEP);
    expect(nextHour(6, 6.4)).toBe(6.4); // valor exato, sem arredondar
    // hora escolhida à mão (autoTime desligado): a telemetria seguinte não a mexe
    expect(nextHour(6.13, 6.13)).toBe(6.13);
    // relógio de 5 min: ~12,5 s de jogo por hora => menos de 1 atualização por segundo
    let h = 6;
    let n = 0;
    for (let t = 0; t < 60; t += 0.1) {
      const cur = 6 + (t / 300) * 24;
      const nx = nextHour(h, cur);
      if (nx !== h) {
        h = nx;
        n++;
      }
    }
    expect(n / 60).toBeLessThan(1);
  });
});
