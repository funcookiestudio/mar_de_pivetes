import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockSync, defaultNetUrl, NetClient, type SocketLike } from '../src/net/client';
import { encodeState, MODE, NOT_ABOARD, PROTOCOL_VERSION, type NetState } from '../src/net/protocol';
import { Room, type RoomHost, type RoomStorage } from '../server/core/room';

const state = (o: Partial<NetState> = {}): NetState => ({
  sx: 10, sz: 20, sy: 0, hd: 0, v: 0, heel: 0, pitch: 0, sail: 0, helm: 0, anchor: 0,
  mode: MODE.ship, aboard: 0, px: 0, py: 0, pz: 0, yaw: 0, ...o,
});

/** Sala de verdade ligada aos clientes por soquetes de mentira (sem rede). */
function loopback() {
  const socks = new Map<string, FakeSock>();
  const store = new Map<string, unknown>();
  const storage: RoomStorage = { get: async <T,>(k: string) => store.get(k) as T | undefined, put: async (k, v) => void store.set(k, v) };
  const host: RoomHost = {
    send: (c, d) => {
      const s = socks.get(c);
      if (!s) return;
      const data = typeof d === 'string' ? d : (d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer);
      queueMicrotask(() => s.onmessage?.({ data }));
    },
    close: (c, code) => {
      const s = socks.get(c);
      if (s) queueMicrotask(() => s.onclose?.({ code }));
    },
    now: () => Date.now(),
  };
  const room = new Room(host, storage);
  let n = 0;
  class FakeSock implements SocketLike {
    binaryType = '';
    readyState = 0;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onclose: ((e: { code: number }) => void) | null = null;
    onerror: (() => void) | null = null;
    readonly id = `c${n++}`;
    constructor() {
      socks.set(this.id, this);
      room.open(this.id);
      queueMicrotask(() => {
        this.readyState = 1;
        this.onopen?.();
      });
    }
    send(d: string | Uint8Array) {
      room.message(this.id, d);
    }
    close() {
      this.readyState = 3;
      socks.delete(this.id);
      room.closed(this.id);
    }
  }
  return { room, createSocket: (_url?: string) => new FakeSock() as SocketLike, socks };
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('net/client: relógio', () => {
  it('usa a amostra de menor ida e volta e acerta a diferença para a hora do servidor', () => {
    const c = new ClockSync();
    c.add(1000, 1400, 5000); // ida e volta 400 ms (rede ruim)
    c.add(2000, 2040, 9000 + 20); // 40 ms: servidor estava 9020 quando daqui era ~2020
    expect(c.rtt).toBe(40);
    expect(c.serverNow(2040)).toBeCloseTo(9040, 6);
    c.add(3000, 3300, 1); // pior amostra não muda o acerto
    expect(c.rtt).toBe(40);
  });
});

describe('net/client: endereço', () => {
  it('usa /ws no mesmo endereço (wss em https) e fica quieto em arquivo local ou com ?offline=1', () => {
    expect(defaultNetUrl({ protocol: 'http:', host: 'localhost:3000', search: '' })).toBe('ws://localhost:3000/ws');
    expect(defaultNetUrl({ protocol: 'https:', host: 'mar.up.railway.app', search: '' })).toBe('wss://mar.up.railway.app/ws');
    expect(defaultNetUrl({ protocol: 'file:', host: '', search: '' })).toBeNull();
    expect(defaultNetUrl({ protocol: 'https:', host: 'x.app', search: '?offline=1' })).toBeNull();
  });
});

describe('net/client: conversa com a sala', () => {
  it('apresenta-se, recebe vaga, relógio do mar e quem está online; entradas e saídas aparecem', async () => {
    const lb = loopback();
    await lb.room.load();
    let t = 5_000;
    const a = new NetClient({ url: 'x', name: 'Ana', createSocket: lb.createSocket, now: () => t });
    a.start();
    await flush();
    expect(a.status).toBe('online');
    expect(a.slot).toBe(0);
    expect(a.onlineCount).toBe(1);
    // Relógio do mar: segundos desde o início da sala, pela hora do servidor
    const sea0 = a.seaTime()!;
    t += 2_000;
    expect(a.seaTime()! - sea0).toBeCloseTo(2, 3);

    const b = new NetClient({ url: 'x', name: 'Beto', createSocket: lb.createSocket, now: () => t });
    b.start();
    await flush();
    expect(b.slot).toBe(1);
    expect(b.remotes.get(0)?.info.name).toBe('Ana');
    expect(a.onlineCount).toBe(2);
    expect(a.remotes.get(1)?.info.name).toBe('Beto');

    b.stop();
    await flush();
    expect(a.onlineCount).toBe(1);
    expect(a.remotes.has(1)).toBe(false);
  });

  it('o ping e o pong afinam o relógio e o estado dos outros chega depois do tick da sala', async () => {
    const lb = loopback();
    await lb.room.load();
    const a = new NetClient({ url: 'x', name: 'Ana', createSocket: lb.createSocket });
    a.start();
    await flush();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(a.clock.rtt).toBeLessThan(50);

    const b = new NetClient({ url: 'x', name: 'Beto', createSocket: lb.createSocket });
    b.start();
    await flush();
    // O jogo de cada um manda o estado; a sala repassa aos outros no tick
    const bId = [...lb.socks.keys()][1];
    lb.room.message(bId, encodeState(state({ sx: 100, sz: 50 })));
    const aId = [...lb.socks.keys()][0];
    lb.room.message(aId, encodeState(state({ sx: 0, sz: 0, aboard: 0 })));
    lb.room.tick();
    await flush();
    expect(a.remotes.get(1)?.state?.sx).toBeCloseTo(100, 3);
    expect(a.remotes.get(1)?.state?.aboard).not.toBe(NOT_ABOARD);
  });

  it('sem servidor desde o começo desiste em silêncio depois de poucas tentativas', async () => {
    const attempts: number[] = [];
    const dead = () => {
      attempts.push(1);
      const s: SocketLike = { binaryType: '', readyState: 0, send() {}, close() {}, onopen: null, onmessage: null, onclose: null, onerror: null };
      queueMicrotask(() => s.onclose?.({ code: 1006 }));
      return s;
    };
    const c = new NetClient({ url: 'x', name: '', createSocket: dead });
    c.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(attempts.length).toBe(3);
    expect(c.status).toBe('failed');
    expect(c.seaTime()).toBeNull();
  });

  it('sala cheia ou versão diferente não tentam de novo', async () => {
    const lb = loopback();
    await lb.room.load();
    for (let i = 0; i < 16; i++) lb.room.message((lb.room.open(`x${i}`), `x${i}`), JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: `P${i}` }));
    let opens = 0;
    const c = new NetClient({ url: 'x', name: 'Extra', createSocket: () => (opens++, lb.createSocket('x')) });
    c.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(opens).toBe(1);
    expect(c.status).toBe('failed');
    expect(c.error).toMatch(/cheia/);
  });
});
