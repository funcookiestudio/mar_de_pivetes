import { describe, expect, it } from 'vitest';
import {
  cellIndex,
  cellKey,
  decodeState,
  decodeStates,
  encodeState,
  encodeStates,
  FX_REACH,
  INTEREST_RADIUS,
  MAX_PLAYERS,
  MODE,
  NOT_ABOARD,
  PROTOCOL_VERSION,
  RESPAWN_BIT,
  type NetState,
  type ServerMsg,
} from '../src/net/protocol';
import { CLOSE, HELLO_TIMEOUT, MAX_STRIKES, Room, SAVE_EVERY, type RoomHost, type RoomStorage } from '../server/core/room';

const state = (o: Partial<NetState> = {}): NetState => ({
  sx: 10, sz: 20, sy: 0.4, hd: 1.2, v: 3.5, heel: -0.1, pitch: 0.05, sail: 0.8, helm: -0.5, anchor: 0,
  mode: MODE.ship, aboard: 0, px: 0.5, py: 1.2, pz: -2, yaw: 2.5, ...o,
});

/** Hospedeiro de mentira: relógio manual e o que foi mandado a cada conexão. */
function fakeHost() {
  const sent = new Map<string, (string | Uint8Array)[]>();
  const closed = new Map<string, number>();
  let t = 1_000_000;
  const host: RoomHost = {
    send: (c, d) => {
      if (!sent.has(c)) sent.set(c, []);
      sent.get(c)!.push(d);
    },
    close: (c, code) => closed.set(c, code),
    now: () => t,
  };
  const json = (c: string) => (sent.get(c) ?? []).filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as ServerMsg);
  const bins = (c: string) => (sent.get(c) ?? []).filter((d): d is Uint8Array => typeof d !== 'string').map((d) => decodeStates(d)!);
  return { host, sent, closed, json, bins, advance: (ms: number) => (t += ms), clear: () => sent.clear() };
}

function memStorage(): RoomStorage & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(k: string) => structuredClone(data.get(k)) as T | undefined,
    put: async (k, v) => void data.set(k, structuredClone(v)),
  };
}

async function setup() {
  const h = fakeHost();
  const st = memStorage();
  const room = new Room(h.host, st);
  await room.load();
  // Lados alternados (Pirata, Marinha, ...): a sala recusa o lado com 2 a mais que o outro
  let n = 0;
  const join = (c: string, name = c, faction: string = n++ % 2 ? 'marinha' : 'pirata') => {
    room.open(c);
    room.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name, faction }));
  };
  return { ...h, st, room, join };
}

describe('net/protocol', () => {
  it('o estado vai e volta em 36 bytes, com perda pequena', () => {
    const s = state({ hd: -3.0, yaw: 7 });
    const b = encodeState(s);
    expect(b.length).toBe(36);
    const r = decodeState(b)!;
    expect(r.sx).toBeCloseTo(s.sx, 4);
    expect(r.hd).toBeCloseTo(-3.0, 3);
    expect(r.yaw).toBeCloseTo(7 - 2 * Math.PI, 3); // ângulo volta para −π..π
    expect(r.sail).toBeCloseTo(0.8, 2);
    expect(r.helm).toBeCloseTo(-0.5, 2);
    expect(r.py).toBeCloseTo(1.2, 2);
  });

  it('recusa pacote de tamanho errado ou com posição inválida', () => {
    expect(decodeState(encodeState(state()).slice(0, 20))).toBeNull();
    expect(decodeState(encodeState(state({ sx: NaN })))).toBeNull();
    expect(decodeState(encodeState(state({ px: 1e9 })))).toBeNull();
  });

  it('pacote de estados com hora e vagas', () => {
    const r = decodeStates(encodeStates(123456.5, [{ slot: 3, s: state() }, { slot: 7, s: state({ sx: -5 }) }]))!;
    expect(r.now).toBe(123456.5);
    expect(r.list.map((e) => e.slot)).toEqual([3, 7]);
    expect(r.list[1].s.sx).toBeCloseTo(-5);
  });

  it('chave de célula de terreno vai e volta (a mesma do jogo)', () => {
    for (const [i, j] of [[0, 0], [-15, 40], [1234, -987]]) expect(cellIndex(cellKey(i, j))).toEqual([i, j]);
  });
});

describe('server/core: sala', () => {
  it('quem entra recebe boas-vindas com vaga, relógio do mar e quem já está; os outros são avisados', async () => {
    const r = await setup();
    r.join('a', 'Ana');
    r.join('b', 'Bia');
    const wa = r.json('a')[0];
    const wb = r.json('b')[0];
    expect(wa).toMatchObject({ t: 'welcome', slot: 0, players: [] });
    expect(wb).toMatchObject({ t: 'welcome', slot: 1, players: [{ slot: 0, name: 'Ana' }] });
    if (wa.t === 'welcome' && wb.t === 'welcome') expect(wa.epoch).toBe(wb.epoch);
    expect(r.json('a')).toContainEqual({ t: 'join', p: { slot: 1, name: 'Bia', faction: 'marinha', berth: 0 } });
    expect(r.room.playerCount).toBe(2);
  });

  it('cabem 16; o 17º recebe "sala cheia" e cai; ao sair, a vaga volta', async () => {
    const r = await setup();
    for (let i = 0; i < MAX_PLAYERS; i++) r.join('p' + i);
    r.join('extra');
    expect(r.json('extra')[0]).toMatchObject({ t: 'error', code: 'full' });
    expect(r.closed.get('extra')).toBe(CLOSE.full);
    expect(r.room.playerCount).toBe(MAX_PLAYERS);
    r.room.closed('p5');
    expect(r.json('p0')).toContainEqual({ t: 'leave', slot: 5 });
    r.join('novo');
    expect(r.json('novo')[0]).toMatchObject({ t: 'welcome', slot: 5 });
  });

  it('versão diferente cai; mensagem antes de se apresentar cai; nome é limpo', async () => {
    const r = await setup();
    r.room.open('v');
    r.room.message('v', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION + 1, name: 'x' }));
    expect(r.closed.get('v')).toBe(CLOSE.version);
    r.room.open('s');
    r.room.message('s', encodeState(state()));
    expect(r.closed.get('s')).toBe(CLOSE.bad);
    r.join('n', '  Capitão\u0000Gancho   que tem um nome comprido demais  ');
    const w = r.json('n')[0];
    expect(w.t === 'welcome' && r.room.playerCount).toBe(1);
    // Até 14 caracteres, espaços do meio juntados, controle tirado (o mesmo limite da tela de início)
    expect(w.t === 'welcome' && w.me.name).toBe('CapitãoGancho');
    r.join('m', '   ');
    expect(r.json('n')).toContainEqual({ t: 'join', p: { slot: 1, name: 'Marinheiro', faction: 'marinha', berth: 0 } });
    r.join('o', '');
    expect(r.json('n')).toContainEqual({ t: 'join', p: { slot: 2, name: 'Pirata', faction: 'pirata', berth: 1 } });
    expect(JSON.stringify(r.json('m'))).not.toContain('\u0000');
  });

  it('sem apresentação em 10 s a conexão cai; JSON quebrado repetido também', async () => {
    const r = await setup();
    r.room.open('q');
    r.advance(HELLO_TIMEOUT + 1);
    r.room.tick();
    expect(r.closed.get('q')).toBe(CLOSE.timeout);
    r.join('j');
    for (let i = 0; i < MAX_STRIKES; i++) r.room.message('j', '{quebrado');
    expect(r.closed.get('j')).toBe(CLOSE.bad);
  });

  it('o estado de cada um vai aos outros por perto (não a ele mesmo, nem a quem está longe)', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    r.join('c');
    r.room.message('a', encodeState(state({ sx: 0, sz: 0 })));
    r.room.message('b', encodeState(state({ sx: 100, sz: 0, aboard: 1 })));
    r.room.message('c', encodeState(state({ sx: INTEREST_RADIUS + 200, sz: 0, aboard: 2 })));
    r.clear();
    r.room.tick();
    const slots = (c: string) => r.bins(c).flatMap((p) => p.list.map((e) => e.slot));
    expect(slots('a')).toEqual([1]);
    expect(slots('b')).toEqual([0]);
    expect(slots('c')).toEqual([]);
  });

  it('teleporte é recusado; renascer libera um salto', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    r.room.message('a', encodeState(state({ sx: 0, sz: 0 })));
    r.advance(100);
    r.room.message('a', encodeState(state({ sx: 300, sz: 0 }))); // 3 km/s
    r.clear();
    r.room.tick();
    expect(r.bins('b')[0].list[0].s.sx).toBeCloseTo(0);
    r.advance(100);
    r.room.message('a', encodeState(state({ sx: 300, sz: 0, mode: MODE.ship | RESPAWN_BIT })));
    r.clear();
    r.room.tick();
    const s = r.bins('b')[0].list[0].s;
    expect(s.sx).toBeCloseTo(300);
    expect(s.mode).toBe(MODE.ship); // o bit não é repassado
  });

  it('a bordo, o personagem fica no próprio navio (não dá para dizer que está no de outro)', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    r.room.message('b', encodeState(state({ aboard: 0 })));
    r.clear();
    r.room.tick();
    expect(r.bins('a')[0].list[0].s.aboard).toBe(1);
    r.room.message('b', encodeState(state({ aboard: NOT_ABOARD, mode: MODE.swim, px: 11, pz: 21 }))); // pulou n'água junto ao navio
    r.clear();
    r.room.tick();
    expect(r.bins('a')[0].list[0].s.aboard).toBe(NOT_ABOARD);
  });

  it('efeito de ferramenta: repassado aos outros se for perto de quem mandou; tipo inválido conta como erro', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    // Sem estado ainda: ignorado
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'boom', x: 0, y: 0, z: 0 }));
    expect(r.json('b').some((m) => m.t === 'fx')).toBe(false);
    r.room.message('a', encodeState(state({ sx: 0, sz: 0, aboard: NOT_ABOARD, mode: MODE.swim, px: 10, pz: 10 })));
    r.clear();
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'boom', x: 30, y: 2, z: 10 }));
    expect(r.json('b')).toEqual([{ t: 'fx', from: 0, k: 'boom', x: 30, y: 2, z: 10 }]);
    expect(r.json('a').some((m) => m.t === 'fx')).toBe(false);
    // Longe demais: some em silêncio
    r.clear();
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'dig', x: 10 + FX_REACH + 1, y: 0, z: 10 }));
    expect(r.json('b')).toEqual([]);
    expect(r.json('a')).toEqual([]);
    // Tipo desconhecido ou número inválido
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'nuke', x: 10, y: 0, z: 10 }));
    expect(r.json('a').at(-1)).toMatchObject({ t: 'error', code: 'bad' });
    r.room.message('a', JSON.stringify({ t: 'fx', k: 'dig', x: 'a', y: 0, z: 10 }));
    expect(r.json('a').at(-1)).toMatchObject({ t: 'error', code: 'bad' });
  });

  it('efeitos: no máximo 8 por segundo', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    r.room.message('a', encodeState(state({ sx: 0, sz: 0 })));
    r.clear();
    for (let i = 0; i < 20; i++) r.room.message('a', JSON.stringify({ t: 'fx', k: 'dig', x: 1, y: 0, z: 1 }));
    expect(r.json('b').filter((m) => m.t === 'fx').length).toBe(8);
  });

  it('terreno: perto do jogador é aplicado, repassado e salvo; longe é recusado; valores são presos', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    r.room.message('a', encodeState(state({ sx: 0, sz: 0, aboard: NOT_ABOARD, mode: MODE.swim, px: 10, pz: 10 })));
    r.clear();
    const near = cellKey(5, 5); // (10, 10) m na grade de 2 m
    r.room.message('a', JSON.stringify({ t: 'terrain', coarse: [[near, -99, 0.5, 3]], fine: [[cellKey(40, 40), -1, 1, 0]] }));
    const got = r.json('b').find((m) => m.t === 'terrain');
    expect(got).toEqual({ t: 'terrain', from: 0, coarse: [[near, -6, 0.5, 1]], fine: [[cellKey(40, 40), -1, 1, 0]] });
    expect(r.json('a').some((m) => m.t === 'terrain')).toBe(false);
    // longe do jogador
    r.room.message('a', JSON.stringify({ t: 'terrain', coarse: [[cellKey(500, 500), -1, 0, 0]], fine: [] }));
    expect(r.json('a').at(-1)).toMatchObject({ t: 'error', code: 'bad' });
    expect(r.room.world().edits).toEqual([[near, -6, 0.5, 1]]);
    // salvo depois de SAVE_EVERY e lido de volta por outra sala com o mesmo armazenamento
    r.advance(SAVE_EVERY);
    r.room.tick();
    await Promise.resolve();
    const again = new Room(fakeHost().host, r.st);
    await again.load();
    expect(again.world()).toEqual(r.room.world());
    // e quem entra depois recebe o mundo nas boas-vindas
    r.join('c');
    const w = r.json('c')[0];
    expect(w.t === 'welcome' && w.world.edits).toEqual([[near, -6, 0.5, 1]]);
  });

  it('o relógio do mar da sala é criado uma vez e mantido entre reinícios', async () => {
    const r = await setup();
    const first = r.st.data.get('epoch');
    r.advance(50_000);
    const again = new Room(r.host, r.st);
    await again.load();
    again.open('x');
    again.message('x', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'x' }));
    const w = r.json('x')[0];
    expect(w.t === 'welcome' && w.epoch).toBe(first);
  });

  it('ping devolve a hora do servidor', async () => {
    const r = await setup();
    r.join('a');
    r.room.message('a', JSON.stringify({ t: 'ping', c: 42 }));
    expect(r.json('a').at(-1)).toEqual({ t: 'pong', c: 42, s: r.host.now() });
  });

  it('limita o terreno por segundo', async () => {
    const r = await setup();
    r.join('a');
    r.join('b');
    r.room.message('a', encodeState(state({ aboard: NOT_ABOARD, mode: MODE.swim, px: 0, pz: 0 })));
    r.clear();
    for (let i = 0; i < 20; i++) r.room.message('a', JSON.stringify({ t: 'terrain', coarse: [[cellKey(i % 5, 0), -0.1, 0, 0]], fine: [] }));
    expect(r.json('b').filter((m) => m.t === 'terrain').length).toBe(8);
  });
});

describe('Room.restore (Durable Object acordando)', () => {
  it('volta com a mesma vaga e nome, sem avisar ninguém; vaga repetida fica sem apresentação', async () => {
    const r = await setup();
    r.room.restore('a', { slot: 3, name: 'Ana', faction: 'marinha', berth: 2 });
    r.room.restore('b', { slot: 3, name: 'Bia', faction: 'pirata', berth: 0 });
    expect(r.room.peerInfo('a')).toEqual({ slot: 3, name: 'Ana', faction: 'marinha', berth: 2 });
    expect(r.room.peerInfo('b')).toBeNull();
    expect(r.sent.size).toBe(0);
    r.join('c');
    expect(r.json('c')[0]).toMatchObject({ t: 'welcome', slot: 0, players: [{ slot: 3, name: 'Ana' }] });
  });
});

describe('server/core: lados (Pirata e Marinha)', () => {
  it('o lado com 2 a mais que o outro recusa com "faction_full" e as contagens; o outro lado entra', async () => {
    const r = await setup();
    r.join('a', 'Ana', 'pirata');
    r.join('b', 'Bia', 'pirata');
    r.join('c', 'Caio', 'pirata');
    expect(r.json('c')[0]).toEqual({ t: 'error', code: 'faction_full', msg: 'lado cheio', counts: { pirata: 2, marinha: 0 } });
    expect(r.closed.get('c')).toBe(CLOSE.factionFull);
    expect(r.room.playerCount).toBe(2);
    r.join('d', 'Duda', 'marinha');
    const w = r.json('d')[0];
    expect(w).toMatchObject({ t: 'welcome', slot: 2, me: { slot: 2, name: 'Duda', faction: 'marinha', berth: 0 } });
    expect(r.room.counts()).toEqual({ pirata: 2, marinha: 1 });
    // Agora o terceiro pirata cabe (2 contra 1)
    r.join('e', 'Edu', 'pirata');
    expect(r.json('e')[0]).toMatchObject({ t: 'welcome', me: { faction: 'pirata', berth: 2 } });
  });

  it('cada lado tem as próprias vagas do píer; a vaga de quem sai volta para o próximo do mesmo lado', async () => {
    const r = await setup();
    for (const [c, f] of [['p0', 'pirata'], ['m0', 'marinha'], ['p1', 'pirata'], ['m1', 'marinha']] as const) r.join(c, c, f);
    expect(r.room.peerInfo('p1')).toMatchObject({ faction: 'pirata', berth: 1 });
    expect(r.room.peerInfo('m1')).toMatchObject({ faction: 'marinha', berth: 1 });
    r.room.closed('p0');
    r.join('p2', 'p2', 'pirata');
    expect(r.room.peerInfo('p2')).toMatchObject({ berth: 0 });
  });

  it('com 16 na sala, um lado nunca passa de 9 (as vagas de cada píer)', async () => {
    const r = await setup();
    // Todos tentam a Marinha; quando ela fica cheia, vão para o lado Pirata
    for (let i = 0; i < 24 && r.room.playerCount < 16; i++) {
      r.join('x' + i, 'x' + i, 'marinha');
      if (!r.room.peerInfo('x' + i)) r.join('y' + i, 'y' + i, 'pirata');
    }
    const c = r.room.counts();
    expect(c.pirata + c.marinha).toBe(16);
    expect(Math.max(c.pirata, c.marinha)).toBeLessThanOrEqual(9);
    for (let i = 0; i < 24; i++) for (const id of ['x' + i, 'y' + i]) expect(r.room.peerInfo(id)?.berth ?? 0).toBeLessThan(9);
  });

  it('peek: quem ainda não entrou pergunta as contagens e continua vivo enquanto pergunta', async () => {
    const r = await setup();
    r.join('a', 'Ana', 'pirata');
    r.room.open('olho');
    r.room.message('olho', JSON.stringify({ t: 'peek' }));
    expect(r.json('olho')).toEqual([{ t: 'counts', counts: { pirata: 1, marinha: 0 }, max: MAX_PLAYERS }]);
    expect(r.room.playerCount).toBe(1);
    r.advance(HELLO_TIMEOUT - 1000);
    r.room.message('olho', JSON.stringify({ t: 'peek' }));
    r.advance(HELLO_TIMEOUT - 1000);
    r.room.tick();
    expect(r.closed.has('olho')).toBe(false);
    r.advance(2000);
    r.room.tick();
    expect(r.closed.get('olho')).toBe(CLOSE.timeout);
  });

  it('a vaga e o lado voltam depois da hibernação; lado estranho vira Pirata', async () => {
    const r = await setup();
    r.room.restore('a', { slot: 0, name: 'Ana', faction: 'xx' as never, berth: 99 });
    expect(r.room.peerInfo('a')).toEqual({ slot: 0, name: 'Ana', faction: 'pirata', berth: 0 });
  });
});
