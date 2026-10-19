import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, WEATHER_MS, weatherFor, weatherIndex, type ServerMsg, type Weather } from '../src/net/protocol';
import { approachWeather, driftWeather, WEATHER_TAU, type WeatherState } from '../src/net/weather';
import { Room, type RoomHost, type RoomStorage } from '../server/core/room';
import { WIND_CFG } from '../src/world/wind';

describe('clima da sala', () => {
  it('é determinístico (mesma semente, mesmo tempo) e muda com a semente', () => {
    expect(weatherFor(5, 123)).toEqual(weatherFor(5, 123));
    const a = Array.from({ length: 40 }, (_, i) => weatherFor(i, 1).name).join();
    const b = Array.from({ length: 40 }, (_, i) => weatherFor(i, 2).name).join();
    expect(a).not.toBe(b);
  });

  it('nunca repete o mesmo tempo seguido; vento dentro dos limites do jogo; todos os tempos aparecem', () => {
    const seen = new Set<string>();
    let prev = '';
    for (let i = 0; i < 300; i++) {
      const w = weatherFor(i, 4242);
      expect(w.name).not.toBe(prev);
      prev = w.name;
      seen.add(w.name);
      expect(w.speed).toBeGreaterThanOrEqual(WIND_CFG.minSpeed);
      expect(w.speed).toBeLessThanOrEqual(WIND_CFG.maxSpeed);
      expect(w.dir % 15).toBe(0);
      expect(w.dir).toBeGreaterThanOrEqual(0);
      expect(w.dir).toBeLessThan(360);
      expect(w.gust).toBeLessThanOrEqual(1);
      expect(w.i).toBe(i);
    }
    expect(seen.size).toBe(5);
  });

  it('o índice do período cresce de WEATHER_MS em WEATHER_MS', () => {
    expect(weatherIndex(-5)).toBe(0);
    expect(weatherIndex(WEATHER_MS - 1)).toBe(0);
    expect(weatherIndex(WEATHER_MS)).toBe(1);
  });

  it('a virada é suave: aproxima aos poucos, a direção pelo lado mais curto; snap copia direto', () => {
    const cur: WeatherState = { speed: 8, dir: 350, gust: 0.5, wave: 1, chop: 0.7 };
    const target: Weather = { i: 1, name: 'x', speed: 20, dir: 10, gust: 0.9, wave: 2.3, chop: 1.1 };
    approachWeather(cur, target, WEATHER_TAU);
    expect(cur.speed).toBeGreaterThan(8);
    expect(cur.speed).toBeLessThan(20);
    expect(cur.dir > 350 || cur.dir < 10).toBe(true); // passou por 0°, não por 180°
    approachWeather(cur, target, 1, true);
    expect(cur).toEqual({ speed: 20, dir: 10, gust: 0.9, wave: 2.3, chop: 1.1 });
  });
});

function setup() {
  const sent: string[] = [];
  let t = 9_000_000;
  const host: RoomHost = { send: (_c, d) => void (typeof d === 'string' && sent.push(d)), close: () => {}, now: () => t };
  const data = new Map<string, unknown>();
  const st: RoomStorage = { get: async <T>(k: string) => data.get(k) as T | undefined, put: async (k, v) => void data.set(k, v) };
  const room = new Room(host, st);
  const json = () => sent.map((d) => JSON.parse(d) as ServerMsg);
  const join = (c: string) => {
    room.open(c);
    room.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: c, faction: 'pirata' }));
  };
  return { room, json, join, sent, advance: (ms: number) => { for (let k = 0; k < ms; k += 100) { t += 100; room.tick(); } }, now: () => t };
}

describe('sala: clima', () => {
  it('quem entra recebe o clima de agora; trocou o período, todos recebem o novo', async () => {
    const r = setup();
    await r.room.load();
    r.join('a');
    const welcome = r.json().find((m) => m.t === 'welcome');
    expect(welcome && welcome.t === 'welcome' && welcome.weather).toEqual(r.room.weather());
    const first = r.room.weather();
    r.advance(100);
    expect(r.json().filter((m) => m.t === 'weather').length).toBe(0);
    r.advance(WEATHER_MS);
    const msgs = r.json().filter((m): m is Extract<ServerMsg, { t: 'weather' }> => m.t === 'weather');
    expect(msgs.length).toBe(1);
    expect(msgs[0].i).toBe(first.i + 1);
    expect({ i: msgs[0].i, name: msgs[0].name }).toEqual({ i: r.room.weather().i, name: r.room.weather().name });
  });

  it('o clima de um período é o mesmo depois de reiniciar a sala (sai do relógio da sala)', async () => {
    const a = setup();
    await a.room.load();
    const w1 = a.room.weather();
    expect(weatherFor(w1.i, Math.floor(9_000_000) % 1_000_003)).toBeDefined();
    expect(a.room.weather()).toEqual(w1);
  });
});

describe('clima: calibragem e variação', () => {
  it('nenhum tempo passa de uma onda moderada (a onda de partida offline é 0,4)', () => {
    for (let i = 0; i < 200; i++) {
      const w = weatherFor(i, 77);
      expect(w.wave).toBeLessThanOrEqual(0.65);
      expect(w.speed).toBeLessThanOrEqual(16);
      expect(w.chop).toBeLessThanOrEqual(0.75);
    }
  });
  it('a variação é lenta, limitada e igual para o mesmo relógio', () => {
    const base: WeatherState = { speed: 8, dir: 0, gust: 0.45, wave: 0.4, chop: 0.5 };
    expect(driftWeather(base, 123)).toEqual(driftWeather(base, 123));
    let lo = Infinity, hi = -Infinity, maxStep = 0, prev = driftWeather(base, 0);
    for (let t = 1; t < 1200; t++) {
      const d = driftWeather(base, t);
      lo = Math.min(lo, d.wave);
      hi = Math.max(hi, d.wave);
      maxStep = Math.max(maxStep, Math.abs(d.speed - prev.speed));
      expect(d.speed).toBeGreaterThan(8 * 0.84);
      expect(d.speed).toBeLessThan(8 * 1.16);
      expect(d.wave).toBeLessThan(0.4 * 1.13);
      prev = d;
    }
    expect(hi - lo).toBeGreaterThan(0.04); // mexe de verdade
    expect(maxStep).toBeLessThan(0.3); // sem saltos
  });
});
