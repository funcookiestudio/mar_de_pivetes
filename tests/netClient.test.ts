import { describe, expect, it } from 'vitest';
import { NetClient, sampleAt, serverUrl, SEND_MS, type NetDeps, type SocketLike } from '../src/net/client';
import { readLocalState } from '../src/net/localState';
import {
  decodeState,
  encodeStates,
  AIR_BIT,
  cellKey,
  LAND_BIT,
  MODE,
  NOT_ABOARD,
  PROTOCOL_VERSION,
  type NetState,
  type ServerMsg,
} from '../src/net/protocol';
import { WORLD_SIZE } from '../src/core/torus';
import { fpvView, playerState, shipState } from '../src/core/state';
import { Hub, memoryKv, roomStorage } from '../server/core/hub';
import type { RoomHost } from '../server/core/room';

const state = (o: Partial<NetState> = {}): NetState => ({
  sx: 0, sz: 0, sy: 0, hd: 0, v: 0, heel: 0, pitch: 0, sail: 0, helm: 0, anchor: 0,
  mode: MODE.ship, aboard: 0, px: 0, py: 0, pz: 0, yaw: 0, ...o,
});

class FakeSocket implements SocketLike {
  binaryType = 'blob';
  readyState = 0;
  sent: (string | Uint8Array)[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  closedWith: number | null = null;
  constructor(public url: string) {}
  send(d: string | Uint8Array) {
    this.sent.push(d);
  }
  close(code = 1000) {
    if (this.closedWith !== null) return;
    this.closedWith = code;
    this.onclose?.({ code });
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

/** Relógio e timers manuais; `run(ms)` avança e dispara o que vencer. */
function fakeDeps(local: (slot: number) => NetState = () => state()) {
  let t = 1000;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const sockets: FakeSocket[] = [];
  const deps: NetDeps = {
    socket: (u) => {
      const s = new FakeSocket(u);
      sockets.push(s);
      return s;
    },
    now: () => t,
    setTimeout: (fn, ms) => (timers.set(++id, { at: t + ms, fn }), id),
    clearTimeout: (h) => void timers.delete(h as number),
    readLocal: local,
  };
  const run = (ms: number) => {
    const end = t + ms;
    for (;;) {
      let next: [number, { at: number; fn: () => void }] | null = null;
      for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
      if (!next) break;
      timers.delete(next[0]);
      t = next[1].at;
      next[1].fn();
    }
    t = end;
  };
  return { deps, sockets, run, setNow: (v: number) => (t = v), now: () => t, timers };
}

const welcome = (o: Partial<Extract<ServerMsg, { t: 'welcome' }>> = {}): ServerMsg => ({
  t: 'welcome', v: PROTOCOL_VERSION, worldSize: WORLD_SIZE, slot: 1, me: { slot: 1, name: 'Zé', faction: 'pirata', berth: 0 }, now: 50_000, epoch: 20_000, players: [{ slot: 0, name: 'Ana', faction: 'pirata', berth: 0 }],
  world: { edits: [], fine: [] }, ...o,
});

describe('endereço do servidor', () => {
  it('mesmo endereço da página, ws ou wss; arquivo local não conecta', () => {
    expect(serverUrl({ protocol: 'https:', host: 'mar.app' })).toBe('wss://mar.app/ws');
    expect(serverUrl({ protocol: 'http:', host: 'localhost:5300' }, undefined, 'a-1')).toBe('ws://localhost:5300/ws?room=a-1');
    expect(serverUrl({ protocol: 'file:', host: '' })).toBeNull();
    expect(serverUrl({ protocol: 'file:', host: '' }, 'https://x.up.railway.app/')).toBe('wss://x.up.railway.app/ws');
  });
});

describe('NetClient', () => {
  it('lado cheio: guarda as contagens, para e não reconecta sozinho; o welcome traz a vaga e o lado', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Duda', 'marinha');
    let calls = 0;
    c.subscribe(() => calls++);
    c.start();
    f.sockets[0].open();
    expect(f.sockets[0].json()[0]).toMatchObject({ t: 'hello', faction: 'marinha' });
    f.sockets[0].recv({ t: 'error', code: 'faction_full', msg: 'lado cheio', counts: { pirata: 1, marinha: 3 } });
    expect(c.rejected).toEqual({ code: 'faction_full', counts: { pirata: 1, marinha: 3 } });
    expect(c.status).toBe('off');
    expect(calls).toBeGreaterThan(0);
    f.run(60_000);
    expect(f.sockets).toHaveLength(1);
    // Tentando de novo (outro lado): limpa a recusa e entra
    c.faction = 'pirata';
    c.start();
    expect(c.rejected).toBeNull();
    f.sockets[1].open();
    f.sockets[1].recv(welcome({ me: { slot: 1, name: 'Duda', faction: 'pirata', berth: 4 } }));
    expect(c.berth).toBe(4);
    expect(c.counts()).toEqual({ pirata: 2, marinha: 0 });
    expect(c.remotePlayers()[0].faction).toBe('pirata');
  });

  it('apresenta-se com o nome, entra e manda o estado ~12 vezes por segundo', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    expect(c.status).toBe('connecting');
    const ws = f.sockets[0];
    ws.open();
    expect(ws.json()[0]).toEqual({ t: 'hello', v: PROTOCOL_VERSION, w: WORLD_SIZE, name: 'Zé', faction: 'pirata' });
    ws.recv(welcome());
    expect(c.status).toBe('online');
    expect(c.players.map((p) => p.name)).toEqual(['Ana', 'Zé']);
    const before = ws.sent.filter((d) => typeof d !== 'string').length;
    f.run(1000);
    const n = ws.sent.filter((d) => typeof d !== 'string').length - before;
    expect(n).toBeGreaterThanOrEqual(Math.floor(1000 / SEND_MS) - 1);
    expect(decodeState(ws.sent.find((d): d is Uint8Array => typeof d !== 'string')!)).not.toBeNull();
  });

  it('com holdUntilPlaced, o próprio estado só vai depois de o navio ir para a vaga, a cada entrada', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.holdUntilPlaced = true;
    c.start();
    const ws = f.sockets[0];
    ws.open();
    ws.recv(welcome());
    const bin = () => ws.sent.filter((d) => typeof d !== 'string').length;
    f.run(1000);
    expect(bin()).toBe(0);
    c.markPlaced();
    f.run(1000);
    expect(bin()).toBeGreaterThan(0);
    // Nova entrada (welcome de novo): espera outra vez
    ws.recv(welcome());
    const n = bin();
    f.run(1000);
    expect(bin()).toBe(n);
  });

  it('terreno: guarda o mundo da sala, junta o que chega e o que manda; cada entrada é uma sessão nova', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    const got: unknown[] = [];
    c.onTerrain = (coarse, fine, from) => got.push({ coarse, fine, from });
    c.start();
    f.sockets[0].open();
    expect(c.sendTerrain([[1, -1, 0, 0]], [])).toBe(false);
    f.sockets[0].recv(welcome({ world: { edits: [[1, -1, 0, 0]], fine: [[7, -0.5, 1, 0]] } }));
    expect(c.session).toBe(1);
    expect(c.worldSnapshot()).toEqual({ edits: [[1, -1, 0, 0]], fine: [[7, -0.5, 1, 0]] });
    f.sockets[0].recv({ t: 'terrain', from: 0, coarse: [[1, -2, 0, 0]], fine: [] });
    expect(got).toEqual([{ coarse: [[1, -2, 0, 0]], fine: [], from: 0 }]);
    expect(c.sendTerrain([], [[8, 0.3, 0.5, 0]])).toBe(true);
    expect(f.sockets[0].json().at(-1)).toEqual({ t: 'terrain', coarse: [], fine: [[8, 0.3, 0.5, 0]] });
    expect(c.worldSnapshot()).toEqual({ edits: [[1, -2, 0, 0]], fine: [[7, -0.5, 1, 0], [8, 0.3, 0.5, 0]] });
    // Reconectou: o mundo vem de novo da sala, inteiro
    f.sockets[0].close(1006);
    f.run(1000);
    f.sockets[1].open();
    f.sockets[1].recv(welcome({ world: { edits: [], fine: [[9, -1, 0, 0]] } }));
    expect(c.session).toBe(2);
    expect(c.worldSnapshot()).toEqual({ edits: [], fine: [[9, -1, 0, 0]] });
  });

  it('efeitos: manda arredondado e repassa os dos outros', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    const got: unknown[] = [];
    c.onFx = (k, x, y, z, from) => got.push([k, x, y, z, from]);
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome());
    c.sendFx('boom', 1.23456, 2, -3.0001);
    expect(f.sockets[0].json().at(-1)).toEqual({ t: 'fx', k: 'boom', x: 1.23, y: 2, z: -3 });
    f.sockets[0].recv({ t: 'fx', from: 0, k: 'pick', x: 1, y: 2, z: 3 });
    expect(got).toEqual([['pick', 1, 2, 3, 0]]);
  });

  it('reparo e encalhe: manda os pedidos e guarda o estado do casco e do velame que a sala devolve', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    expect(c.sendRepair()).toBe(false);
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome());
    expect(c.sendRepair()).toBe(true);
    expect(f.sockets[0].json().at(-1)).toEqual({ t: 'repair' });
    expect(c.sendGround(4.567)).toBe(true);
    expect(f.sockets[0].json().at(-1)).toEqual({ t: 'ground', impact: 4.57 });
    f.sockets[0].recv({ t: 'cond', slot: 1, hp: 77, rig: 60 });
    expect(c.hpOf()).toBe(77);
    expect(c.rigOf()).toBe(60);
  });

  it('nadadores: avisa quando alguém fora de navio leva bala, morre e renasce', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    const ev: unknown[] = [];
    c.onPersonHit = (slot, hp, by) => ev.push(['phit', slot, hp, by]);
    c.onPersonRevive = (slot) => ev.push(['previve', slot]);
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome());
    f.sockets[0].recv({ t: 'phit', slot: 1, by: 0, hp: 50, x: 1, y: 2, z: 3 });
    expect(c.bodyOfSlot(1)).toBe(50);
    f.sockets[0].recv({ t: 'previve', slot: 1 });
    expect(c.bodyOfSlot(1)).toBe(100);
    expect(ev).toEqual([['phit', 1, 50, 0], ['previve', 1]]);
  });

  it('identidade: apresenta o token guardado, guarda o novo que a sala emite e mostra nome em uso', () => {
    const f = fakeDeps();
    let stored: string | null = 'abc.def';
    f.deps.token = { get: () => stored, set: (t) => void (stored = t) };
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    f.sockets[0].open();
    expect(f.sockets[0].json()[0]).toMatchObject({ t: 'hello', token: 'abc.def' });
    f.sockets[0].recv(welcome({ token: 'novo.token' }));
    expect(stored).toBe('novo.token');
    const g = fakeDeps();
    const d = new NetClient('ws://x/ws', g.deps, 'Zé');
    d.start();
    g.sockets[0].open();
    expect(g.sockets[0].json()[0].token).toBeUndefined();
    g.sockets[0].recv({ t: 'error', code: 'name_taken', msg: 'x' });
    expect(d.rejected).toMatchObject({ code: 'name_taken' });
  });

  it('clima: guarda o que a sala decidiu (ao entrar e a cada troca)', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    f.sockets[0].open();
    const w1 = { i: 3, name: 'Vento forte', speed: 14, dir: 90, gust: 0.7, wave: 1.7, chop: 0.9 };
    f.sockets[0].recv(welcome({ weather: w1 }));
    expect(c.weather).toEqual(w1);
    f.sockets[0].recv({ t: 'weather', ...w1, i: 4, name: 'Tempestade', speed: 20 });
    expect(c.weather).toMatchObject({ i: 4, name: 'Tempestade', speed: 20 });
  });

  it('tripulante: manda a ordem e entrega a que chega do tripulante', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    const got: unknown[] = [];
    c.onCrewCmd = (from, cmd) => got.push([from, cmd]);
    expect(c.sendCrewCmd({ k: 'anchor', v: 1 })).toBe(false);
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome());
    expect(c.sendCrewCmd({ k: 'fire', side: 1 })).toBe(true);
    expect(f.sockets[0].json().at(-1)).toEqual({ t: 'crewcmd', k: 'fire', side: 1 });
    f.sockets[0].recv({ t: 'crewcmd', from: 0, k: 'helm', v: -0.6 });
    expect(got).toEqual([[0, { k: 'helm', v: -0.6 }]]);
  });

  it('vida do próprio corpo: cai com o acerto, volta com o tempo e ao renascer', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome());
    expect(c.bodyOf()).toBe(100);
    f.sockets[0].recv({ t: 'phit', slot: 0, by: 1, hp: 40, x: 0, y: 0, z: 0 }); // de outro
    expect(c.bodyOf()).toBe(100);
    expect(c.bodyOfSlot(0)).toBe(40); // o outro fica ferido e também se cura
    f.run(10_100);
    expect(c.bodyOfSlot(0)).toBe(100);
    f.sockets[0].recv({ t: 'phit', slot: 1, by: 0, hp: 40, x: 0, y: 0, z: 0 }); // o próprio (vaga 1)
    expect(c.bodyOf()).toBe(40);
    f.run(10_100);
    expect(c.bodyOf()).toBe(100);
    f.sockets[0].recv({ t: 'phit', slot: 1, by: 0, hp: 0, x: 0, y: 0, z: 0 });
    f.run(20_000);
    expect(c.bodyOf()).toBe(0); // morto não cura sozinho
    f.sockets[0].recv({ t: 'previve', slot: 1 });
    expect(c.bodyOf()).toBe(100);
  });

  it('placar: guarda as linhas de cada vaga e os totais dos lados que a sala manda', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome());
    f.sockets[0].recv({ t: 'score', rows: [[0, 2, 1, 0], [1, 0, 0, 3]], f: { pirata: [2, 1, 0], marinha: [0, 0, 3] } });
    expect(c.scoreRows.get(0)).toEqual([2, 1, 0]);
    expect(c.scoreRows.get(1)).toEqual([0, 0, 3]);
    expect(c.scoreSides.pirata).toEqual([2, 1, 0]);
    f.sockets[0].recv({ t: 'score', rows: [[1, 0, 0, 3]], f: { pirata: [2, 1, 0], marinha: [0, 0, 3] } });
    expect(c.scoreRows.has(0)).toBe(false);
  });

  it('combate: manda a bala com a hora do servidor, guarda a vida de cada um e avisa acertos e renascer', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    const ev: unknown[] = [];
    c.onShot = (s, from) => ev.push(['shot', from, s.vx]);
    c.onHit = (slot, hp) => ev.push(['hit', slot, hp]);
    c.onRevive = (slot) => ev.push(['revive', slot]);
    c.start();
    f.sockets[0].open();
    f.sockets[0].recv(welcome({ players: [{ slot: 0, name: 'Ana', faction: 'pirata', berth: 0, hp: 50 }] }));
    expect(c.hpOf(0)).toBe(50);
    expect(c.hpOf()).toBe(100);
    expect(c.players).toEqual([{ slot: 0, name: 'Ana', faction: 'pirata', berth: 0 }, { slot: 1, name: 'Zé', faction: 'pirata', berth: 0 }]);
    expect(c.sendShot(1.23456, 2, 3, 20, 5, 0, 0, 1, 0)).toBe(true);
    const m = f.sockets[0].json().at(-1);
    expect(m).toMatchObject({ t: 'shot', x: 1.235, vx: 20, am: 0, wx: 1 });
    expect(typeof m.at).toBe('number');
    f.sockets[0].recv({ t: 'shot', from: 0, x: 0, y: 0, z: 0, vx: -20, vy: 4, vz: 0, am: 0, wx: 0, wz: 0, at: 1 });
    f.sockets[0].recv({ t: 'hit', slot: 1, by: 0, hp: 0, rig: 40, x: 0, y: 1, z: 0 });
    expect(c.hpOf()).toBe(0);
    expect(c.rigOf()).toBe(40);
    // Afundado não atira
    expect(c.sendShot(0, 0, 0, 1, 1, 1, 0, 0, 0)).toBe(false);
    f.sockets[0].recv({ t: 'revive', slot: 1, hp: 100, rig: 100 });
    expect(c.hpOf()).toBe(100);
    expect(c.rigOf()).toBe(100);
    expect(ev).toEqual([['shot', 0, -20], ['hit', 1, 0], ['revive', 1]]);
  });

  it('relógio: mediana das amostras de ping/pong; tempo do mar a partir do epoch', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    const ws = f.sockets[0];
    ws.open();
    ws.recv(welcome({ now: 50_000, epoch: 20_000 }));
    // Servidor está 100_000 ms à frente da hora local; ida e volta de 40 ms, com um pico
    const answer = (rtt: number, skew = 0) => {
      const ping = ws.json().filter((m) => m.t === 'ping').at(-1);
      f.run(rtt);
      ws.recv({ t: 'pong', c: ping.c, s: ping.c + (f.now() - ping.c) / 2 + 100_000 + skew });
    };
    answer(40);
    f.run(300);
    answer(40);
    f.run(300);
    answer(900, 400);
    expect(c.serverNow()! - f.now()).toBeCloseTo(100_000, 0);
    expect(c.seaTime()).toBeCloseTo((f.now() + 100_000 - 20_000) / 1000, 3);
  });

  it('reconecta com espera crescente e volta ao normal depois de entrar', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    f.sockets[0].close(1006);
    expect(c.status).toBe('connecting');
    f.run(999);
    expect(f.sockets.length).toBe(1);
    f.run(1);
    expect(f.sockets.length).toBe(2);
    f.sockets[1].close(1006);
    f.run(1999);
    expect(f.sockets.length).toBe(2);
    f.run(1);
    expect(f.sockets.length).toBe(3);
    f.sockets[2].open();
    f.sockets[2].recv(welcome());
    expect(c.retries).toBe(0);
    f.sockets[2].close(1006);
    expect(c.seaTime()).toBeNull();
    f.run(1000);
    expect(f.sockets.length).toBe(4);
    c.stop();
    f.run(60_000);
    expect(f.sockets.length).toBe(4);
    expect(c.status).toBe('off');
  });

  it('guarda os estados dos outros, ignora o próprio e esquece quem sai', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    const ws = f.sockets[0];
    ws.open();
    f.setNow(0);
    ws.recv(welcome({ now: 10_000 }));
    ws.recv(encodeStates(9_800, [{ slot: 0, s: state({ sx: 0 }) }, { slot: 1, s: state({ sx: 99 }) }]));
    ws.recv(encodeStates(9_900, [{ slot: 0, s: state({ sx: 10 }) }]));
    // Agora 10_000 no servidor; 120 ms atrás = 9_880: 80% do caminho
    const r = c.remotePlayers();
    expect(r).toHaveLength(1);
    expect(r[0].name).toBe('Ana');
    expect(r[0].s!.sx).toBeCloseTo(8, 3);
    ws.recv({ t: 'join', p: { slot: 2, name: 'Bia', faction: 'pirata', berth: 0 } });
    expect(c.remotePlayers().map((p) => p.name)).toEqual(['Ana', 'Bia']);
    expect(c.remotePlayers()[1].s).toBeNull();
    ws.recv({ t: 'leave', slot: 0 });
    expect(c.remotePlayers().map((p) => p.name)).toEqual(['Bia']);
  });
});

describe('remotePlayers sem alocação por quadro', () => {
  it('devolve a mesma lista e os mesmos objetos a cada chamada, com os valores atualizados', () => {
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    const ws = f.sockets[0];
    ws.open();
    f.setNow(0);
    ws.recv(welcome({ now: 10_000 }));
    ws.recv(encodeStates(9_800, [{ slot: 0, s: state({ sx: 0 }) }]));
    ws.recv(encodeStates(9_900, [{ slot: 0, s: state({ sx: 10 }) }]));
    const a = c.remotePlayers();
    const p0 = a[0];
    const s0 = p0.s;
    expect(s0!.sx).toBeCloseTo(8, 3);
    ws.recv(encodeStates(10_000, [{ slot: 0, s: state({ sx: 20 }) }]));
    f.setNow(100);
    const b = c.remotePlayers();
    expect(b).toBe(a);
    expect(b[0]).toBe(p0);
    expect(b[0].s).toBe(s0);
    expect(b[0].s!.sx).toBeGreaterThan(8);
    // quem sai some da lista; quem chega entra com objeto próprio
    ws.recv({ t: 'leave', slot: 0 });
    expect(c.remotePlayers()).toHaveLength(0);
    ws.recv({ t: 'join', p: { slot: 2, name: 'Bia', faction: 'marinha', berth: 0 } });
    const d = c.remotePlayers();
    expect(d).toHaveLength(1);
    expect(d[0].name).toBe('Bia');
    expect(d[0].faction).toBe('marinha');
    expect(d[0].s).toBeNull();
  });

  it('sampleAt escreve no objeto dado (sem criar outro) e dá o mesmo resultado', () => {
    const buf = [
      { t: 0, s: state({ sx: 0, hd: 0.2, v: 5 }) },
      { t: 100, s: state({ sx: 10, hd: 0.4, v: 5 }) },
    ];
    const out = state({});
    for (const t of [-5, 50, 100, 400]) {
      const ref = sampleAt(buf, t);
      expect(sampleAt(buf, t, out)).toBe(out);
      expect(out).toEqual(ref);
    }
    // o último estado do buffer não é alterado ao extrapolar
    const last = { t: 0, s: state({ hd: 0, v: 10 }) };
    sampleAt([last], 100, out);
    expect(last.s.sz).toBe(0);
  });
});

describe('suavização', () => {
  const buf = [
    { t: 0, s: state({ sx: 0, hd: Math.PI - 0.1, v: 5 }) },
    { t: 100, s: state({ sx: 10, hd: -Math.PI + 0.1, v: 5 }) },
  ];
  it('interpola posição e ângulo pelo lado mais curto', () => {
    const s = sampleAt(buf, 50);
    expect(s.sx).toBeCloseTo(5);
    expect(Math.abs(Math.atan2(Math.sin(s.hd), Math.cos(s.hd)))).toBeCloseTo(Math.PI, 3);
  });
  it('depois do último, segue pela velocidade (com teto)', () => {
    const s = sampleAt([{ t: 0, s: state({ hd: 0, v: 10 }) }], 100);
    expect(s.sz).toBeCloseTo(1);
    expect(sampleAt([{ t: 0, s: state({ hd: 0, v: 10 }) }], 10_000).sz).toBeCloseTo(2.5);
  });
  it('troca de modo não mistura coordenadas', () => {
    const b = [
      { t: 0, s: state({ mode: MODE.ship, aboard: 0, px: 1 }) },
      { t: 100, s: state({ mode: MODE.swim, aboard: NOT_ABOARD, px: 500 }) },
    ];
    expect(sampleAt(b, 30).px).toBe(1);
    expect(sampleAt(b, 70).px).toBe(500);
  });
});

describe('estado local', () => {
  it('a bordo: vaga própria e coordenadas do navio; nadando: no mundo', () => {
    shipState.px = 12;
    shipState.pz = -4;
    fpvView.x = 0.5;
    fpvView.z = 1.5;
    playerState.wx = 300;
    playerState.wz = 400;
    playerState.m = 'ship';
    let s = readLocalState(3);
    expect(s).toMatchObject({ sx: 12, sz: -4, mode: MODE.ship, aboard: 3, px: 0.5, pz: 1.5 });
    playerState.m = 'climb';
    expect(readLocalState(3)).toMatchObject({ mode: MODE.climb, aboard: 3 });
    playerState.m = 'swim';
    playerState.wet = true;
    playerState.onLand = false;
    s = readLocalState(3);
    expect(s).toMatchObject({ mode: MODE.swim, aboard: NOT_ABOARD, px: 300, pz: 400 });
    // Em terra firme (ou vadeando), com os pés no chão; no ar, pulando ou caindo
    playerState.onLand = true;
    expect(readLocalState(3).mode).toBe(MODE.swim | LAND_BIT);
    playerState.onLand = false;
    playerState.wet = false;
    expect(readLocalState(3).mode).toBe(MODE.swim | AIR_BIT);
    playerState.m = 'ship';
    playerState.air = true;
    expect(readLocalState(3).mode).toBe(MODE.ship | AIR_BIT);
    playerState.air = false;
    playerState.onLand = true;
    // `onLand` esquecido de uma caminhada em terra não vale a bordo
    expect(readLocalState(3).mode).toBe(MODE.ship);
    playerState.onLand = false;
  });
});

describe('sala + clientes (em memória)', () => {
  it('dois jogadores se veem: entrada, estados e saída', async () => {
    let t = 1_000_000;
    const sockets = new Map<string, FakeSocket>();
    const host: RoomHost = {
      send: (c, d) => sockets.get(c)?.recv(d),
      close: (c, code) => sockets.get(c)?.close(code),
      now: () => t,
    };
    const hub = new Hub(host, (n) => roomStorage(memoryKv(), n));
    let n = 0;
    const mk = (name: string, local: NetState, faction: 'pirata' | 'marinha' = 'pirata') => {
      const f = fakeDeps(() => ({ ...local }));
      f.deps.socket = (u) => {
        const id = `c${++n}`;
        const s = new FakeSocket(u);
        const send = s.send.bind(s);
        s.send = (d) => {
          send(d);
          hub.message(id, d);
        };
        const close = s.close.bind(s);
        s.close = (code) => {
          close(code);
          sockets.delete(id);
          hub.closed(id);
        };
        sockets.set(id, s);
        hub.open('publico', id);
        queueMicrotask(() => s.open());
        return s;
      };
      const c = new NetClient('ws://x/ws', f.deps, name, faction);
      c.start();
      return { c, f };
    };
    const a = mk('Ana', state({ sx: 1, aboard: 0 }));
    await new Promise((r) => setTimeout(r, 0));
    const b = mk('Bia', state({ sx: 50, aboard: 0 }));
    await new Promise((r) => setTimeout(r, 0));
    expect(a.c.status).toBe('online');
    expect(b.c.status).toBe('online');
    expect(a.c.players.map((p) => p.name)).toEqual(['Ana', 'Bia']);
    expect(a.c.epoch).toBe(b.c.epoch);
    // Estados vão a cada ~83 ms; a sala repassa a cada tique
    for (let i = 0; i < 5; i++) {
      t += 100;
      a.f.run(100);
      b.f.run(100);
      hub.tick();
    }
    const seen = a.c.remotePlayers(0);
    expect(seen).toHaveLength(1);
    expect(seen[0].name).toBe('Bia');
    expect(seen[0].s?.sx).toBeCloseTo(50, 3);
    b.c.stop();
    expect(a.c.players.map((p) => p.name)).toEqual(['Ana']);
  });

  it('terreno: o que um cava chega ao outro e fica na sala para quem entra depois', async () => {
    let t = 1_000_000;
    const sockets = new Map<string, FakeSocket>();
    const host: RoomHost = { send: (c, d) => sockets.get(c)?.recv(d), close: (c, code) => sockets.get(c)?.close(code), now: () => t };
    const hub = new Hub(host, (n) => roomStorage(memoryKv(), n));
    let n = 0;
    const mk = (name: string, local: NetState, faction: 'pirata' | 'marinha' = 'pirata') => {
      const f = fakeDeps(() => ({ ...local }));
      f.deps.socket = (u) => {
        const id = `c${++n}`;
        const s = new FakeSocket(u);
        const send = s.send.bind(s);
        s.send = (d) => {
          send(d);
          hub.message(id, d);
        };
        sockets.set(id, s);
        hub.open('publico', id);
        queueMicrotask(() => s.open());
        return s;
      };
      const c = new NetClient('ws://x/ws', f.deps, name, faction);
      c.start();
      return { c, f };
    };
    const a = mk('Ana', state({ sx: 0, sz: 0, aboard: 0 }));
    await new Promise((r) => setTimeout(r, 0));
    const b = mk('Bia', state({ sx: 50, aboard: 0 }));
    await new Promise((r) => setTimeout(r, 0));
    const got: unknown[] = [];
    b.c.onTerrain = (coarse, fine, from) => got.push({ coarse, fine, from });
    // A sala só aceita terreno de quem já mandou o estado (para conferir o alcance)
    t += 100;
    a.f.run(100);
    const cell = cellKey(4, 4);
    expect(a.c.sendTerrain([], [[cell, -0.25, 0.8, 0]])).toBe(true);
    expect(got).toEqual([{ coarse: [], fine: [[cell, -0.25, 0.8, 0]], from: 0 }]);
    expect(b.c.worldSnapshot().fine).toEqual([[cell, -0.25, 0.8, 0]]);
    // Terceiro pirata seria recusado (lado com 2 a mais): Caio entra na Marinha
    const c = mk('Caio', state({ sx: 90, aboard: 0 }), 'marinha');
    await new Promise((r) => setTimeout(r, 0));
    expect(c.c.worldSnapshot().fine).toEqual([[cell, -0.25, 0.8, 0]]);
  });
});

describe('NetClient: contadores do painel de desempenho', () => {
  it('conta mensagens, bytes e tempo por tipo (estados binários e JSON) e os jogadores remotos', async () => {
    const { netStats, takeWindow } = await import('../src/debug/offLoop');
    takeWindow();
    const f = fakeDeps();
    const c = new NetClient('ws://x/ws', f.deps, 'Zé');
    c.start();
    const ws = f.sockets[0];
    ws.open();
    ws.recv(welcome({ players: [{ slot: 0, name: 'Ana', faction: 'pirata', berth: 0 }, { slot: 2, name: 'Bia', faction: 'pirata', berth: 0 }] }));
    expect(netStats.remote).toBe(2);
    ws.recv(encodeStates(60_000, [{ slot: 0, s: state() }]));
    ws.recv({ t: 'fx', k: 'boom', x: 0, y: 0, z: 0, from: 0 });
    f.run(500);
    const w = takeWindow();
    expect(w.msgIn).toBe(3);
    expect(w.kinds.welcome.n).toBe(1);
    expect(w.kinds.states.n).toBe(1);
    expect(w.kinds.states.bytes).toBeGreaterThan(0);
    expect(w.kinds.fx.n).toBe(1);
    expect(w.msgOut).toBe(ws.sent.length);
    expect(w.bytesOut).toBeGreaterThan(0);
    c.stop();
    expect(netStats.remote).toBe(0);
  });
});
