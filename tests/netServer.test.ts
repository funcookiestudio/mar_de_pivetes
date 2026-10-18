import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, type ServerMsg } from '../src/net/protocol';
import { DEFAULT_ROOM, Hub, IpLimiter, memoryKv, roomName, roomStorage } from '../server/core/hub';
import type { RoomHost } from '../server/core/room';
import { cacheControl, mimeType, staticPath } from '../server/static';

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(idle = 1000) {
  let t = 5_000_000;
  const sent = new Map<string, (string | Uint8Array)[]>();
  const closed = new Map<string, number>();
  const host: RoomHost = {
    send: (c, d) => void (sent.get(c) ?? sent.set(c, []).get(c)!).push(d),
    close: (c, code) => void closed.set(c, code),
    now: () => t,
  };
  const kv = memoryKv();
  const hub = new Hub(host, (n) => roomStorage(kv, n), idle);
  const json = (c: string) => (sent.get(c) ?? []).filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as ServerMsg);
  let n = 0;
  const hello = (c: string, name = c) => hub.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name, faction: n++ % 2 ? 'marinha' : 'pirata' }));
  return { hub, kv, json, hello, closed, advance: (ms: number) => (t += ms) };
}

describe('nome da sala', () => {
  it('vazio vira o padrão; só [a-z0-9-] até 32', () => {
    expect(roomName(null)).toBe(DEFAULT_ROOM);
    expect(roomName('')).toBe(DEFAULT_ROOM);
    expect(roomName('mar-2')).toBe('mar-2');
    expect(roomName('Mar')).toBeNull();
    expect(roomName('a'.repeat(33))).toBeNull();
    expect(roomName('../x')).toBeNull();
  });
});

describe('Hub', () => {
  it('guarda as mensagens até a sala carregar e separa as salas', async () => {
    const { hub, json, hello } = setup();
    hub.open('a', 'c1');
    hello('c1');
    hub.open('b', 'c2');
    hello('c2');
    expect(json('c1')).toEqual([]);
    await flush();
    const w1 = json('c1')[0];
    const w2 = json('c2')[0];
    expect(w1.t).toBe('welcome');
    expect(w2.t).toBe('welcome');
    // Cada um sozinho na própria sala
    if (w1.t === 'welcome' && w2.t === 'welcome') {
      expect(w1.slot).toBe(0);
      expect(w2.slot).toBe(0);
    }
    expect(hub.stats()).toEqual({ a: 1, b: 1 });
  });

  it('sala vazia é salva e descartada depois do tempo; volta com o mesmo relógio do mar', async () => {
    const { hub, kv, json, hello, advance } = setup(1000);
    hub.open('a', 'c1');
    hello('c1');
    await flush();
    const epoch = (json('c1')[0] as Extract<ServerMsg, { t: 'welcome' }>).epoch;
    hub.closed('c1');
    hub.tick();
    expect(hub.roomCount).toBe(1);
    advance(1000);
    hub.tick();
    expect(hub.roomCount).toBe(0);
    expect(kv.data.has('a\nepoch')).toBe(true);
    advance(60_000);
    hub.open('a', 'c2');
    hello('c2');
    await flush();
    await flush();
    const w = json('c2')[0] as Extract<ServerMsg, { t: 'welcome' }>;
    expect(w.epoch).toBe(epoch);
  });

  it('quem sai antes da sala carregar não entra', async () => {
    const { hub, json, hello } = setup();
    hub.open('a', 'c1');
    hello('c1');
    hub.closed('c1');
    await flush();
    expect(json('c1')).toEqual([]);
    expect(hub.stats()).toEqual({ a: 0 });
  });
});

describe('IpLimiter', () => {
  it('conta por IP e libera ao fechar', () => {
    const l = new IpLimiter(2);
    expect(l.take('1')).toBe(true);
    expect(l.take('1')).toBe(true);
    expect(l.take('1')).toBe(false);
    expect(l.take('2')).toBe(true);
    l.release('1');
    expect(l.take('1')).toBe(true);
  });
});

describe('arquivos estáticos', () => {
  it('caminho seguro dentro de dist', () => {
    expect(staticPath('/')).toBe('index.html');
    expect(staticPath('/assets/index-abc.js')).toBe('assets/index-abc.js');
    expect(staticPath('/../etc/passwd')).toBeNull();
    expect(staticPath('/%2e%2e/x')).toBeNull();
    expect(staticPath('/a%00b')).toBeNull();
    expect(staticPath('/%E0%A4%A')).toBeNull();
  });

  it('tipos e cache', () => {
    expect(mimeType('index.html')).toMatch(/^text\/html/);
    expect(mimeType('assets/a.js')).toMatch(/^text\/javascript/);
    expect(mimeType('assets/a.css')).toMatch(/^text\/css/);
    expect(mimeType('x.woff2')).toBe('font/woff2');
    expect(mimeType('x.bin')).toBe('application/octet-stream');
    expect(cacheControl('assets/a.js')).toContain('immutable');
    expect(cacheControl('index.html')).toBe('no-cache');
  });
});
