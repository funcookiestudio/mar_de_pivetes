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
