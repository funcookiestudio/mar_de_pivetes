import { describe, expect, it, vi } from 'vitest';
import { LAYOUT_VERSION } from '../src/world/islands/layout';
import { insideHull, traceShot } from '../src/combat/cannon/ballisticsCore';
import { NetClient, type NetDeps, type SocketLike } from '../src/net/client';
import { readLocalState } from '../src/net/localState';
import { pickBerth } from '../src/net/spawn';
import { TerrainOutbox } from '../src/net/terrainSync';
import {
  cellIndex,
  cellKey,
  COARSE_CELL,
  decodeState,
  decodeStates,
  encodeState,
  encodeStates,
  FINE_CELL,
  fineCellKey,
  HULL_HP,
  MODE,
  PROTOCOL_VERSION,
  RESPAWN_BIT,
  SHOT_DAMAGE,
  type NetState,
  type ServerMsg,
} from '../src/net/protocol';
import { COARSE_CELLS, FINE_CELLS, HALF_WORLD as H, WORLD_SIZE as W, wrap } from '../src/core/torus';
import { playerState, shipState } from '../src/core/state';
import { CLOSE, Room, type RoomHost, type RoomStorage } from '../server/core/room';

/**
 * Mundo em toro, etapa 4: rede e sala em coordenadas canônicas. A sala mede tudo com `wrapDelta`; o cliente leva o que
 * chega ao quadro local (contínuo) na entrada e manda `wrap`.
 */

const state = (o: Partial<NetState> = {}): NetState => ({
  sx: 0, sz: 0, sy: 0.3, hd: 0, v: 0, heel: 0, pitch: 0, sail: 0, helm: 0, anchor: 0,
  mode: MODE.ship, aboard: 0, px: 0, py: 0.4, pz: 0, yaw: 0, ...o,
});

function room(initial?: Record<string, unknown>) {
  const sent = new Map<string, (string | Uint8Array)[]>();
  const closed = new Map<string, number>();
  let t = 5_000_000;
  const host: RoomHost = {
    send: (c, d) => void (sent.get(c) ?? sent.set(c, []).get(c)!).push(d),
    close: (c, code) => void closed.set(c, code),
    now: () => t,
  };
  const data = new Map<string, unknown>(Object.entries(initial ?? {}));
  const st: RoomStorage = {
    get: async <T>(k: string) => data.get(k) as T | undefined,
    put: async (k, v) => void data.set(k, structuredClone(v)),
  };
  const r = new Room(host, st);
  let n = 0;
  const json = (c: string) => (sent.get(c) ?? []).filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as ServerMsg);
  const bins = (c: string) => (sent.get(c) ?? []).filter((d): d is Uint8Array => typeof d !== 'string').map((d) => decodeStates(d)!);
  const join = (c: string, s?: NetState, hello: Record<string, unknown> = {}) => {
    r.open(c);
    r.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: c, faction: n++ % 2 ? 'marinha' : 'pirata', ...hello }));
    if (s) r.message(c, encodeState(s));
  };
  const advance = (ms: number) => {
    for (let k = 0; k < ms; k += 100) {
      t += 100;
      r.tick();
    }
  };
  /** Último estado de `slot` que a sala mandou a `c`. */
  const seen = (c: string, slot: number) => bins(c).flatMap((b) => b.list).filter((e) => e.slot === slot).at(-1)?.s;
  return { room: r, data, sent, closed, json, bins, join, advance, seen, clear: () => sent.clear() };
}

describe('toro: balística pela emenda', () => {
  it('insideHull: navio em W/2-3 e bala em -W/2+5 (8 m de distância pela volta)', () => {
    expect(insideHull(-H + 1, 1, 0, H - 3, 0.3, 0, 0)).toBe(false); // 4 m de lado: fora (raio 2,1)
    expect(insideHull(H - 3, 1, 1, H - 3, 0.3, 0, 0)).toBe(true);
    // casco com a proa para +X: o ponto em -W/2+1 está a 4 m do centro, na proa
    expect(insideHull(-H + 1, 1, 0, H - 3, 0.3, 0, Math.PI / 2)).toBe(true);
    expect(insideHull(-H + 5, 1, 0, H - 3, 0.3, 0, Math.PI / 2)).toBe(false); // 8 m: passou da proa
    // simétrico
    expect(insideHull(H - 1, 1, 0, -H + 3, 0.3, 0, Math.PI / 2)).toBe(true);
  });

  it('traceShot: o tiro de -W/2+5 para oeste acerta o navio em W/2-3 do outro lado; para leste erra', () => {
    const target = { id: 3, x: H - 3, y: 0.3, z: 0, hd: 0, v: 0 };
    const hit = traceShot({ x: -H + 5, y: 1.5, z: 0 }, { x: -26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, [target]);
    expect(hit.id).toBe(3);
    expect(hit.t).toBeGreaterThan(0.1);
    const away = traceShot({ x: -H + 5, y: 1.5, z: 0 }, { x: 26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, [target]);
    expect(away.id).toBe(-1);
  });

  it('traceShot: alvo que anda para a emenda durante o voo ainda é acertado', () => {
    const moving = { id: 1, x: H - 24, y: 0.3, z: 0, hd: Math.PI / 2, v: 8 };
    const hit = traceShot({ x: -H + 6, y: 1.5, z: 0 }, { x: -26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, [moving]);
    expect(hit.id).toBe(1);
  });
});

describe('toro: spawn.pickBerth', () => {
  it('vaga ocupada por navio do outro lado da emenda conta', () => {
    const berths = [{ x: H - 2, z: 0, heading: 0 }, { x: H - 12, z: 0, heading: 0 }];
    expect(pickBerth(berths, 0, [{ x: -H + 1, z: 0 }])).toBe(1); // a 3 m pela volta
    expect(pickBerth(berths, 0, [{ x: -H + 20, z: 0 }])).toBe(0);
  });
});

describe('toro: terrainSync (alcance pela volta)', () => {
  it('célula do outro lado da emenda, perto do jogador, é mandada', () => {
    const sent: unknown[] = [];
    const cell = cellKey(-COARSE_CELLS / 2 + 3, 0); // x = -W/2 + 6
    const o = new TerrainOutbox({
      readCoarse: () => [-1, 0, 0],
      readFine: () => null,
      where: () => ({ x: H - 6, z: 0 }),
      send: (c, f) => (sent.push([c, f]), true),
      now: () => 0,
      setTimeout: () => 0,
    });
    o.mark([cell], []);
    o.flush();
    expect(sent).toHaveLength(1);
    expect((sent[0] as number[][][])[0][0][0]).toBe(cell);
  });
});

describe('toro: sala', () => {
  it('cruzar a emenda é aceito sem RESPAWN_BIT: não congela nem conta erro', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 3, sz: 5 }));
    r.join('b', state());
    for (let k = 0; k < 8; k++) {
      r.advance(100);
      // 2 m por 100 ms; a emenda fica entre o 1º e o 2º passo
      r.room.message('a', encodeState(state({ sx: wrap(H - 3 + 2 * (k + 1)), sz: 5 })));
    }
    r.clear();
    r.advance(100);
    expect(r.seen('b', 0)!.sx).toBeCloseTo(wrap(H - 3 + 16), 2); // -W/2 + 13: não ficou em W/2 - 3
    expect(r.json('a').filter((m) => m.t === 'error')).toEqual([]);
  });

  it('o salto de verdade (sem bit) continua recusado, inclusive dando a volta', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 3 }));
    r.join('b', state({ sx: H - 20 }));
    r.advance(100);
    r.room.message('a', encodeState(state({ sx: -H + 300 }))); // 303 m pela volta
    r.clear();
    r.advance(100);
    expect(r.seen('b', 0)!.sx).toBeCloseTo(H - 3, 1);
  });

  it('coordenada fora de ±W/2 (+ folga) é erro; dentro da folga é embrulhada', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: 0 }));
    r.join('b', state());
    r.room.message('a', encodeState(state({ sx: W + 100 })));
    expect(r.json('a')).toContainEqual(expect.objectContaining({ t: 'error', msg: 'posição fora do mundo' }));
    r.room.message('a', encodeState(state({ sx: 0, aboard: 255, px: 5000, pz: 0, mode: MODE.swim })));
    expect(r.json('a').filter((m) => m.t === 'error')).toHaveLength(2);
    // float32 pode arredondar 4095,99999 para 4096: aceito e guardado como -4096
    const r2 = room();
    await r2.room.load();
    r2.join('a', state({ sx: H }));
    r2.join('b', state({ sx: H - 5 }));
    r2.clear();
    r2.advance(100);
    expect(r2.seen('b', 0)!.sx).toBe(-H);
  });

  it('a bordo, px/pz são do navio (não passam pelo limite do mundo); a pé, são do mundo e embrulhados', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 3, aboard: 0, px: 3, pz: -7 }));
    r.join('b', state({ sx: H - 20 }));
    r.clear();
    r.advance(100);
    expect(r.seen('b', 0)!.px).toBeCloseTo(3);
    r.room.message('a', encodeState(state({ sx: H - 3, aboard: 255, mode: MODE.swim, px: H + 0.5, pz: 0 })));
    r.clear();
    r.advance(100);
    expect(r.seen('b', 0)!.px).toBeCloseTo(-H + 0.5);
  });

  it('interesse pela volta: quem está do outro lado da emenda é vizinho; quem está longe não', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 30, sz: 0 }));
    r.join('b', state({ sx: -H + 30, sz: 0, aboard: 1 })); // 60 m pela volta
    r.join('c', state({ sx: 0, sz: 0, aboard: 2 }), { faction: 'pirata' });
    r.clear();
    r.advance(100);
    expect(r.seen('a', 1)).toBeDefined();
    expect(r.seen('b', 0)).toBeDefined();
    expect(r.seen('a', 2)).toBeUndefined();
    expect(r.seen('c', 0)).toBeUndefined();
  });

  it('tiro pela emenda acerta o navio do outro lado (e a bala repassada é canônica)', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: -H + 5, aboard: 0 }));
    r.join('b', state({ sx: H - 3, aboard: 1 }));
    // Boca do canhão 2 m a oeste do navio de A, indo para oeste = pelo mundo que dá a volta
    r.room.message('a', JSON.stringify({ t: 'shot', x: -H + 3, y: 1.5, z: 0, vx: -26, vy: 5, vz: 0, am: 0, wx: 0, wz: 0, at: 5_000_000 }));
    expect(r.json('b').find((m) => m.t === 'shot')).toMatchObject({ x: -H + 3, vx: -26 });
    r.advance(1500);
    expect(r.room.hpOf(1)).toBe(HULL_HP - SHOT_DAMAGE);
    const hit = r.json('a').find((m) => m.t === 'hit');
    expect(hit).toBeDefined();
    if (hit?.t === 'hit') expect(Math.abs(hit.x)).toBeGreaterThan(H - 20); // ponto do acerto canônico, perto da emenda
  });

  it('tiro com boca não embrulhada vira canônico; boca longe do navio pela volta é recusada', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 5 }));
    r.join('b', state({ sx: 0, sz: 2000 }));
    r.room.message('a', JSON.stringify({ t: 'shot', x: H + 3, y: 1.5, z: 0, vx: 26, vy: 5, vz: 0, am: 0, wx: 0, wz: 0, at: 5_000_000 }));
    expect(r.json('b').find((m) => m.t === 'shot')).toMatchObject({ x: -H + 3 });
    r.clear();
    r.room.message('a', JSON.stringify({ t: 'shot', x: -H + 20, y: 1.5, z: 0, vx: 26, vy: 5, vz: 0, am: 0, wx: 0, wz: 0, at: 5_000_000 }));
    expect(r.json('b').some((m) => m.t === 'shot')).toBe(false); // 25 m do navio: longe
  });

  it('efeito: alcance pela volta; coordenada repassada canônica', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 10 }));
    r.join('b', state({ sx: -H + 10 }));
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'boom', x: -H + 20, y: 0, z: 0 })); // 30 m pela volta
    expect(r.json('b')).toContainEqual({ t: 'fx', from: 0, k: 'boom', x: -H + 20, y: 0, z: 0 });
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'pick', x: H + 5, y: 0, z: 0 })); // coordenada não embrulhada
    expect(r.json('b')).toContainEqual({ t: 'fx', from: 0, k: 'pick', x: -H + 5, y: 0, z: 0 });
    r.clear();
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'boom', x: 0, y: 0, z: 0 }));
    expect(r.json('b')).toEqual([]);
  });

  it('terreno: alcance pela volta e chaves canônicas dos dois lados da emenda', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: H - 10 }));
    r.join('b', state({ sx: -H + 10 }));
    const iLeft = -COARSE_CELLS / 2 + 3; // x = -W/2 + 6, a 16 m de A pela volta
    const iRight = COARSE_CELLS / 2 + 3; // a mesma célula pela imagem +1 (chave não canônica)
    const fi = -FINE_CELLS / 2 + 4; // x = -W/2 + 2
    r.room.message(
      'a',
      JSON.stringify({
        t: 'terrain',
        coarse: [[cellKey(iLeft, 0), -1, 0, 0], [(iRight + 1e6) * 2e6 + 1e6, -2, 0, 0]],
        fine: [[fineCellKey(fi, 0), -0.5, 0, 0]],
      })
    );
    expect(r.json('b').find((m) => m.t === 'terrain')).toMatchObject({ t: 'terrain', from: 0 });
    const w = r.room.world();
    expect(w.edits).toHaveLength(1); // as duas chaves viraram uma
    expect(w.edits[0][0]).toBe(cellKey(iLeft, 0));
    expect(w.edits[0][1]).toBe(-2); // a última valeu
    expect(cellIndex(w.fine[0][0])).toEqual([fi, 0]);
    // Longe demais pela volta: recusado (erro)
    r.room.message('a', JSON.stringify({ t: 'terrain', coarse: [[cellKey(iLeft + 200, 0), -1, 0, 0]], fine: [] }));
    expect(r.json('a')).toContainEqual(expect.objectContaining({ t: 'error', msg: 'terreno inválido' }));
    expect(FINE_CELL * FINE_CELLS).toBe(W);
    expect(COARSE_CELL * COARSE_CELLS).toBe(W);
  });

  it('mundo (W): hello com outro tamanho é recusado com "world"; sem w ou igual entra; welcome traz worldSize', async () => {
    const r = room();
    await r.room.load();
    r.join('a', undefined, { w: W / 2 });
    expect(r.json('a')[0]).toMatchObject({ t: 'error', code: 'world' });
    expect(r.closed.get('a')).toBe(CLOSE.world);
    r.join('b', undefined, { w: W });
    expect(r.json('b')[0]).toMatchObject({ t: 'welcome', worldSize: W });
    r.join('c');
    expect(r.json('c')[0]).toMatchObject({ t: 'welcome', worldSize: W });
    expect(r.room.playerCount).toBe(2);
  });

  it('mundo salvo: w diferente descarta as edições; sem w re-chaveia; w igual mantém; o salvo leva w', async () => {
    const key = cellKey(7, -3);
    const legacy = (7 + COARSE_CELLS + 1e6) * 2e6 + (-3 + 1e6); // índice fora de [-n/2, n/2): o módulo dá o mesmo
    const a = room({ world: { edits: [[key, -1, 0, 0]], fine: [[fineCellKey(9, 9), 1, 0, 0]], w: 4096 }, epoch: 1 });
    await a.room.load();
    expect(a.room.world()).toEqual({ edits: [], fine: [], w: W, layout: LAYOUT_VERSION });
    a.join('p');
    a.advance(100); // salva (descartar marca para gravar)
    expect((a.data.get('world') as { w: number }).w).toBe(W);
    expect((a.data.get('world') as { edits: unknown[] }).edits).toEqual([]);

    const b = room({ world: { edits: [[legacy, -1, 0, 0]], fine: [], layout: LAYOUT_VERSION }, epoch: 1 });
    await b.room.load();
    expect(b.room.world().edits).toEqual([[key, -1, 0, 0]]);

    const c = room({ world: { edits: [[key, -1, 0, 0]], fine: [], w: W, layout: LAYOUT_VERSION }, epoch: 1 });
    await c.room.load();
    expect(c.room.world().edits).toEqual([[key, -1, 0, 0]]);
  });

  it('layout das ilhas: mundo salvo sem layout (=1) ou com outro layout descarta as edições e regrava com o atual', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const key = cellKey(7, -3);
    for (const layout of [undefined, 1, LAYOUT_VERSION + 1]) {
      const r = room({ world: { edits: [[key, -1, 0, 0]], fine: [[fineCellKey(9, 9), 1, 0, 0]], w: W, ...(layout !== undefined ? { layout } : {}) }, epoch: 7 });
      await r.room.load();
      expect(r.room.world()).toEqual({ edits: [], fine: [], w: W, layout: LAYOUT_VERSION });
      r.join('p');
      r.advance(100);
      expect(r.data.get('world')).toMatchObject({ edits: [], layout: LAYOUT_VERSION });
      expect(r.data.get('epoch')).toBe(7); // o relógio do mar é mantido
    }
    expect(info).toHaveBeenCalledTimes(3);
    info.mockRestore();
  });

  it('RESPAWN_BIT segue liberando salto de verdade', async () => {
    const r = room();
    await r.room.load();
    r.join('a', state({ sx: 0 }));
    r.join('b', state({ sx: 10 }));
    r.advance(100);
    r.room.message('a', encodeState(state({ sx: -2000, mode: MODE.ship | RESPAWN_BIT })));
    r.room.message('b', encodeState(state({ sx: -1990, mode: MODE.ship | RESPAWN_BIT })));
    r.clear();
    r.advance(100);
    expect(r.seen('b', 0)!.sx).toBeCloseTo(-2000, 0);
  });
});

// ---- cliente ----

class FakeSocket implements SocketLike {
  binaryType = 'blob';
  readyState = 0;
  sent: (string | Uint8Array)[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  send(d: string | Uint8Array) {
    this.sent.push(d);
  }
  close() {
    this.onclose?.({ code: 1000 });
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  recv(d: string | Uint8Array | ServerMsg) {
    this.onmessage?.({ data: typeof d === 'string' || d instanceof Uint8Array ? d : JSON.stringify(d) });
  }
  json() {
    return this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d));
  }
}

function client(frame = { px: H - 6, pz: 0 }) {
  let t = 0;
  const sockets: FakeSocket[] = [];
  const deps: NetDeps = {
    socket: () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s;
    },
    now: () => t,
    setTimeout: () => 0,
    clearTimeout: () => {},
    readLocal: () => state(),
    frame,
  };
  const c = new NetClient('ws://x/ws', deps, 'Zé');
  c.start();
  const ws = sockets[0];
  ws.open();
  const welcome = (o: Partial<Extract<ServerMsg, { t: 'welcome' }>> = {}): ServerMsg => ({
    t: 'welcome', v: PROTOCOL_VERSION, worldSize: W, slot: 1, me: { slot: 1, name: 'Zé', faction: 'pirata', berth: 0 }, now: 10_000, epoch: 0,
    players: [{ slot: 0, name: 'Ana', faction: 'pirata', berth: 0 }], world: { edits: [], fine: [] }, ...o,
  });
  return { c, ws, frame, welcome, setNow: (v: number) => (t = v) };
}

describe('toro: cliente', () => {
  it('welcome com outro W: recusa clara, sem entrar nem reconectar', () => {
    const k = client();
    k.ws.recv(k.welcome({ worldSize: W / 2 }));
    expect(k.c.status).toBe('off');
    expect(k.c.rejected).toMatchObject({ code: 'world' });
    expect(k.c.slot).toBe(-1);
  });

  it('erro "version"/"world" do servidor também para e avisa; o hello leva w', () => {
    const a = client();
    a.ws.recv({ t: 'error', code: 'version', msg: 'x' });
    expect(a.c.rejected).toMatchObject({ code: 'version' });
    expect(a.c.status).toBe('off');
    const b = client();
    b.ws.recv({ t: 'error', code: 'world', msg: 'x' });
    expect(b.c.rejected).toMatchObject({ code: 'world' });
    expect(b.ws.json()[0]).toMatchObject({ t: 'hello', w: W });
  });

  it('estados canônicos viram o quadro local na entrada, e a interpolação é contínua pela emenda', () => {
    const k = client({ px: H - 6, pz: 0 });
    k.setNow(0);
    k.ws.recv(k.welcome());
    // Ana vai de W/2-10 até -W/2+10 (canônico), 4 m por amostra de 100 ms (hora do servidor 9500..10000)
    const xs = [H - 10, H - 6, H - 2, -H + 2, -H + 6, -H + 10];
    xs.forEach((x, i) => k.ws.recv(encodeStates(9_500 + i * 100, [{ slot: 0, s: state({ sx: x, v: 40, hd: Math.PI / 2 }) }])));
    // Com 500 ms de atraso, o relógio local 0..500 varre as amostras de 9500 a 10000
    let prev = -Infinity;
    for (let local = 0; local <= 500; local += 20) {
      k.setNow(local);
      const s = k.c.remotePlayers(500)[0].s!;
      if (prev > -Infinity) {
        expect(s.sx).toBeGreaterThanOrEqual(prev - 1e-6); // sem salto de ±W
        expect(s.sx - prev).toBeLessThan(2);
      }
      prev = s.sx;
    }
    // chegou do outro lado, no quadro local: W/2 + 10 (e não -W/2 + 10)
    expect(prev).toBeCloseTo(H + 10, 3);
    // no meio (entre H-2 e H+2) passa pela emenda no quadro local
    k.setNow(250);
    expect(k.c.remotePlayers(500)[0].s!.sx).toBeCloseTo(H, 0);
  });

  it('a referência é o próprio navio quando não há amostra recente (primeira e depois de uma pausa)', () => {
    const k = client({ px: H + 40, pz: 0 }); // o quadro local já passou da emenda
    k.setNow(0);
    k.ws.recv(k.welcome());
    k.ws.recv(encodeStates(9_000, [{ slot: 0, s: state({ sx: -H + 30 }) }]));
    expect(k.c.remotePlayers(0)[0].s!.sx).toBeCloseTo(H + 30, 2);
    // 5 s depois o navio local está noutra imagem e a amostra anterior é velha: vale o navio local
    k.frame.px = -H - 3000;
    k.ws.recv(encodeStates(14_000, [{ slot: 0, s: state({ sx: H - 3000 }) }]));
    k.setNow(5000);
    expect(k.c.remotePlayers(0)[0].s!.sx).toBeCloseTo(H - 3000 - W, 2);
  });

  it('teleporte do outro (amostra anterior recente, salto grande) cai na imagem mais perto de quem vê', () => {
    const k = client({ px: H - 30, pz: 0 });
    k.setNow(0);
    k.ws.recv(k.welcome());
    k.ws.recv(encodeStates(9_900, [{ slot: 0, s: state({ sx: 0 }) }]));
    expect(k.c.remotePlayers(0)[0].s!.sx).toBeCloseTo(0);
    k.ws.recv(encodeStates(10_000, [{ slot: 0, s: state({ sx: -H + 30 }) }])); // 100 ms depois, 4 km adiante
    k.setNow(100);
    expect(k.c.remotePlayers(0)[0].s!.sx).toBeCloseTo(H + 30, 2); // 60 m de quem vê, não 8 km
  });

  it('longe de quem vê (empate entre as imagens), a sequência segue contínua pela amostra anterior', () => {
    const k = client({ px: 0, pz: 0 });
    k.setNow(0);
    k.ws.recv(k.welcome());
    k.ws.recv(encodeStates(9_900, [{ slot: 0, s: state({ sx: H - 2 }) }]));
    k.ws.recv(encodeStates(10_000, [{ slot: 0, s: state({ sx: -H + 2 }) }]));
    k.setNow(100);
    expect(k.c.remotePlayers(0)[0].s!.sx).toBeCloseTo(H + 2, 2);
  });

  it('personagem a pé também vai à imagem mais perto; a bordo (coordenadas do navio) não é tocado', () => {
    const k = client({ px: H - 6, pz: 0 });
    k.setNow(0);
    k.ws.recv(k.welcome());
    k.ws.recv(encodeStates(9_900, [{ slot: 0, s: state({ sx: -H + 4, aboard: 255, mode: MODE.swim, px: -H + 8, pz: 3 }) }]));
    const s = k.c.remotePlayers(0)[0].s!;
    expect(s.sx).toBeCloseTo(H + 4);
    expect(s.px).toBeCloseTo(H + 8);
    k.ws.recv(encodeStates(10_000, [{ slot: 0, s: state({ sx: -H + 5, aboard: 0, px: 2, pz: -3 }) }]));
    k.setNow(200);
    const b = k.c.remotePlayers(0)[0].s!;
    expect(b.sx).toBeCloseTo(H + 5);
    expect(b.px).toBe(2);
  });

  it('rebase do quadro local: os buffers acompanham', () => {
    const k = client({ px: 3 * H, pz: 0 });
    k.setNow(0);
    k.ws.recv(k.welcome());
    k.ws.recv(encodeStates(9_900, [{ slot: 0, s: state({ sx: H - 5 }) }]));
    const before = k.c.remotePlayers(0)[0].s!.sx;
    expect(before).toBeCloseTo(H - 5 + W, 2); // a imagem mais perto de 3·W/2
    k.c.rebase(W, 0);
    k.setNow(1);
    expect(k.c.remotePlayers(0)[0].s!.sx).toBeCloseTo(H - 5, 3);
  });

  it('tiro, acerto e efeito recebidos vão ao quadro local; os enviados vão canônicos', () => {
    const k = client({ px: H + 20, pz: 0 });
    k.setNow(0);
    k.ws.recv(k.welcome());
    const got: Record<string, number> = {};
    k.c.onShot = (s) => (got.shot = s.x);
    k.c.onHit = (_s, _h, _b, x) => (got.hit = x);
    k.c.onFx = (_k, x) => (got.fx = x);
    k.ws.recv({ t: 'shot', from: 0, x: -H + 10, y: 1, z: 0, vx: 1, vy: 1, vz: 1, am: 0, wx: 0, wz: 0, at: 1 });
    k.ws.recv({ t: 'hit', slot: 1, by: 0, hp: 50, rig: 50, x: -H + 12, y: 1, z: 0 });
    k.ws.recv({ t: 'fx', from: 0, k: 'boom', x: -H + 14, y: 1, z: 0 });
    expect(got).toEqual({ shot: H + 10, hit: H + 12, fx: H + 14 });
    expect(k.c.sendShot(H + 30, 1, 0, 20, 5, 0, 0, 0, 0)).toBe(true);
    expect(k.ws.json().at(-1)).toMatchObject({ t: 'shot', x: -H + 30 });
    k.c.sendFx('pick', H + 31.5, 1, -3);
    expect(k.ws.json().at(-1)).toMatchObject({ t: 'fx', x: -H + 31.5 });
  });

  it('readLocalState: manda posição canônica e nunca RESPAWN_BIT ao cruzar a emenda', () => {
    const saved = { px: shipState.px, pz: shipState.pz, wx: playerState.wx, wz: playerState.wz, m: playerState.m };
    try {
      playerState.m = 'swim';
      const out: NetState[] = [];
      for (const x of [H - 2, H + 1, H + 4]) {
        shipState.px = x;
        shipState.pz = 7;
        playerState.wx = x + 3;
        playerState.wz = 9;
        out.push(decodeState(encodeState(readLocalState(0)))!);
      }
      expect(out.map((s) => Math.round(s.sx))).toEqual([H - 2, -H + 1, -H + 4]);
      expect(Math.round(out[1].px)).toBe(-H + 4);
      for (const s of out) expect(s.mode & RESPAWN_BIT).toBe(0);
    } finally {
      shipState.px = saved.px;
      shipState.pz = saved.pz;
      playerState.wx = saved.wx;
      playerState.wz = saved.wz;
      playerState.m = saved.m;
    }
  });
});
