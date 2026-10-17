import {
  cellIndex,
  COARSE_CELL,
  decodeState,
  encodeStates,
  FINE_CELL,
  FX_KINDS,
  FX_REACH,
  INTEREST_RADIUS,
  MAX_PLAYERS,
  MAX_SPEED,
  MOVE_SLACK,
  NAME_MAX,
  NOT_ABOARD,
  PROTOCOL_VERSION,
  RESPAWN_BIT,
  TERRAIN_LIMITS,
  TERRAIN_MAX_CELLS,
  TERRAIN_REACH,
  type ClientMsg,
  type NetState,
  type PlayerInfo,
  type ServerMsg,
  type TerrainCell,
  type WorldData,
} from '../../src/net/protocol';

/**
 * Uma sala do multiplayer (um "mar" com até 16 jogadores e o próprio mundo salvo), sem nada de plataforma: quem
 * hospeda (o servidor Bun na Railway ou um Durable Object no Cloudflare) entrega as conexões, as mensagens e um
 * relógio, chama `tick` a cada `TICK_MS` e guarda o que a sala pede em `RoomStorage`.
 *
 * O jogo de cada um manda o próprio estado (navio e personagem); a sala confere se não é teleporte, guarda o último e
 * repassa a quem está por perto. O terreno (pá, picareta, bomba) passa pela sala: ela confere alcance e limites,
 * aplica, salva e repassa. O relógio do mar (`epoch`) é da sala: ondas, vento e hora do dia saem dele para todos.
 */

/** Identificador da conexão, dado por quem hospeda. */
export type ConnId = string;

export interface RoomHost {
  send(conn: ConnId, data: string | Uint8Array): void;
  close(conn: ConnId, code: number, reason: string): void;
  /** Hora em ms (a mesma base para todas as chamadas). */
  now(): number;
}

export interface RoomStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

/** Sem `hello` em tanto tempo (ms), a conexão cai. */
export const HELLO_TIMEOUT = 10_000;
/** Mundo alterado é salvo no máximo a cada tanto tempo (ms). */
export const SAVE_EVERY = 5_000;
/** Renascer libera um salto de posição no máximo a cada tanto tempo (ms). */
export const RESPAWN_EVERY = 5_000;
/** Limites de mensagens por segundo (estado, terreno e efeitos) e quantas mensagens erradas derrubam a conexão. */
export const RATE = { state: 30, terrain: 8, fx: 8 };
export const MAX_STRIKES = 5;

/** Códigos de fechamento (faixa livre do WebSocket). */
export const CLOSE = { full: 4001, version: 4002, bad: 4003, timeout: 4004 };

interface Peer {
  conn: ConnId;
  openedAt: number;
  info: PlayerInfo | null;
  state: NetState | null;
  stateAt: number;
  respawnAt: number;
  /** Mensagens no segundo atual, por tipo. */
  bucket: { t: number; state: number; terrain: number; fx: number };
  strikes: number;
}

export class Room {
  private readonly peers = new Map<ConnId, Peer>();
  private readonly coarse = new Map<number, TerrainCell>();
  private readonly fine = new Map<number, TerrainCell>();
  private epoch = 0;
  private dirty = false;
  private savedAt = 0;
  private loaded = false;

  constructor(
    private readonly host: RoomHost,
    private readonly storage: RoomStorage
  ) {}

  /** Lê o mundo salvo (e cria o relógio do mar da sala na primeira vez). Chamar antes de aceitar conexões. */
  async load(): Promise<void> {
    if (this.loaded) return;
    const world = await this.storage.get<WorldData>('world');
    for (const c of world?.edits ?? []) this.coarse.set(c[0], c);
    for (const c of world?.fine ?? []) this.fine.set(c[0], c);
    const epoch = await this.storage.get<number>('epoch');
    if (typeof epoch === 'number') this.epoch = epoch;
    else {
      this.epoch = this.host.now();
      await this.storage.put('epoch', this.epoch);
    }
    this.loaded = true;
  }

  /** Jogadores já apresentados. */
  get playerCount(): number {
    let n = 0;
    for (const p of this.peers.values()) if (p.info) n++;
    return n;
  }

  /** Mundo atual da sala (o que é salvo e mandado a quem entra). */
  world(): WorldData {
    return { edits: [...this.coarse.values()], fine: [...this.fine.values()] };
  }

  open(conn: ConnId): void {
    this.peers.set(conn, {
      conn,
      openedAt: this.host.now(),
      info: null,
      state: null,
      stateAt: 0,
      respawnAt: -Infinity,
      bucket: { t: 0, state: 0, terrain: 0, fx: 0 },
      strikes: 0,
    });
  }

  /** Quem a conexão é (null se ainda não se apresentou ou não existe). */
  peerInfo(conn: ConnId): PlayerInfo | null {
    return this.peers.get(conn)?.info ?? null;
  }

  /**
   * Reabre uma conexão que já existia (Durable Object recriado depois de hibernar): volta com a mesma vaga e nome, sem
   * avisar ninguém. O último estado se perdeu; o próximo que chegar é aceito.
   */
  restore(conn: ConnId, info: PlayerInfo | null): void {
    this.open(conn);
    const p = this.peers.get(conn)!;
    const taken = info && [...this.peers.values()].some((q) => q.info?.slot === info.slot);
    if (info && !taken && info.slot >= 0 && info.slot < MAX_PLAYERS) p.info = { slot: info.slot, name: cleanName(info.name, info.slot) };
  }

  /** A conexão caiu ou foi fechada. */
  closed(conn: ConnId): void {
    const p = this.peers.get(conn);
    if (!p) return;
    this.peers.delete(conn);
    if (p.info) this.broadcast({ t: 'leave', slot: p.info.slot }, conn);
    if (this.playerCount === 0) void this.save();
  }

  message(conn: ConnId, data: string | ArrayBuffer | Uint8Array): void {
    const p = this.peers.get(conn);
    if (!p) return;
    if (typeof data !== 'string') {
      const b = data instanceof Uint8Array ? data : new Uint8Array(data);
      if (!p.info) return this.reject(p, 'bad', 'apresente-se antes', CLOSE.bad);
      return this.onState(p, b);
    }
    let msg: ClientMsg;
    try {
      msg = JSON.parse(data) as ClientMsg;
    } catch {
      return this.strike(p, 'json inválido');
    }
    if (!msg || typeof msg !== 'object') return this.strike(p, 'mensagem inválida');
    if (msg.t === 'hello') return this.onHello(p, msg);
    if (!p.info) return this.reject(p, 'bad', 'apresente-se antes', CLOSE.bad);
    if (msg.t === 'ping') {
      if (typeof msg.c === 'number') this.send(p.conn, { t: 'pong', c: msg.c, s: this.host.now() });
      return;
    }
    if (msg.t === 'terrain') return this.onTerrain(p, msg.coarse, msg.fine);
    if (msg.t === 'fx') return this.onFx(p, msg);
    this.strike(p, 'tipo desconhecido');
  }

  /** Chamado a cada `TICK_MS`: manda os estados por perto a cada um, derruba quem não se apresentou e salva. */
  tick(): void {
    const now = this.host.now();
    for (const p of [...this.peers.values()]) {
      if (!p.info && now - p.openedAt > HELLO_TIMEOUT) {
        this.host.close(p.conn, CLOSE.timeout, 'sem apresentação');
        this.closed(p.conn);
      }
    }
    const players = [...this.peers.values()].filter((p) => p.info && p.state);
    for (const to of this.peers.values()) {
      if (!to.info) continue;
      const list: { slot: number; s: NetState }[] = [];
      const [tx, tz] = to.state ? where(to.state) : [NaN, NaN];
      for (const p of players) {
        if (p === to) continue;
        const [x, z] = where(p.state!);
        // Quem ainda não mandou estado recebe todos (acabou de entrar)
        if (to.state && Math.hypot(x - tx, z - tz) > INTEREST_RADIUS) continue;
        list.push({ slot: p.info!.slot, s: p.state! });
      }
      if (list.length) this.host.send(to.conn, encodeStates(now, list));
    }
    if (this.dirty && now - this.savedAt >= SAVE_EVERY) void this.save();
  }

  /** Salva o mundo se mudou. */
  async save(): Promise<void> {
    if (!this.dirty) return;
    this.dirty = false;
    this.savedAt = this.host.now();
    await this.storage.put('world', this.world());
  }

  private onHello(p: Peer, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    if (p.info) return this.strike(p, 'já apresentado');
    if (msg.v !== PROTOCOL_VERSION) return this.reject(p, 'version', `versão ${msg.v}, servidor ${PROTOCOL_VERSION}`, CLOSE.version);
    const used = new Set([...this.peers.values()].filter((q) => q.info).map((q) => q.info!.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    if (slot >= MAX_PLAYERS) return this.reject(p, 'full', 'sala cheia', CLOSE.full);
    p.info = { slot, name: cleanName(msg.name, slot) };
    this.send(p.conn, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      slot,
      now: this.host.now(),
      epoch: this.epoch,
      players: [...this.peers.values()].filter((q) => q.info && q !== p).map((q) => q.info!),
      world: this.world(),
    });
    this.broadcast({ t: 'join', p: p.info }, p.conn);
  }

  private onState(p: Peer, b: Uint8Array): void {
    if (!this.allow(p, 'state')) return;
    const s = decodeState(b);
    if (!s) return this.strike(p, 'estado inválido');
    const now = this.host.now();
    const respawn = (s.mode & RESPAWN_BIT) !== 0 && now - p.respawnAt >= RESPAWN_EVERY;
    if (p.state && !respawn) {
      // Navio e personagem não podem andar mais rápido que o limite desde o último estado aceito
      const dt = Math.max(0, now - p.stateAt) / 1000;
      const max = MAX_SPEED * dt + MOVE_SLACK;
      const [x0, z0] = where(p.state);
      const [x1, z1] = where(s);
      if (Math.hypot(s.sx - p.state.sx, s.sz - p.state.sz) > max || Math.hypot(x1 - x0, z1 - z0) > max) return;
    }
    if (respawn) p.respawnAt = now;
    s.mode &= ~RESPAWN_BIT;
    // O personagem só pode estar no próprio navio, por enquanto
    if (s.aboard !== NOT_ABOARD) s.aboard = p.info!.slot;
    p.state = s;
    p.stateAt = now;
  }

  private onTerrain(p: Peer, coarse: unknown, fine: unknown): void {
    if (!this.allow(p, 'terrain')) return;
    if (!p.state) return;
    const a = cells(coarse, COARSE_CELL, p.state);
    const b = cells(fine, FINE_CELL, p.state);
    if (!a || !b || a.length + b.length > TERRAIN_MAX_CELLS) return this.strike(p, 'terreno inválido');
    if (!a.length && !b.length) return;
    for (const c of a) this.coarse.set(c[0], c);
    for (const c of b) this.fine.set(c[0], c);
    this.dirty = true;
    this.broadcast({ t: 'terrain', from: p.info!.slot, coarse: a, fine: b }, p.conn);
  }

  /** Efeito de ferramenta (estouro, pá, picareta): só repassa, se for perto de quem mandou. */
  private onFx(p: Peer, msg: { k: unknown; x: unknown; y: unknown; z: unknown }): void {
    if (!this.allow(p, 'fx')) return;
    if (!p.state) return;
    const { k, x, y, z } = msg;
    const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (!FX_KINDS.includes(k as never) || !ok(x) || !ok(y) || !ok(z)) return this.strike(p, 'efeito inválido');
    const [px, pz] = where(p.state);
    if (Math.hypot(x - px, z - pz) > FX_REACH) return;
    this.broadcast({ t: 'fx', from: p.info!.slot, k: k as (typeof FX_KINDS)[number], x, y, z }, p.conn);
  }

  /** Limite de mensagens por segundo; o que passa é descartado em silêncio. */
  private allow(p: Peer, kind: 'state' | 'terrain' | 'fx'): boolean {
    const sec = Math.floor(this.host.now() / 1000);
    if (p.bucket.t !== sec) p.bucket = { t: sec, state: 0, terrain: 0, fx: 0 };
    return ++p.bucket[kind] <= RATE[kind];
  }

  private strike(p: Peer, why: string): void {
    this.send(p.conn, { t: 'error', code: 'bad', msg: why });
    if (++p.strikes >= MAX_STRIKES) {
      this.host.close(p.conn, CLOSE.bad, 'mensagens inválidas');
      this.closed(p.conn);
    }
  }

  private reject(p: Peer, code: 'full' | 'version' | 'bad', msg: string, close: number): void {
    this.send(p.conn, { t: 'error', code, msg });
    this.host.close(p.conn, close, msg);
    this.closed(p.conn);
  }

  private send(conn: ConnId, msg: ServerMsg): void {
    this.host.send(conn, JSON.stringify(msg));
  }

  private broadcast(msg: ServerMsg, except?: ConnId): void {
    const data = JSON.stringify(msg);
    for (const q of this.peers.values()) if (q.info && q.conn !== except) this.host.send(q.conn, data);
  }
}

/** Onde o jogador está no mundo: o personagem, ou o navio quando ele está a bordo. */
function where(s: NetState): [number, number] {
  return s.aboard === NOT_ABOARD ? [s.px, s.pz] : [s.sx, s.sz];
}

/** Nome limpo: sem caracteres de controle, cortado, ou "Pirata N" se vazio. */
export function cleanName(name: unknown, slot: number): string {
  const s = typeof name === 'string' ? name.replace(/\p{C}/gu, '').trim().slice(0, NAME_MAX) : '';
  return s || `Pirata ${slot + 1}`;
}

/** Confere uma lista de células de terreno: formato, alcance a partir do jogador e limites (os valores são presos). */
function cells(list: unknown, size: number, s: NetState): TerrainCell[] | null {
  if (!Array.isArray(list)) return null;
  const [px, pz] = where(s);
  const out: TerrainCell[] = [];
  for (const c of list) {
    if (!Array.isArray(c) || c.length !== 4 || !c.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    const [key, d, dirt, burn] = c as number[];
    if (!Number.isInteger(key) || key < 0) return null;
    const [i, j] = cellIndex(key);
    if (Math.hypot(i * size - px, j * size - pz) > TERRAIN_REACH) return null;
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    out.push([key, clamp(d, TERRAIN_LIMITS.dMin, TERRAIN_LIMITS.dMax), clamp(dirt, 0, 1), clamp(burn, 0, 1)]);
  }
  return out;
}
