import { describe, expect, it } from 'vitest';
import { traceShot, type HullTarget } from '../src/combat/cannon/ballisticsCore';
import { groundHeightPure, LANDMARK_MAX_Y, terrainHeightPure, waveHeightPure } from '../src/world/terrain/groundPure';
import { waveHeightAt } from '../src/world/ocean';
import { archipelagoTerrain } from '../src/world/archipelago';
import { LANDMARKS } from '../src/world/islands/landmarks';
import { SEAS } from '../src/core/state';
import { waveTime } from '../src/net/seaClock';
import { WORLD_SIZE } from '../src/core/torus';
import { encodeState, MODE, PROTOCOL_VERSION, type NetState, type ServerMsg } from '../src/net/protocol';
import { Room, type RoomHost, type RoomStorage } from '../server/core/room';

/** Atirador e alvo em lados opostos da Ilha da Marinha (a de relevo mais alto): ax, az, bx, bz. */
const M = [1976, 2047, 2116, 2047] as const;
const NOWIND = { x: 0, z: 0 };
const groundAt = (t0: number) => (x: number, z: number, t: number, y: number) => groundHeightPure(x, z, waveTime(t0 + t), y);
const target = (x: number, z: number): HullTarget[] => [{ id: 0, x, y: 0.4, z, hd: 0, v: 0 }];

/** Todas as elevações (rad) a 65 m/s que acertam o alvo no mar plano (`ground` false) ou com o chão (true). */
function hits(ax: number, az: number, bx: number, bz: number, ground: boolean, t0 = 0): number[] {
  const d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d, out: number[] = [];
  for (let el = 0.02; el < 1.45; el += 0.005) {
    const v = { x: ux * 65 * Math.cos(el), y: 65 * Math.sin(el), z: uz * 65 * Math.cos(el) };
    const r = traceShot({ x: ax + ux * 4, y: 2.4, z: az + uz * 4 }, v, 1, NOWIND, target(bx, bz), 0, 15, ground ? groundAt(t0) : undefined);
    if (r.id === 0) out.push(el);
  }
  return out;
}

describe('combate: chão puro (terreno e ondas)', () => {
  it('o relevo das ilhas cabe no corte vertical', () => {
    for (const L of LANDMARKS) {
      let mx = -Infinity;
      for (let x = -L.reach; x <= L.reach; x += 4) for (let z = -L.reach; z <= L.reach; z += 4) mx = Math.max(mx, terrainHeightPure(L.x + x, L.z + z));
      expect(mx).toBeLessThan(LANDMARK_MAX_Y[L.id]);
      expect(mx).toBeGreaterThan(LANDMARK_MAX_Y[L.id] - 6);
    }
  });

  it('Ilha entre atirador e alvo: tiro rasante não acerta; arco alto por cima acerta', () => {
    const flat = hits(...M, false), real = hits(...M, true);
    const blocked = flat.filter((e) => !real.includes(e)), over = real.filter((e) => e > 0.3);
    expect(flat.length).toBeGreaterThan(0);
    expect(blocked.length).toBeGreaterThan(0); // seria acerto no mar plano, a ilha barra
    expect(over.length).toBeGreaterThan(0);
    console.warn(`tabela Marinha: ${flat.length} elevações acertam no mar plano, ${blocked.length} barradas pela ilha, ${over.length} por cima acertam`);
  });

  it('sem ilha no caminho o chão não muda o resultado', () => {
    // só as ondas podem tirar elevações rasantes que o mar plano aceitaria (o casco fica sob a crista)
    const flat = hits(1000, 1000, 880, 1000, false), real = hits(1000, 1000, 880, 1000, true);
    expect(real.length).toBeGreaterThan(0);
    expect(real.every((e) => flat.includes(e))).toBe(true);
    expect(real.length).toBeGreaterThan(flat.length / 2);
  });

  it('o tiro através da emenda (imagem +W) dá o mesmo que na posição canônica', () => {
    const a = hits(...M, true), b = hits(M[0] - WORLD_SIZE, M[1], M[2] - WORLD_SIZE, M[3], true);
    expect(b).toEqual(a);
  });

  it('onda alta barra o tiro rasante; no vale ele passa', () => {
    const x = 1000, z = 1000;
    let tc = 0, tt = 0, hi = -Infinity, lo = Infinity;
    for (let t = 0; t < 12; t += 0.01) {
      const h = waveHeightPure(x, z, t);
      if (h > hi) { hi = h; tc = t; }
      if (h < lo) { lo = h; tt = t; }
    }
    expect(hi - lo).toBeGreaterThan(0.2);
    const y = (hi + lo) / 2, v = { x: 0, y: 0, z: 0.5 };
    const crest = traceShot({ x, y, z }, v, 1, NOWIND, [], 0, 15, groundAt(tc));
    const trough = traceShot({ x, y, z }, v, 1, NOWIND, [], 0, 15, groundAt(tt));
    expect(crest.t).toBeLessThan(0.05);
    expect(trough.t).toBeGreaterThan(crest.t + 0.03);
  });

  it('cliente = servidor em uma grade de 200 casos (ondas exatas; terreno dentro da malha de 2 m)', () => {
    const save = { wt: SEAS.wt, amp: SEAS.amp };
    let dWave = 0, dTerr = 0, n = 0;
    for (let i = 0; i < 200; i++) {
      const L = LANDMARKS[i % LANDMARKS.length];
      const near = i % 2 === 0;
      const x = near ? L.x + ((i * 37) % 160) - 80 : ((i * 977) % 8000) - 4000;
      const z = near ? L.z + ((i * 53) % 160) - 80 : ((i * 1543) % 8000) - 4000;
      const t = 3.7 + i * 1.3;
      SEAS.wt = t; SEAS.amp = 1;
      if (!near) dWave = Math.max(dWave, Math.abs(waveHeightAt(x, z, t) - waveHeightPure(x, z, t)));
      else dTerr = Math.max(dTerr, Math.abs(archipelagoTerrain.getHeight(x, z) - terrainHeightPure(x, z)));
      n++;
    }
    SEAS.wt = save.wt; SEAS.amp = save.amp;
    expect(n).toBe(200);
    expect(dWave).toBeLessThan(1e-9);
    expect(dTerr).toBeLessThan(1.5);
    console.warn(`cliente vs servidor: ondas ${dWave.toExponential(1)} m, terreno (malha) ${dTerr.toFixed(2)} m`);
  });

  it('custo: µs por tiro de 10 s', () => {
    const run = (ground: boolean) => {
      const N = 150, t0 = performance.now();
      for (let i = 0; i < N; i++) {
        const el = 0.9 + (i % 5) * 0.1, ang = i * 0.7;
        traceShot({ x: 120 * Math.cos(ang), y: 2.4, z: 120 * Math.sin(ang) }, { x: 65 * Math.cos(el) * Math.cos(ang + 3), y: 65 * Math.sin(el), z: 65 * Math.cos(el) * Math.sin(ang + 3) }, 1, NOWIND, target(2000, 2000), 0, 15, ground ? groundAt(i) : undefined);
      }
      return ((performance.now() - t0) * 1000) / N;
    };
    run(true);
    // Melhor de 5: com a máquina ocupada (testes em paralelo) uma rodada isolada pode passar do limite
    const best = (ground: boolean) => Math.min(...Array.from({ length: 5 }, () => run(ground)));
    const withG = best(true), without = best(false);
    console.warn(`custo por tiro: ${withG.toFixed(0)} µs com chão, ${without.toFixed(0)} µs sem`);
    expect(withG).toBeLessThan(1500); // medido isolado: ~200 µs; folga para a máquina cheia de testes em paralelo
  });
});

describe('combate: sala com ilha no meio', () => {
  const ns = (o: Partial<NetState>): NetState => ({
    sx: 0, sz: 0, sy: 0.4, hd: 0, v: 0, heel: 0, pitch: 0, sail: 0, helm: 0, anchor: 0,
    mode: MODE.ship, aboard: 0, px: 0, py: 0, pz: 0, yaw: 0, ...o,
  });
  async function duel(ax: number, az: number, bx: number, bz: number, el: number) {
    const sent = new Map<string, ServerMsg[]>();
    let t = 1_000_000;
    const host: RoomHost = {
      send: (c, d) => { if (typeof d === 'string') (sent.get(c) ?? sent.set(c, []).get(c)!).push(JSON.parse(d) as ServerMsg); },
      close: () => undefined,
      now: () => t,
    };
    const data = new Map<string, unknown>();
    const st: RoomStorage = { get: async <T>(k: string) => data.get(k) as T | undefined, put: async (k, v) => void data.set(k, v) };
    const room = new Room(host, st);
    await room.load();
    for (const [c, f] of [['a', 'pirata'], ['b', 'marinha']] as const) {
      room.open(c);
      room.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: c, faction: f }));
    }
    room.message('a', encodeState(ns({ sx: ax, sz: az })));
    room.message('b', encodeState(ns({ sx: bx, sz: bz })));
    t += 100;
    const d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
    room.message('a', JSON.stringify({ t: 'shot', x: ax + ux * 4, y: 2.4, z: az + uz * 4, vx: ux * 65 * Math.cos(el), vy: 65 * Math.sin(el), vz: uz * 65 * Math.cos(el), am: 0, wx: 0, wz: 0, at: t }));
    for (let i = 0; i < 400; i++) { t += 50; room.tick(); }
    return (sent.get('b') ?? []).filter((m) => m.t === 'hit');
  }

  it('sem ilha: o tiro acerta; com a ilha no caminho: não; por cima em arco alto: acerta', async () => {
    // elevações calculadas com a mesma função (a bala parte 4 m à frente do atirador)
    const clear = hits(1000, 1000, 900, 1000, true);
    expect(await duel(1000, 1000, 900, 1000, clear[Math.floor(clear.length / 2)])).toHaveLength(1);
    const flat = hits(...M, false), real = hits(...M, true);
    const blocked = flat.filter((e) => !real.includes(e));
    expect(blocked.length).toBeGreaterThan(0);
    expect(await duel(...M, blocked[0])).toHaveLength(0);
    const over = real.filter((e) => e > 0.3);
    expect(over.length).toBeGreaterThan(0);
    expect(await duel(...M, over[Math.floor(over.length / 2)])).toHaveLength(1);
  });
});
