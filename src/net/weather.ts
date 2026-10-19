import type { Weather } from './protocol';

/** Estado do clima que o jogo aplica ao vento e ao mar (vai se aproximando do que a sala decidiu). */
export interface WeatherState {
  speed: number;
  /** Direção do vento, em graus. */
  dir: number;
  gust: number;
  wave: number;
  chop: number;
}

/** Segundos para o jogo cobrir ~63% do caminho até o novo tempo (a virada do clima é lenta, ninguém vê um salto). */
export const WEATHER_TAU = 25;

const diffDeg = (a: number, b: number): number => ((b - a + 540) % 360) - 180;

/** Aproxima `cur` do clima `target` em `dt` segundos (a direção pelo lado mais curto). Com `snap`, copia direto. */
export function approachWeather(cur: WeatherState, target: Weather, dt: number, snap = false): void {
  const k = snap ? 1 : 1 - Math.exp(-dt / WEATHER_TAU);
  cur.speed += (target.speed - cur.speed) * k;
  cur.dir = (cur.dir + diffDeg(cur.dir, target.dir) * k + 360) % 360;
  cur.gust += (target.gust - cur.gust) * k;
  cur.wave += (target.wave - cur.wave) * k;
  cur.chop += (target.chop - cur.chop) * k;
}

const TAU = Math.PI * 2;

/**
 * Variação lenta em torno do tempo da sala, do relógio compartilhado `t` (s): o vento sopra e cai, vira uns graus e o mar
 * enche e baixa devagar, igual para todos. Pequena de propósito (±~15%): o tempo em si continua o da sala.
 */
export function driftWeather(w: WeatherState, t: number): WeatherState {
  const s = (period: number, phase = 0) => Math.sin((t / period + phase) * TAU);
  return {
    speed: w.speed * (1 + 0.1 * s(83) + 0.05 * s(37, 0.3)),
    dir: (w.dir + 10 * s(151, 0.2) + 360) % 360,
    gust: Math.max(0, Math.min(1, w.gust * (1 + 0.12 * s(59, 0.6)))),
    wave: w.wave * (1 + 0.12 * s(109, 0.1)),
    chop: w.chop * (1 + 0.08 * s(67, 0.8)),
  };
}
