import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BALLISTICS, BODY_HIT, insideBody, insideHull, stepBall, traceShot, HULL_HIT } from '../src/combat/cannon/ballisticsCore';
import { BAL, step } from '../src/combat/cannon/ballistics';
import { AMMO } from '../src/combat/cannon/ammo';
import { AMMO_CD } from '../src/combat/cannon/ballisticsCore';
import { sinkPose, SINK } from '../src/combat/sinking';
import {
  encodeState,
  AMMO_HULL_DAMAGE,
  AMMO_RIG_DAMAGE,
  BODY_DEAD_MS,
  BODY_HEAL_MS,
  BODY_HP,
  HULL_HP,
  MODE,
  NOT_ABOARD,
  PROTOCOL_VERSION,
  RESPAWN_BIT,
  RIG_MAX,
  RIG_MIN_FACTOR,
  rigFactor,
  parseCrewCmd,
  scorePoints,
  SHOT_DAMAGE,
  SINK_MS,
  type NetState,
  type ServerMsg,
  type Shot,
} from '../src/net/protocol';
import { RATE, Room, type RoomHost, type RoomStorage } from '../server/core/room';

/** Mar aberto longe das ilhas (o chão da sala barra tiros que cruzam o relevo; a origem é a Ilha do Kraken). */
const OX = 1000, OZ = 1000;
/** As ondas da sala chegam a 3,6 m: nestes testes navios e bala ficam acima da maior crista para só medir o resto. */
const SY = 4.0;
const state = (o: Partial<NetState> = {}): NetState => ({
  sx: OX, sz: OZ, sy: SY, hd: 0, v: 0, heel: 0, pitch: 0, sail: 0, helm: 0, anchor: 0,
  mode: MODE.ship, aboard: 0, px: 0, py: 0.4, pz: 0, yaw: 0, ...o,
});

describe('balística compartilhada (jogo e sala)', () => {
  it('o passo do jogo é o mesmo da sala', () => {
    const p = new THREE.Vector3(1, 2, 3), v = new THREE.Vector3(20, 5, -3), w = new THREE.Vector3(4, 0, -2);
    const q = { x: 1, y: 2, z: 3 }, u = { x: 20, y: 5, z: -3 };
    for (let i = 0; i < 200; i++) {
      step(p, v, 1.3, w);
      stepBall(q, u, 1.3, 4, 0, -2);
    }
    expect(q.x).toBeCloseTo(p.x, 9);
    expect(q.y).toBeCloseTo(p.y, 9);
    expect(u.z).toBeCloseTo(v.z, 9);
    expect(BAL.DT).toBe(BALLISTICS.DT);
  });

  it('o arrasto de cada munição na sala é o da tabela do jogo', () => {
    expect(AMMO_CD).toEqual(AMMO.map((a) => a.cd));
  });

  it('casco: cápsula ao longo do rumo, com faixa de altura', () => {
    expect(insideHull(0, 1, 4, 0, 0, 0, 0)).toBe(true); // perto da proa
    expect(insideHull(4, 1, 0, 0, 0, 0, 0)).toBe(false); // ao lado, longe
    expect(insideHull(4, 1, 0, 0, 0, 0, Math.PI / 2)).toBe(true); // rumo para +X
    expect(insideHull(0, HULL_HIT.above + 0.5, 0, 0, 0, 0, 0)).toBe(false); // por cima
  });

  it('a bala acerta o navio no caminho e cai no mar sem ninguém', () => {
    const target = { id: 7, x: 30, y: 0.3, z: 0, hd: 0, v: 0 };
    const hit = traceShot({ x: 2, y: 1.5, z: 0 }, { x: 26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, [target]);
    expect(hit.id).toBe(7);
    expect(hit.t).toBeGreaterThan(0.9);
    expect(hit.t).toBeLessThan(1.4);
    const miss = traceShot({ x: 2, y: 1.5, z: 0 }, { x: 26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, []);
    expect(miss.id).toBe(-1);
    expect(miss.y).toBeLessThan(0);
  });

  it('o alvo anda durante o voo', () => {
    // Navio a 30 m, indo para +Z a 8 m/s: a bala mirada onde ele estava passa atrás dele
    const moving = { id: 1, x: 30, y: 0.3, z: 0, hd: 0, v: 8 };
    expect(traceShot({ x: 2, y: 1.5, z: 0 }, { x: 26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, [moving]).id).toBe(-1);
  });
});

describe('afundamento', () => {
  it('deita e desce até o fundo, sem passar do final', () => {
    expect(sinkPose(0)).toEqual({ dy: -0, roll: 0, pitch: 0 });
    const mid = sinkPose(SINK.time / 2), end = sinkPose(SINK.time * 3);
    expect(mid.dy).toBeLessThan(0);
    expect(mid.dy).toBeGreaterThan(-SINK.depth);
    expect(end.dy).toBeCloseTo(-SINK.depth);
    expect(end.roll).toBeCloseTo(SINK.roll);
  });
});

function setup() {
  const sent = new Map<string, (string | Uint8Array)[]>();
  let t = 5_000_000;
  const host: RoomHost = {
    send: (c, d) => {
      if (!sent.has(c)) sent.set(c, []);
      sent.get(c)!.push(d);
    },
    close: () => {},
    now: () => t,
  };
  const data = new Map<string, unknown>();
  const st: RoomStorage = { get: async <T>(k: string) => data.get(k) as T | undefined, put: async (k, v) => void data.set(k, v) };
  const room = new Room(host, st);
  const json = (c: string) => (sent.get(c) ?? []).filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as ServerMsg);
  const join = (c: string, s: NetState) => {
    room.open(c);
    room.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: c, faction: room.playerCount % 2 ? 'marinha' : 'pirata' }));
    room.message(c, encodeState(s));
  };
  const shot = (o: Partial<Shot> = {}): string =>
    JSON.stringify({ t: 'shot', x: OX + 2, y: SY + 1.2, z: OZ, vx: 26, vy: 5, vz: 0, am: 0, wx: 0, wz: 0, at: t, ...o });
  const advance = (ms: number) => {
    // Em passos do tique, como quem hospeda
    for (let k = 0; k < ms; k += 100) {
      t += 100;
      room.tick();
    }
  };
  return { room, json, join, shot, advance, sent, data, now: () => t };
}

describe('sala: combate', () => {
  it('a bala é repassada; o acerto chega quando ela chega e tira vida', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    r.room.message('a', r.shot());
    expect(r.json('b')).toContainEqual(expect.objectContaining({ t: 'shot', from: 0, vx: 26 }));
    expect(r.json('a').some((m) => m.t === 'shot')).toBe(false);
    r.advance(500);
    expect(r.room.hpOf(1)).toBe(HULL_HP);
    r.advance(1000);
    expect(r.room.hpOf(1)).toBe(HULL_HP - SHOT_DAMAGE);
    for (const c of ['a', 'b']) expect(r.json(c)).toContainEqual(expect.objectContaining({ t: 'hit', slot: 1, by: 0, hp: HULL_HP - SHOT_DAMAGE }));
    expect(r.room.hpOf(0)).toBe(HULL_HP);
  });

  it('o dano depende da munição: maciça no casco, corrente no velame, metralha um pouco de cada', async () => {
    const want = [
      [0, 25, 4],
      [1, 6, 30],
      [2, 12, 18],
    ] as const;
    for (const [am, hull, rig] of want) {
      const r = setup();
      await r.room.load();
      r.join('a', state({ aboard: 0 }));
      r.join('b', state({ sx: OX + 30, aboard: 1 }));
      r.room.message('a', r.shot({ am }));
      r.advance(1500);
      expect(r.room.hpOf(1), `munição ${am}: casco`).toBe(HULL_HP - hull);
      expect(r.room.rigOf(1), `munição ${am}: velame`).toBe(RIG_MAX - rig);
      for (const c of ['a', 'b']) expect(r.json(c)).toContainEqual(expect.objectContaining({ t: 'hit', slot: 1, hp: HULL_HP - hull, rig: RIG_MAX - rig }));
    }
  });

  it('o dano da tabela vem da munição do jogo (k do casco e do pano)', () => {
    AMMO.forEach((a, i) => {
      const volley = Math.max(1, (a.pel ?? 1) / 2);
      expect(AMMO_HULL_DAMAGE[i]).toBe(Math.round(25 * a.k.hull * volley));
      expect(AMMO_RIG_DAMAGE[i]).toBe(Math.round(10 * a.k.sail * volley));
    });
  });

  it('o velame avariado tira propulsão, sem zerar', () => {
    expect(rigFactor(RIG_MAX)).toBe(1);
    expect(rigFactor(0)).toBeCloseTo(RIG_MIN_FACTOR, 9);
    expect(rigFactor(50)).toBeGreaterThan(rigFactor(10));
  });

  it('confere a bala: longe do navio, rápida demais ou malformada não vale', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    r.room.message('a', r.shot({ x: OX + 25 })); // boca do canhão a 25 m do navio
    r.room.message('a', r.shot({ vx: 200 }));
    r.room.message('a', r.shot({ am: 9 }));
    r.advance(2000);
    expect(r.room.hpOf(1)).toBe(HULL_HP);
    expect(r.json('b').some((m) => m.t === 'shot')).toBe(false);
    expect(r.json('a')).toContainEqual(expect.objectContaining({ t: 'error', msg: 'bala inválida' }));
  });

  it('limite de balas por segundo', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    for (let i = 0; i < 10; i++) r.room.message('a', r.shot());
    expect(r.json('b').filter((m) => m.t === 'shot').length).toBeLessThanOrEqual(RATE.shot);
  });

  it('sem vida afunda, não leva nem dá tiro, e renasce depois com a vida cheia e salto liberado', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    const hits = HULL_HP / SHOT_DAMAGE;
    for (let i = 0; i < hits; i++) {
      r.room.message('a', r.shot({ at: r.now() }));
      r.advance(1500);
    }
    expect(r.room.hpOf(1)).toBe(0);
    r.room.message('a', r.shot({ at: r.now() }));
    r.advance(1500);
    expect(r.room.hpOf(1)).toBe(0);
    expect(r.json('a').filter((m) => m.t === 'hit').length).toBe(hits);
    // Afundado não atira
    r.room.message('b', r.shot({ x: OX + 28, z: OZ, vx: -26, at: r.now() }));
    expect(r.json('a').filter((m) => m.t === 'shot').length).toBe(0);
    r.advance(SINK_MS);
    expect(r.room.hpOf(1)).toBe(HULL_HP);
    expect(r.json('a')).toContainEqual({ t: 'revive', slot: 1, hp: HULL_HP, rig: RIG_MAX });
    // O navio renasce longe: o salto é aceito
    r.room.message('b', encodeState(state({ sx: 400, sz: 300, aboard: 1, mode: MODE.ship | RESPAWN_BIT })));
    r.room.message('a', r.shot({ at: r.now() }));
    r.advance(1500);
    expect(r.room.hpOf(1)).toBe(HULL_HP);
  });

  it('quem entra recebe a vida de cada um', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    r.room.message('a', r.shot());
    r.advance(1500);
    r.join('c', state({ sx: OX - 200 }));
    const w = r.json('c')[0];
    expect(w.t === 'welcome' && w.players).toEqual([
      { slot: 0, name: 'a', faction: 'pirata', berth: 0, hp: HULL_HP, rig: RIG_MAX },
      { slot: 1, name: 'b', faction: 'marinha', berth: 0, hp: HULL_HP - SHOT_DAMAGE, rig: RIG_MAX - 4 },
    ]);
  });
});

describe('sala: nadadores', () => {
  const swimmer = (o: Partial<NetState> = {}) => state({ sx: OX + 200, aboard: NOT_ABOARD, mode: MODE.swim, px: OX + 30, py: SY, pz: OZ, ...o });
  const hurt = async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', swimmer());
    return r;
  };

  it('a bala acerta quem nada no caminho: dano por munição, aviso a todos', async () => {
    for (const [am, dmg] of [[0, 50], [1, 15], [2, 35]] as const) {
      const r = await hurt();
      r.room.message('a', r.shot({ am }));
      r.advance(1500);
      expect(r.room.bodyOf(1), `munição ${am}`).toBe(BODY_HP - dmg);
      expect(r.room.hpOf(1)).toBe(HULL_HP);
      for (const c of ['a', 'b']) expect(r.json(c)).toContainEqual(expect.objectContaining({ t: 'phit', slot: 1, by: 0, hp: BODY_HP - dmg }));
    }
  });

  it('dois acertos matam; renasce depois de BODY_DEAD_MS e a vida volta', async () => {
    const r = await hurt();
    r.room.message('a', r.shot());
    r.advance(1500);
    r.advance(1000);
    r.room.message('a', r.shot());
    r.advance(1500);
    expect(r.room.bodyOf(1)).toBe(0);
    r.advance(BODY_DEAD_MS + 200);
    expect(r.room.bodyOf(1)).toBe(BODY_HP);
    for (const c of ['a', 'b']) expect(r.json(c)).toContainEqual({ t: 'previve', slot: 1 });
  });

  it('sem levar bala por BODY_HEAL_MS a vida do corpo volta ao máximo', async () => {
    const r = await hurt();
    r.room.message('a', r.shot());
    r.advance(1500);
    expect(r.room.bodyOf(1)).toBe(BODY_HP - 50);
    r.advance(BODY_HEAL_MS + 200);
    expect(r.room.bodyOf(1)).toBe(BODY_HP);
  });

  it('quem está a bordo de um navio é protegido pelo casco: o corpo não leva bala', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    r.room.message('a', r.shot());
    r.advance(1500);
    expect(r.room.bodyOf(1)).toBe(BODY_HP);
    expect(r.room.hpOf(1)).toBe(HULL_HP - 25);
  });

  it('a balística sabe o corpo: cilindro vertical', () => {
    expect(insideBody(0, 1, 0.3, 0, 1, 0)).toBe(true);
    expect(insideBody(2, 1, 0, 0, 1, 0)).toBe(false);
    expect(insideBody(0, 1 + BODY_HIT.above + 0.1, 0, 0, 1, 0)).toBe(false);
    const r = traceShot({ x: 2, y: 1.5, z: 0 }, { x: 26, y: 5, z: 0 }, 1, { x: 0, z: 0 }, [], 0, 15, undefined, [{ id: 3, x: 30, y: 0.6, z: 0 }]);
    expect(r.body).toBe(3);
    expect(r.id).toBe(-1);
  });
});

describe('sala: placar', () => {
  const sunk = async (aFaction?: string) => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    return r;
  };

  it('afundar o navio do outro lado dá 3 pontos ao autor e 1 morte à vítima; o placar chega a todos', async () => {
    const r = await sunk();
    for (let i = 0; i < 4; i++) {
      r.room.message('a', r.shot());
      r.advance(1500);
    }
    expect(r.room.hpOf(1)).toBe(0);
    expect(r.room.sideScore('pirata')).toEqual([1, 0, 0]);
    expect(r.room.sideScore('marinha')).toEqual([0, 0, 1]);
    r.advance(1100);
    const last = r.json('b').filter((m) => m.t === 'score').at(-1)!;
    expect(last).toMatchObject({ t: 'score', rows: expect.arrayContaining([[0, 1, 0, 0], [1, 0, 0, 1]]) });
    expect(scorePoints(1, 0)).toBe(3);
  });

  it('matar quem anda fora de navio dá um abate; fogo amigo e encalhe não dão crédito', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 200, aboard: NOT_ABOARD, mode: MODE.swim, px: OX + 30, py: SY, pz: OZ }));
    r.room.message('a', r.shot());
    r.advance(1500);
    r.advance(1000);
    r.room.message('a', r.shot());
    r.advance(1500);
    expect(r.room.sideScore('pirata')).toEqual([0, 1, 0]);
    expect(r.room.sideScore('marinha')).toEqual([0, 0, 1]);
    // Fogo amigo: dois do mesmo lado
    const f = setup();
    await f.room.load();
    f.room.open('x');
    f.room.message('x', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'x', faction: 'pirata' }));
    f.room.message('x', encodeState(state({ aboard: 0 })));
    f.room.open('y');
    f.room.message('y', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'y', faction: 'pirata' }));
    f.room.message('y', encodeState(state({ sx: OX + 30, aboard: 1 })));
    for (let i = 0; i < 4; i++) {
      f.room.message('x', f.shot());
      f.advance(1500);
    }
    expect(f.room.hpOf(1)).toBe(0);
    expect(f.room.sideScore('pirata')).toEqual([0, 0, 1]);
  });

  it('o total dos lados é guardado com o mundo e volta depois de reiniciar a sala', async () => {
    const r = await sunk();
    for (let i = 0; i < 4; i++) {
      r.room.message('a', r.shot());
      r.advance(1500);
    }
    r.advance(6000);
    await r.room.save();
    expect(r.data.get('score')).toEqual({ pirata: [1, 0, 0], marinha: [0, 0, 1] });
  });
});

describe('sala: reparo e encalhe', () => {
  const hurt = async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: 1 }));
    r.room.message('a', r.shot());
    r.advance(1500);
    expect(r.room.hpOf(1)).toBe(HULL_HP - 25);
    return r;
  };
  const repair = JSON.stringify({ t: 'repair' });

  it('reparar exige âncora lançada e navio parado; devolve 1 de casco por pedido', async () => {
    const r = await hurt();
    r.room.message('b', repair); // sem âncora
    expect(r.room.hpOf(1)).toBe(HULL_HP - 25);
    r.room.message('b', encodeState(state({ sx: OX + 30, aboard: 1, anchor: 1, v: 3 })));
    r.advance(1000);
    r.room.message('b', repair); // âncora lançada, mas andando
    expect(r.room.hpOf(1)).toBe(HULL_HP - 25);
    r.room.message('b', encodeState(state({ sx: OX + 30, aboard: 1, anchor: 1, v: 0 })));
    r.advance(1000);
    r.room.message('b', repair);
    expect(r.room.hpOf(1)).toBe(HULL_HP - 24);
    for (const c of ['a', 'b']) expect(r.json(c)).toContainEqual({ t: 'cond', slot: 1, hp: HULL_HP - 24, rig: RIG_MAX - 4 });
  });

  it('reparo: no máximo RATE.repair por segundo; casco cheio, repara o velame de 2 em 2', async () => {
    const r = await hurt();
    r.room.message('b', encodeState(state({ sx: OX + 30, aboard: 1, anchor: 1 })));
    r.advance(1000);
    for (let i = 0; i < 6; i++) r.room.message('b', repair);
    expect(r.room.hpOf(1)).toBe(HULL_HP - 25 + RATE.repair);
    for (let i = 0; i < 40; i++) {
      r.advance(1000);
      r.room.message('b', repair);
      r.room.message('b', repair);
    }
    expect(r.room.hpOf(1)).toBe(HULL_HP);
    expect(r.room.rigOf(1)).toBe(RIG_MAX);
  });

  it('encalhe: com fundo raso e velocidade possível a sala calcula o dano (no máximo 20); em mar fundo ou rápido demais, ignora', async () => {
    const r = setup();
    await r.room.load();
    const ground = (impact: number) => JSON.stringify({ t: 'ground', impact });
    // Na Ilhota 0 (fundo raso), navio a 6 m/s
    r.join('a', state({ sx: 384, sz: 2592, aboard: 0, v: 6 }));
    r.room.message('a', ground(20)); // mais rápido que o navio + folga
    expect(r.room.hpOf(0)).toBe(HULL_HP);
    r.room.message('a', ground(5)); // (5 - 2) · 10 = 30, limitado a 20
    expect(r.room.hpOf(0)).toBe(HULL_HP - 20);
    expect(r.json('a')).toContainEqual({ t: 'cond', slot: 0, hp: HULL_HP - 20, rig: RIG_MAX });
    r.advance(1000);
    r.room.message('a', ground(2.5)); // (2,5 - 2) · 10 = 5
    expect(r.room.hpOf(0)).toBe(HULL_HP - 25);
    // Mar fundo: sem fundo para bater
    r.join('b', state({ sx: OX, sz: OZ, aboard: 1, v: 6 }));
    r.room.message('b', ground(5));
    expect(r.room.hpOf(1)).toBe(HULL_HP);
  });

  it('encalhes seguidos afundam o navio', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ sx: 384, sz: 2592, aboard: 0, v: 6 }));
    for (let i = 0; i < 6; i++) {
      r.advance(1000);
      r.room.message('a', JSON.stringify({ t: 'ground', impact: 6 }));
    }
    expect(r.room.hpOf(0)).toBe(0);
    expect(r.json('a')).toContainEqual(expect.objectContaining({ t: 'hit', slot: 0, by: 0, hp: 0 }));
  });
});

describe('sala: tripulante', () => {
  it('a bordo do navio de outro, dentro do convés dele; fora disso volta a ser o próprio', async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: NOT_ABOARD, px: OX + 3, pz: OZ }));
    r.advance(100);
    // B sobe no navio de A
    r.room.message('b', encodeState(state({ sx: OX + 30, aboard: 0, px: 1, py: 0.4, pz: 2 })));
    r.advance(100);
    r.room.message('b', encodeState(state({ sx: OX + 30, aboard: 0, px: 20, py: 0.4, pz: 2 })));
    r.advance(100);
    const bins = (r.sent.get('a') ?? []).filter((d): d is Uint8Array => typeof d !== 'string');
    const { decodeStates } = await import('../src/net/protocol');
    const seen = bins.map((b) => decodeStates(b)!.list.find((e) => e.slot === 1)!.s.aboard);
    expect(seen).toContain(0);
    expect(seen[seen.length - 1]).toBe(1);
  });
});

describe('sala: ordens de tripulante', () => {
  const crew = async () => {
    const r = setup();
    await r.room.load();
    r.join('a', state({ aboard: 0 }));
    r.join('b', state({ sx: OX + 30, aboard: NOT_ABOARD, px: OX + 3, pz: OZ }));
    r.advance(100);
    r.room.message('b', encodeState(state({ sx: OX + 30, aboard: 0, px: 1, py: 0.4, pz: 2 })));
    r.advance(100);
    return r;
  };
  const cmd = (c: object) => JSON.stringify({ t: 'crewcmd', ...c });

  it('o tripulante a bordo manda ordens ao dono do navio, só a ele', async () => {
    const r = await crew();
    r.join('c', state({ sx: OX - 400, aboard: 2 }));
    for (const c of [{ k: 'helm', v: 0.6 }, { k: 'hoist', g: 'all', v: 1 }, { k: 'rig', g: 'main', d: 'port' }, { k: 'anchor', v: 1 }, { k: 'fire', side: -1 }]) r.room.message('b', cmd(c));
    const got = r.json('a').filter((m) => m.t === 'crewcmd');
    expect(got).toEqual([
      { t: 'crewcmd', from: 1, k: 'helm', v: 0.6 },
      { t: 'crewcmd', from: 1, k: 'hoist', g: 'all', v: 1 },
      { t: 'crewcmd', from: 1, k: 'rig', g: 'main', d: 'port' },
      { t: 'crewcmd', from: 1, k: 'anchor', v: 1 },
      { t: 'crewcmd', from: 1, k: 'fire', side: -1 },
    ]);
    expect(r.json('b').some((m) => m.t === 'crewcmd')).toBe(false);
    expect(r.json('c').some((m) => m.t === 'crewcmd')).toBe(false);
  });

  it('quem não está a bordo do navio de outro (nem o dono) não manda ordem', async () => {
    const r = await crew();
    r.join('c', state({ sx: OX - 400, aboard: NOT_ABOARD, px: OX - 400, pz: OZ }));
    r.room.message('c', cmd({ k: 'anchor', v: 1 })); // fora de navio
    r.room.message('a', cmd({ k: 'anchor', v: 1 })); // o dono de si mesmo
    expect(r.json('a').some((m) => m.t === 'crewcmd')).toBe(false);
  });

  it('ordem malformada é recusada; limite por segundo; navio afundado não recebe', async () => {
    const r = await crew();
    r.room.message('b', cmd({ k: 'helm', v: 5 }));
    r.room.message('b', cmd({ k: 'hoist', g: 'popa', v: 1 }));
    r.room.message('b', cmd({ k: 'fire', side: 0 }));
    expect(r.json('b').filter((m) => m.t === 'error').length).toBe(3);
    expect(r.json('a').some((m) => m.t === 'crewcmd')).toBe(false);
    r.advance(1000);
    for (let i = 0; i < 30; i++) r.room.message('b', cmd({ k: 'fire', side: 1 }));
    expect(r.json('a').filter((m) => m.t === 'crewcmd').length).toBeLessThanOrEqual(RATE.crew);
  });

  it('parseCrewCmd: só os campos conhecidos e valores possíveis', () => {
    expect(parseCrewCmd({ k: 'helm', v: -1, extra: 9 })).toEqual({ k: 'helm', v: -1 });
    expect(parseCrewCmd({ k: 'anchor', v: 2 })).toBeNull();
    expect(parseCrewCmd({ k: 'hoist', g: 'gavea', v: 0.5 })).toEqual({ k: 'hoist', g: 'gavea', v: 0.5 });
    expect(parseCrewCmd({ k: 'hoist', g: 'gavea', v: NaN })).toBeNull();
    expect(parseCrewCmd(null)).toBeNull();
    expect(parseCrewCmd({ k: 'x' })).toBeNull();
  });
});
