import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cellKey, decodeStates, encodeState, MODE, NOT_ABOARD, PROTOCOL_VERSION, type ServerMsg } from '../src/net/protocol';
import { WORLD_SIZE } from '../src/core/torus';
import { LAYOUT_VERSION } from '../src/world/islands/layout';
import worker, { cf, MAX_MESSAGE, RoomDO, type Env } from '../server/cloudflare';

class FakeWs implements CfWebSocket {
  sent: (string | ArrayBuffer | Uint8Array)[] = [];
  closed: number | null = null;
  private att: unknown = null;
  send(d: string | ArrayBuffer | Uint8Array) {
    this.sent.push(d);
  }
  close(code = 1000) {
    this.closed ??= code;
  }
  serializeAttachment(v: unknown) {
    this.att = structuredClone(v);
  }
  deserializeAttachment() {
    return structuredClone(this.att);
  }
  json(): ServerMsg[] {
    return this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as ServerMsg);
  }
}

function fakeState(data = new Map<string, unknown>(), sockets: FakeWs[] = []) {
  let alarm: number | null = null;
  let pending: Promise<unknown> = Promise.resolve();
  const state: CfDurableObjectState = {
    storage: {
      get: async <T>(k: string) => structuredClone(data.get(k)) as T | undefined,
      put: async (k, v) => void data.set(k, structuredClone(v)),
      getAlarm: async () => alarm,
      setAlarm: async (t) => void (alarm = t),
    },
    acceptWebSocket: (ws) => void sockets.push(ws as FakeWs),
    getWebSockets: () => sockets,
    blockConcurrencyWhile: (fn) => (pending = fn()) as never,
  };
  return { state, data, sockets, ready: () => pending, alarm: () => alarm, clearAlarm: () => (alarm = null) };
}

let pairs: FakeWs[] = [];
beforeEach(() => {
  pairs = [];
  vi.spyOn(cf, 'pair').mockImplementation(() => {
    const s = new FakeWs();
    pairs.push(s);
    return [new FakeWs(), s];
  });
  vi.spyOn(cf, 'upgrade').mockImplementation(() => new Response(null, { status: 200 }));
});
afterEach(() => vi.restoreAllMocks());

const req = () => new Request('http://x/ws');
let helloN = 0;
const hello = (name: string) => JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name, faction: helloN++ % 2 ? 'marinha' : 'pirata' });
const state = (x: number) =>
  encodeState({
    sx: x,
    sz: 0,
    sy: 0,
    hd: 0,
    v: 0,
    heel: 0,
    pitch: 0,
    sail: 0,
    helm: 0,
    anchor: 0,
    mode: MODE.ship,
    aboard: NOT_ABOARD,
    px: x,
    py: 0,
    pz: 0,
    yaw: 0,
  }).slice().buffer;

describe('RoomDO', () => {
  it('2 clientes entram, estados repassados no alarme; mundo e vagas voltam depois da hibernação', async () => {
    const st = fakeState();
    const room = new RoomDO(st.state);
    await st.ready();
    await room.fetch(req());
    await room.fetch(req());
    const [a, b] = pairs;
    expect(st.alarm()).not.toBeNull();
    await room.webSocketMessage(a, hello('Ana'));
    await room.webSocketMessage(b, hello('Bia'));
    expect(a.json()[0]).toMatchObject({ t: 'welcome', slot: 0 });
    expect(b.json()[0]).toMatchObject({ t: 'welcome', slot: 1 });
    await room.webSocketMessage(a, state(1));
    await room.alarm();
    const bin = b.sent.filter((d) => typeof d !== 'string');
    expect(bin.length).toBe(1);
    expect(decodeStates(bin[0] as Uint8Array)?.list[0].slot).toBe(0);
    expect(st.alarm()).not.toBeNull();

    // Hiberna: objeto novo, mesmo storage e mesmas conexões
    const epoch = st.data.get('epoch');
    st.clearAlarm();
    const st2 = fakeState(st.data, st.sockets);
    const room2 = new RoomDO(st2.state);
    await st2.ready();
    expect(st2.alarm()).not.toBeNull();
    expect(st.data.get('epoch')).toBe(epoch);
    await room2.webSocketMessage(b, state(2));
    a.sent = [];
    await room2.alarm();
    expect(decodeStates(a.sent.find((d) => typeof d !== 'string') as Uint8Array)?.list[0].slot).toBe(1);
    // Um terceiro pega a vaga livre, não as restauradas
    await room2.fetch(req());
    await room2.webSocketMessage(pairs[2], hello('Caio'));
    expect(pairs[2].json()[0]).toMatchObject({ t: 'welcome', slot: 2 });
    expect((pairs[2].json()[0] as { players: unknown[] }).players).toHaveLength(2);
  });

  it('mundo salvo é relido por um objeto novo; sem conexões o alarme salva e para', async () => {
    const data = new Map<string, unknown>([['world', { edits: [[cellKey(3, 4), 1, 0, 0]], fine: [], w: WORLD_SIZE, layout: LAYOUT_VERSION }]]);
    const st = fakeState(data);
    const room = new RoomDO(st.state);
    await st.ready();
    await room.fetch(req());
    await room.webSocketMessage(pairs[0], hello('Ana'));
    expect((pairs[0].json()[0] as { world: { edits: unknown[] } }).world.edits).toEqual([[cellKey(3, 4), 1, 0, 0]]);
    await room.webSocketClose(pairs[0], 1005, '');
    st.clearAlarm();
    await room.alarm();
    expect(st.alarm()).toBeNull();
  });

  it('mensagem acima de 64 KB fecha a conexão', async () => {
    const st = fakeState();
    const room = new RoomDO(st.state);
    await st.ready();
    await room.fetch(req());
    await room.webSocketMessage(pairs[0], 'x'.repeat(MAX_MESSAGE + 1));
    expect(pairs[0].closed).toBe(1009);
  });
});

describe('Worker', () => {
  const env = (): Env & { rooms: string[] } => {
    const rooms: string[] = [];
    return {
      rooms,
      ASSETS: { fetch: async (r) => new Response(`asset ${new URL(r.url).pathname}`) },
      ROOMS: {
        idFromName: (n) => n,
        get: (id) => ({ fetch: async () => (rooms.push(id as string), new Response('do')) }),
      },
    };
  };
  const ws = (path: string) => new Request(`http://x${path}`, { headers: { upgrade: 'websocket' } });

  it('/health, assets e salas', async () => {
    const e = env();
    expect((await worker.fetch(new Request('http://x/health'), e)).status).toBe(200);
    expect(await (await worker.fetch(new Request('http://x/qualquer'), e)).text()).toBe('asset /qualquer');
    expect((await worker.fetch(ws('/ws?room=Mar!'), e)).status).toBe(400);
    expect((await worker.fetch(new Request('http://x/ws'), e)).status).toBe(426);
    await worker.fetch(ws('/ws'), e);
    await worker.fetch(ws('/ws?room=mar-2'), e);
    expect(e.rooms).toEqual(['publico', 'mar-2']);
  });
});
