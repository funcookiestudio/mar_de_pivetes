import { groundHeightPure, terrainHeightPure } from '../../src/world/terrain/groundPure';
import { waveTime } from '../../src/net/seaClock';
import { AMMO_CD, traceShot, type BodyTarget, type HullTarget } from '../../src/combat/cannon/ballisticsCore';
import {
  CANON_SLACK,
  cellIndex,
  cellKey,
  CREW_BOUNDS,
  AMMO_HULL_DAMAGE,
  AMMO_RIG_DAMAGE,
  BODY_DAMAGE,
  BODY_DEAD_MS,
  BODY_HEAL_MS,
  BODY_HP,
  HULL_HP,
  RIG_MAX,
  SHOT_REACH,
  SHOT_SPEED_MAX,
  SHOT_WIND_MAX,
  SINK_MS,
  COARSE_CELL,
  decodeState,
  encodeStates,
  FINE_CELL,
  FX_KINDS,
  FX_REACH,
  GROUND_DEPTH_MAX,
  GROUND_SPEED_SLACK,
  groundDamage,
  INTEREST_RADIUS,
  MAX_PLAYERS,
  MAX_SPEED,
  MOVE_SLACK,
  NOT_ABOARD,
  PROTOCOL_VERSION,
  REPAIR_ANCHOR_MIN,
  REPAIR_HULL,
  REPAIR_RIG,
  REPAIR_SPEED_MAX,
  RESPAWN_BIT,
  type ScoreRow,
  type SideScore,
  weatherFor,
  weatherIndex,
  type Weather,
  TERRAIN_LIMITS,
  TERRAIN_MAX_CELLS,
  TERRAIN_REACH,
  type ClientMsg,
  parseCrewCmd,
  type NetState,
  type PlayerInfo,
  type ServerMsg,
  type TerrainCell,
  type WorldData,
} from '../../src/net/protocol';
import { LAYOUT_VERSION } from '../../src/world/islands/layout';
import { makeIdentity, type Identity } from './identity';
import { cellsPer, COARSE_CELLS, FINE_CELLS, HALF_WORLD, WORLD_SIZE, wrap, wrapDelta } from '../../src/core/torus';
import { canJoinFaction, cleanPlayerName, countFactions, DEFAULT_NAMES, FACTION_MAX, isFaction, type Faction, type FactionCounts } from '../../src/net/faction';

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
export const RATE = { state: 30, terrain: 8, fx: 8, shot: 4, peek: 2, repair: 2, ground: 3, crew: 10 };
/** Atraso da rede (ms) descontado do voo de uma bala, no máximo. */
export const SHOT_LAG_MAX = 500;
export const MAX_STRIKES = 5;
/** O placar muda no máximo a cada tanto tempo (ms) para os jogadores. */
export const SCORE_EVERY = 1_000;

/** Códigos de fechamento (faixa livre do WebSocket). */
export const CLOSE = { full: 4001, version: 4002, bad: 4003, timeout: 4004, factionFull: 4005, world: 4006, nameTaken: 4007, replaced: 4008 };

interface Peer {
  conn: ConnId;
  openedAt: number;
  info: PlayerInfo | null;
  /** Identidade assinada (null: sem identidade ou ainda não apresentou). */
  uid: string | null;
  state: NetState | null;
  stateAt: number;
  respawnAt: number;
  /** Mensagens no segundo atual, por tipo. */
  bucket: { t: number; state: number; terrain: number; fx: number; shot: number; peek: number; repair: number; ground: number; crew: number };
  strikes: number;
  /** Vida do casco; afundando desde `sunkAt` (null: navegando). */
  hp: number;
  /** Integridade do velame (0..RIG_MAX): cai com as balas, volta no reparo. */
  rig: number;
  sunkAt: number | null;
  /** Vida do corpo (fora de navio), quando foi atingido pela última vez e desde quando está morto (null: vivo). */
  body: number;
  bodyHitAt: number;
  bodyDeadAt: number | null;
  /** Placar da sessão: navios afundados, abates e mortes. */
  sinks: number;
  kills: number;
  deaths: number;
}

/** Bala que vai acertar um navio quando chegar a hora (`due`). */
interface PendingHit {
  due: number;
  target: ConnId;
  /** Acerto no corpo de quem está fora de navio, não no casco. */
  person?: boolean;
  by: number;
  /** Munição da bala (decide o dano no casco e no velame). */
  am: number;
  x: number;
  y: number;
  z: number;
}

/** Máximo de jogadores com pontos guardados (os mais antigos saem primeiro). */
const CAREER_MAX = 2000;

export class Room {
  private readonly peers = new Map<ConnId, Peer>();
  private readonly coarse = new Map<number, TerrainCell>();
  private readonly fine = new Map<number, TerrainCell>();
  private epoch = 0;
  private dirty = false;
  private savedAt = 0;
  private loaded = false;
  private pending: PendingHit[] = [];
  /** Totais de cada lado (guardados com o mundo) e se mudaram desde o último envio. */
  private fscore: Record<Faction, SideScore> = { pirata: [0, 0, 0], marinha: [0, 0, 0] };
  /** Pontos de cada jogador com identidade (id → afundados, abates, mortes), guardados entre sessões. */
  private career: Record<string, SideScore> = {};
  private careerDirty = false;
  private scoreDirty = false;
  private scoreSentAt = 0;
  private weatherI = -1;

  /** Identidade assinada (só se a chave do servidor foi dada). */
  private readonly identity: Identity | null;
  /** Nomes reservados: nome em minúsculas → id de quem o usa. Guardado com a sala. */
  private names: Record<string, string> = {};

  constructor(
    private readonly host: RoomHost,
    private readonly storage: RoomStorage,
    /** Chave da identidade assinada (`IDENTITY_KEY`); sem ela a identidade fica desligada. */
    identityKey?: string | null
  ) {
    this.identity = identityKey ? makeIdentity(identityKey) : null;
  }

  /** Lê o mundo salvo (e cria o relógio do mar da sala na primeira vez). Chamar antes de aceitar conexões. */
  async load(): Promise<void> {
    if (this.loaded) return;
    const world = await this.storage.get<WorldData>('world');
    if (world && world.w !== undefined && world.w !== WORLD_SIZE) {
      // Mundo salvo com outro tamanho: os índices das células não batem com este mundo, então as edições são descartadas
      console.info(`[sala] mundo salvo com W=${world.w} m, este tem W=${WORLD_SIZE} m: edições descartadas`);
      this.dirty = true;
    } else if (world && (world.layout ?? 1) !== LAYOUT_VERSION) {
      // As ilhas mudaram de lugar: edições gravadas perto das posições antigas cairiam em mar aberto
      console.info(`[sala] mundo salvo com layout ${world.layout ?? 1}, este tem layout ${LAYOUT_VERSION}: edições descartadas`);
      this.dirty = true;
    } else if (world) {
      // Sem `w` é um mundo salvo antes do toro (chaves em coordenadas infinitas). As edições só existem perto das ilhas
      // (|coord| << W/2), onde o módulo não muda o índice: re-chavear pelo canônico é sem perdas.
      if (world.w === undefined) this.dirty = true;
      for (const c of world.edits ?? []) this.coarse.set(rekey(c[0], COARSE_CELLS), [rekey(c[0], COARSE_CELLS), c[1], c[2], c[3]]);
      for (const c of world.fine ?? []) this.fine.set(rekey(c[0], FINE_CELLS), [rekey(c[0], FINE_CELLS), c[1], c[2], c[3]]);
    }
    const fscore = await this.storage.get<Record<Faction, SideScore>>('score');
    if (fscore?.pirata && fscore.marinha) this.fscore = { pirata: [...fscore.pirata], marinha: [...fscore.marinha] } as Record<Faction, SideScore>;
    this.names = (await this.storage.get<Record<string, string>>('names')) ?? {};
    this.career = (await this.storage.get<Record<string, SideScore>>('career')) ?? {};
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
    return { edits: [...this.coarse.values()], fine: [...this.fine.values()], w: WORLD_SIZE, layout: LAYOUT_VERSION };
  }

  open(conn: ConnId): void {
    this.peers.set(conn, {
      conn,
      openedAt: this.host.now(),
      info: null,
      uid: null,
      state: null,
      stateAt: 0,
      respawnAt: -Infinity,
      bucket: { t: 0, state: 0, terrain: 0, fx: 0, shot: 0, peek: 0, repair: 0, ground: 0, crew: 0 },
      strikes: 0,
      hp: HULL_HP,
      rig: RIG_MAX,
      sunkAt: null,
      body: BODY_HP,
      bodyHitAt: 0,
      bodyDeadAt: null,
      sinks: 0,
      kills: 0,
      deaths: 0,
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
    if (info && !taken && info.slot >= 0 && info.slot < MAX_PLAYERS) {
      const faction: Faction = isFaction(info.faction) ? info.faction : 'pirata';
      const berth = Number.isInteger(info.berth) && info.berth >= 0 && info.berth < FACTION_MAX ? info.berth : 0;
      p.info = { slot: info.slot, name: cleanName(info.name, faction), faction, berth };
    }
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
    if (msg.t === 'peek') return this.onPeek(p);
    if (!p.info) return this.reject(p, 'bad', 'apresente-se antes', CLOSE.bad);
    if (msg.t === 'ping') {
      if (typeof msg.c === 'number') this.send(p.conn, { t: 'pong', c: msg.c, s: this.host.now() });
      return;
    }
    if (msg.t === 'terrain') return this.onTerrain(p, msg.coarse, msg.fine);
    if (msg.t === 'fx') return this.onFx(p, msg);
    if (msg.t === 'shot') return this.onShot(p, msg as unknown as Record<string, unknown>);
    if (msg.t === 'repair') return this.onRepair(p);
    if (msg.t === 'crewcmd') return this.onCrewCmd(p, msg);
    if (msg.t === 'ground') return this.onGround(p, msg.impact);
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
    this.combat(now);
    const players = [...this.peers.values()].filter((p) => p.info && p.state);
    for (const to of this.peers.values()) {
      if (!to.info) continue;
      const list: { slot: number; s: NetState }[] = [];
      const [tx, tz] = to.state ? this.where(to.state, to.info.slot) : [NaN, NaN];
      for (const p of players) {
        if (p === to) continue;
        const [x, z] = this.where(p.state!, p.info!.slot);
        // Quem ainda não mandou estado recebe todos (acabou de entrar)
        // Mundo em toro: a distância dando a volta (quem está do outro lado da emenda é vizinho)
        if (to.state && Math.hypot(wrapDelta(tx, x), wrapDelta(tz, z)) > INTEREST_RADIUS) continue;
        list.push({ slot: p.info!.slot, s: p.state! });
      }
      if (list.length) this.host.send(to.conn, encodeStates(now, list));
    }
    const wi = weatherIndex(now - this.epoch);
    if (wi !== this.weatherI) {
      if (this.weatherI >= 0) this.broadcast({ t: 'weather', ...this.weather() });
      this.weatherI = wi;
    }
    if (this.scoreDirty && now - this.scoreSentAt >= SCORE_EVERY) {
      this.scoreDirty = false;
      this.scoreSentAt = now;
      this.broadcast(this.scoreMsg());
    }
    if (this.dirty && now - this.savedAt >= SAVE_EVERY) void this.save();
  }

  /** Clima de agora: vento e mar da sala inteira. */
  weather(): Weather {
    return weatherFor(weatherIndex(this.host.now() - this.epoch), Math.floor(this.epoch) % 1_000_003);
  }

  /** Salva o mundo se mudou. */
  async save(): Promise<void> {
    if (!this.dirty) return;
    this.dirty = false;
    this.savedAt = this.host.now();
    await this.storage.put('world', this.world());
    await this.storage.put('score', this.fscore);
    if (this.careerDirty) {
      this.careerDirty = false;
      await this.storage.put('career', this.career);
    }
  }

  private onHello(p: Peer, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    if (p.info) return this.strike(p, 'já apresentado');
    if (msg.v !== PROTOCOL_VERSION) return this.reject(p, 'version', `versão ${msg.v}, servidor ${PROTOCOL_VERSION}`, CLOSE.version);
    if (msg.w !== undefined && msg.w !== WORLD_SIZE) return this.reject(p, 'world', `mundo de ${msg.w} m, sala de ${WORLD_SIZE} m`, CLOSE.world);
    const faction: Faction = isFaction(msg.faction) ? msg.faction : 'pirata';
    // Identidade assinada: token válido mantém o id; sem token (ou inválido) a sala emite um novo
    let uid: string | null = null;
    let issued: string | undefined;
    /** Nome a reservar para este id depois de entrar (null: nome genérico, não se reserva). */
    let reserve: string | null = null;
    if (this.identity) {
      uid = this.identity.verify(msg.token);
      if (!uid) {
        const t = this.identity.issue();
        uid = t.uid;
        issued = t.token;
      }
      const name = cleanName(msg.name, faction);
      const key = name.toLowerCase();
      const generic = Object.values(DEFAULT_NAMES).some((d) => d.toLowerCase() === key);
      // Nome já reservado por outro id não vale
      if (!generic && this.names[key] && this.names[key] !== uid) return this.reject(p, 'name_taken', 'nome já em uso por outro jogador', CLOSE.nameTaken);
      // O mesmo id reconectando derruba a sessão antiga (conexão meio aberta não trava a volta)
      for (const q of [...this.peers.values()]) {
        if (q !== p && q.uid === uid) {
          this.host.close(q.conn, CLOSE.replaced, 'sessão substituída');
          this.closed(q.conn);
        }
      }
      if (!generic) reserve = key;
    }
    p.uid = uid;
    const joined = [...this.peers.values()].filter((q) => q.info).map((q) => q.info!);
    const used = new Set(joined.map((q) => q.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    if (slot >= MAX_PLAYERS) return this.reject(p, 'full', 'sala cheia', CLOSE.full);
    const counts = countFactions(joined);
    if (!canJoinFaction(counts, faction)) return this.reject(p, 'faction_full', 'lado cheio', CLOSE.factionFull, counts);
    // Primeira vaga do píer livre no próprio lado (com 16 na sala, um lado tem no máximo FACTION_MAX)
    const berths = new Set(joined.filter((q) => q.faction === faction).map((q) => q.berth));
    let berth = 0;
    while (berths.has(berth)) berth++;
    p.info = { slot, name: cleanName(msg.name, faction), faction, berth };
    // Quem tem identidade volta com os próprios pontos
    const saved = uid ? this.career[uid] : undefined;
    if (saved) [p.sinks, p.kills, p.deaths] = saved;
    if (uid && reserve && this.names[reserve] !== uid) {
      // Um id guarda um nome só: o novo substitui o anterior
      for (const k of Object.keys(this.names)) if (this.names[k] === uid) delete this.names[k];
      this.names[reserve] = uid;
      void this.storage.put('names', this.names);
    }
    this.send(p.conn, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      worldSize: WORLD_SIZE,
      slot,
      me: p.info,
      now: this.host.now(),
      epoch: this.epoch,
      players: [...this.peers.values()].filter((q) => q.info && q !== p).map((q) => ({ ...q.info!, hp: q.hp, rig: q.rig })),
      world: this.world(),
      weather: this.weather(),
      ...(issued ? { token: issued } : {}),
    });
    this.send(p.conn, this.scoreMsg());
    this.broadcast({ t: 'join', p: p.info }, p.conn);
  }

  /** Quantos há em cada lado (tela de início). Quem só espia segura a conexão viva enquanto pergunta. */
  private onPeek(p: Peer): void {
    if (!this.allow(p, 'peek')) return;
    if (!p.info) p.openedAt = this.host.now();
    this.send(p.conn, { t: 'counts', counts: this.counts(), max: MAX_PLAYERS });
  }

  /** Jogadores de cada lado. */
  counts(): FactionCounts {
    return countFactions([...this.peers.values()].flatMap((q) => (q.info ? [q.info] : [])));
  }

  private onState(p: Peer, b: Uint8Array): void {
    if (!this.allow(p, 'state')) return;
    const s = decodeState(b);
    if (!s) return this.strike(p, 'estado inválido');
    // Mundo em toro: posições canônicas. Fora de ±W/2 (com folga do float32) é cliente errado: erro. Dentro, a sala as
    // embrulha para [-W/2, W/2) e guarda assim (px/pz a bordo são coordenadas do navio, não do mundo)
    const onFoot = s.aboard === NOT_ABOARD;
    const lim = HALF_WORLD + CANON_SLACK;
    if (Math.abs(s.sx) > lim || Math.abs(s.sz) > lim || (onFoot && (Math.abs(s.px) > lim || Math.abs(s.pz) > lim)))
      return this.strike(p, 'posição fora do mundo');
    s.sx = wrap(s.sx);
    s.sz = wrap(s.sz);
    if (onFoot) {
      s.px = wrap(s.px);
      s.pz = wrap(s.pz);
    }
    const now = this.host.now();
    const respawn = (s.mode & RESPAWN_BIT) !== 0 && now - p.respawnAt >= RESPAWN_EVERY;
    if (p.state && !respawn) {
      // Navio e personagem não podem andar mais rápido que o limite desde o último estado aceito. A diferença é a
      // `wrapDelta` (cruzar a emenda é andar poucos metros, não 8 km)
      const dt = Math.max(0, now - p.stateAt) / 1000;
      const max = MAX_SPEED * dt + MOVE_SLACK;
      const [x0, z0] = this.where(p.state, p.info!.slot);
      const [x1, z1] = this.where(s, p.info!.slot);
      if (Math.hypot(wrapDelta(p.state.sx, s.sx), wrapDelta(p.state.sz, s.sz)) > max || Math.hypot(wrapDelta(x0, x1), wrapDelta(z0, z1)) > max) return;
    }
    if (respawn) p.respawnAt = now;
    s.mode &= ~RESPAWN_BIT;
    // A bordo do próprio navio, ou de outro (tripulante) se ele existe e a posição cabe no convés dele
    if (s.aboard !== NOT_ABOARD && s.aboard !== p.info!.slot) {
      const host = this.bySlot(s.aboard);
      const b = CREW_BOUNDS;
      const fits = Math.abs(s.px) <= b.x && Math.abs(s.pz) <= b.z && s.py >= b.yMin && s.py <= b.yMax;
      if (!host?.state || host === p || !fits) s.aboard = p.info!.slot;
    }
    p.state = s;
    p.stateAt = now;
  }

  private onTerrain(p: Peer, coarse: unknown, fine: unknown): void {
    if (!this.allow(p, 'terrain')) return;
    if (!p.state) return;
    const a = cells(coarse, COARSE_CELL, this.where(p.state, p.info!.slot));
    const b = cells(fine, FINE_CELL, this.where(p.state, p.info!.slot));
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
    const [px, pz] = this.where(p.state, p.info!.slot);
    if (Math.hypot(wrapDelta(px, x), wrapDelta(pz, z)) > FX_REACH) return;
    this.broadcast({ t: 'fx', from: p.info!.slot, k: k as (typeof FX_KINDS)[number], x: wrap(x), y, z: wrap(z) }, p.conn);
  }

  /**
   * Bala de canhão: confere (perto do próprio navio, velocidade e vento possíveis, navio inteiro), repassa a todos para
   * verem e simula o voo contra os cascos dos outros (a mesma balística do jogo, `ballisticsCore`). Se acerta, o dano
   * fica marcado para a hora em que a bala chega.
   */
  private onShot(p: Peer, msg: Record<string, unknown>): void {
    if (!this.allow(p, 'shot')) return;
    const s = p.state;
    if (!s || p.sunkAt !== null) return;
    const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    const { x, y, z, vx, vy, vz, am, wx, wz, at } = msg;
    if (![x, y, z, vx, vy, vz, wx, wz, at].every(n) || !Number.isInteger(am) || (am as number) < 0 || (am as number) >= AMMO_CD.length)
      return this.strike(p, 'bala inválida');
    const shot = { x, y, z, vx, vy, vz, am, wx, wz, at } as Record<string, number>;
    if (Math.hypot(wrapDelta(s.sx, shot.x), wrapDelta(s.sz, shot.z)) > SHOT_REACH || Math.abs(shot.y - s.sy) > SHOT_REACH) return;
    if (Math.hypot(shot.vx, shot.vy, shot.vz) > SHOT_SPEED_MAX || Math.hypot(shot.wx, shot.wz) > SHOT_WIND_MAX) return;
    const now = this.host.now();
    const lag = Math.max(0, Math.min(SHOT_LAG_MAX, now - shot.at));
    this.broadcast({ t: 'shot', from: p.info!.slot, x: wrap(shot.x), y: shot.y, z: wrap(shot.z), vx: shot.vx, vy: shot.vy, vz: shot.vz, am: shot.am, wx: shot.wx, wz: shot.wz, at: shot.at }, p.conn);

    // Alvos: os outros navios inteiros, levados pela velocidade até a hora do disparo
    const targets: HullTarget[] = [];
    const ids: ConnId[] = [];
    for (const q of this.peers.values()) {
      if (q === p || !q.info || !q.state || q.sunkAt !== null) continue;
      const dt = Math.min(1, Math.max(0, now - lag - q.stateAt) / 1000);
      const t = q.state;
      targets.push({ id: ids.length, x: wrap(t.sx + Math.sin(t.hd) * t.v * dt), y: t.sy, z: wrap(t.sz + Math.cos(t.hd) * t.v * dt), hd: t.hd, v: t.v });
      ids.push(q.conn);
    }
    // Corpos: quem está fora de navio (nadando ou em terra), vivo
    const bodies: BodyTarget[] = [];
    const bodyIds: ConnId[] = [];
    for (const q of this.peers.values()) {
      if (q === p || !q.info || !q.state || q.state.aboard !== NOT_ABOARD || q.bodyDeadAt !== null) continue;
      bodies.push({ id: bodyIds.length, x: wrap(q.state.px), y: q.state.py, z: wrap(q.state.pz) });
      bodyIds.push(q.conn);
    }
    if (!targets.length && !bodies.length) return;
    const r = traceShot(
      { x: wrap(shot.x), y: shot.y, z: wrap(shot.z) },
      { x: shot.vx, y: shot.vy, z: shot.vz },
      AMMO_CD[shot.am],
      { x: shot.wx, z: shot.wz },
      targets,
      0,
      15,
      // Chão: ilhas (sem edições) e ondas de repouso no relógio da sala, desde o instante do disparo
      (gx, gz, ft, gy) => groundHeightPure(gx, gz, waveTime((now - lag - this.epoch) / 1000 + ft), gy),
      bodies
    );
    if (r.body >= 0) {
      this.pending.push({ due: now - lag + r.t * 1000, target: bodyIds[r.body], person: true, by: p.info!.slot, am: shot.am, x: wrap(r.x), y: r.y, z: wrap(r.z) });
      return;
    }
    if (r.id < 0) return;
    this.pending.push({ due: now - lag + r.t * 1000, target: ids[r.id], by: p.info!.slot, am: shot.am, x: wrap(r.x), y: r.y, z: wrap(r.z) });
  }

  /** Ordem de tripulante: só vale a bordo do navio de outro (vivo); vai só ao dono, que a aplica no próprio navio. */
  private onCrewCmd(p: Peer, msg: unknown): void {
    if (!this.allow(p, 'crew')) return;
    const s = p.state;
    if (!s || p.sunkAt !== null || s.aboard === NOT_ABOARD || s.aboard === p.info!.slot) return;
    const host = this.bySlot(s.aboard);
    if (!host?.state || host.sunkAt !== null) return;
    const cmd = parseCrewCmd(msg);
    if (!cmd) return this.strike(p, 'ordem inválida');
    this.send(host.conn, { t: 'crewcmd', from: p.info!.slot, ...cmd });
  }

  /** Reparo do próprio navio: âncora lançada, quase parado e algo a consertar (casco primeiro, depois o velame). */
  private onRepair(p: Peer): void {
    if (!this.allow(p, 'repair')) return;
    const s = p.state;
    if (!s || p.sunkAt !== null || s.anchor < REPAIR_ANCHOR_MIN || Math.abs(s.v) > REPAIR_SPEED_MAX) return;
    if (p.hp < HULL_HP) p.hp = Math.min(HULL_HP, p.hp + REPAIR_HULL);
    else if (p.rig < RIG_MAX) p.rig = Math.min(RIG_MAX, p.rig + REPAIR_RIG);
    else return;
    this.broadcast({ t: 'cond', slot: p.info!.slot, hp: p.hp, rig: p.rig });
  }

  /**
   * Encalhe: o jogo avisa a velocidade do impacto; a sala só aceita com fundo raso sob o navio e velocidade possível
   * (a do último estado mais uma folga), calcula o dano com a mesma conta do jogo e afunda o navio se o casco zerar.
   */
  private onGround(p: Peer, impact: unknown): void {
    if (!this.allow(p, 'ground')) return;
    const s = p.state;
    if (!s || p.sunkAt !== null || typeof impact !== 'number' || !Number.isFinite(impact)) return;
    if (impact > Math.abs(s.v) + GROUND_SPEED_SLACK) return;
    const now = this.host.now();
    if (terrainHeightPure(s.sx, s.sz) < GROUND_DEPTH_MAX) return;
    const damage = groundDamage(impact);
    if (damage <= 0) return;
    p.hp = Math.max(0, p.hp - damage);
    const slot = p.info!.slot;
    if (p.hp === 0) {
      p.sunkAt = now;
      this.score(undefined, p, 'sink');
      this.broadcast({ t: 'hit', slot, by: slot, hp: 0, rig: p.rig, x: Math.round(s.sx * 100) / 100, y: s.sy, z: Math.round(s.sz * 100) / 100 });
    } else this.broadcast({ t: 'cond', slot, hp: p.hp, rig: p.rig });
  }

  /** Acertos que chegaram (dano e afundamento) e navios afundados que renascem. */
  private combat(now: number): void {
    if (this.pending.length) {
      const due = this.pending.filter((h) => h.due <= now);
      this.pending = this.pending.filter((h) => h.due > now);
      for (const h of due) {
        const q = this.peers.get(h.target);
        if (h.person) {
          if (!q?.info || q.bodyDeadAt !== null || q.state?.aboard !== NOT_ABOARD) continue;
          q.body = Math.max(0, q.body - BODY_DAMAGE[h.am]);
          q.bodyHitAt = now;
          if (q.body === 0) {
            q.bodyDeadAt = now;
            this.score(this.bySlot(h.by), q, 'kill');
          }
          const rr = (v: number) => Math.round(v * 100) / 100;
          this.broadcast({ t: 'phit', slot: q.info.slot, by: h.by, hp: q.body, x: rr(h.x), y: rr(h.y), z: rr(h.z) });
          continue;
        }
        if (!q?.info || q.sunkAt !== null) continue;
        q.hp = Math.max(0, q.hp - AMMO_HULL_DAMAGE[h.am]);
        q.rig = Math.max(0, q.rig - AMMO_RIG_DAMAGE[h.am]);
        if (q.hp === 0) {
          q.sunkAt = now;
          this.score(this.bySlot(h.by), q, 'sink');
        }
        const r = (v: number) => Math.round(v * 100) / 100;
        this.broadcast({ t: 'hit', slot: q.info.slot, by: h.by, hp: q.hp, rig: q.rig, x: r(h.x), y: r(h.y), z: r(h.z) });
      }
    }
    for (const q of this.peers.values()) {
      if (!q.info) continue;
      if (q.bodyDeadAt !== null && now - q.bodyDeadAt >= BODY_DEAD_MS) {
        q.bodyDeadAt = null;
        q.body = BODY_HP;
        // Renasce noutro lugar: o próximo salto é aceito
        q.respawnAt = -Infinity;
        this.broadcast({ t: 'previve', slot: q.info.slot });
      } else if (q.bodyDeadAt === null && q.body < BODY_HP && now - q.bodyHitAt >= BODY_HEAL_MS) q.body = BODY_HP;
    }
    for (const q of this.peers.values()) {
      if (q.info && q.sunkAt !== null && now - q.sunkAt >= SINK_MS) {
        q.sunkAt = null;
        q.hp = HULL_HP;
        q.rig = RIG_MAX;
        // O navio renasce noutro lugar: o próximo salto é aceito
        q.respawnAt = -Infinity;
        this.broadcast({ t: 'revive', slot: q.info.slot, hp: q.hp, rig: q.rig });
      }
    }
  }

  /** Vida do casco de quem está na vaga (para testes e quem hospeda). */
  hpOf(slot: number): number | null {
    return this.bySlot(slot)?.hp ?? null;
  }

  /** Quem fez e quem sofreu: o autor ganha o crédito só se o lado for outro; a vítima sempre conta a morte. */
  private score(by: Peer | undefined, victim: Peer, kind: 'sink' | 'kill'): void {
    victim.deaths++;
    this.fscore[victim.info!.faction][2]++;
    if (by?.info && by !== victim && by.info.faction !== victim.info!.faction) {
      if (kind === 'sink') by.sinks++;
      else by.kills++;
      this.fscore[by.info.faction][kind === 'sink' ? 0 : 1]++;
    }
    for (const q of [victim, by]) this.keepCareer(q);
    this.scoreDirty = true;
    this.dirty = true;
  }

  /** Guarda os pontos de quem tem identidade; passado `CAREER_MAX` jogadores, esquece os mais antigos. */
  private keepCareer(q: Peer | undefined): void {
    if (!q?.uid) return;
    delete this.career[q.uid];
    this.career[q.uid] = [q.sinks, q.kills, q.deaths];
    const keys = Object.keys(this.career);
    for (let i = 0; i < keys.length - CAREER_MAX; i++) delete this.career[keys[i]];
    this.careerDirty = true;
  }

  private scoreMsg(): ServerMsg {
    const rows: ScoreRow[] = [];
    for (const q of this.peers.values()) if (q.info) rows.push([q.info.slot, q.sinks, q.kills, q.deaths]);
    return { t: 'score', rows, f: this.fscore };
  }

  /** Pontos guardados de um id (testes e quem hospeda). */
  careerOf(uid: string): SideScore | null {
    return this.career[uid] ? ([...this.career[uid]] as SideScore) : null;
  }

  /** Placar dos lados (testes e quem hospeda). */
  sideScore(faction: Faction): SideScore {
    return [...this.fscore[faction]] as SideScore;
  }

  /** Vida do corpo (fora de navio) de quem está na vaga. */
  bodyOf(slot: number): number | null {
    return this.bySlot(slot)?.body ?? null;
  }

  /** Integridade do velame de quem está na vaga. */
  rigOf(slot: number): number | null {
    return this.bySlot(slot)?.rig ?? null;
  }

  private bySlot(slot: number): Peer | undefined {
    for (const q of this.peers.values()) if (q.info?.slot === slot) return q;
    return undefined;
  }

  /** Onde o jogador está no mundo: o personagem, o próprio navio a bordo, ou o navio de quem o leva (tripulante). */
  private where(s: NetState, slot: number): [number, number] {
    if (s.aboard === NOT_ABOARD) return [s.px, s.pz];
    const host = s.aboard === slot ? undefined : this.bySlot(s.aboard)?.state;
    return host ? [host.sx, host.sz] : [s.sx, s.sz];
  }

  /** Limite de mensagens por segundo; o que passa é descartado em silêncio. */
  private allow(p: Peer, kind: 'state' | 'terrain' | 'fx' | 'shot' | 'peek' | 'repair' | 'ground' | 'crew'): boolean {
    const sec = Math.floor(this.host.now() / 1000);
    if (p.bucket.t !== sec) p.bucket = { t: sec, state: 0, terrain: 0, fx: 0, shot: 0, peek: 0, repair: 0, ground: 0, crew: 0 };
    return ++p.bucket[kind] <= RATE[kind];
  }

  private strike(p: Peer, why: string): void {
    this.send(p.conn, { t: 'error', code: 'bad', msg: why });
    if (++p.strikes >= MAX_STRIKES) {
      this.host.close(p.conn, CLOSE.bad, 'mensagens inválidas');
      this.closed(p.conn);
    }
  }

  private reject(p: Peer, code: 'full' | 'version' | 'world' | 'bad' | 'faction_full' | 'name_taken', msg: string, close: number, counts?: FactionCounts): void {
    this.send(p.conn, counts ? { t: 'error', code, msg, counts } : { t: 'error', code, msg });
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

/** Nome limpo (o mesmo limite e a mesma regra do jogo, `cleanPlayerName`): vazio vira "Pirata" ou "Marinheiro". */
export function cleanName(name: unknown, faction: Faction = 'pirata'): string {
  return cleanPlayerName(name, faction);
}

/** Confere uma lista de células de terreno: formato, alcance a partir do jogador e limites (os valores são presos). */
function cells(list: unknown, size: number, [px, pz]: [number, number]): TerrainCell[] | null {
  if (!Array.isArray(list)) return null;
  const out: TerrainCell[] = [];
  for (const c of list) {
    if (!Array.isArray(c) || c.length !== 4 || !c.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    const [raw, d, dirt, burn] = c as number[];
    if (!Number.isInteger(raw) || raw < 0) return null;
    const [i, j] = cellIndex(raw);
    // Alcance pela menor diferença (as duas imagens da célula dão o mesmo); a chave guardada é a canônica
    if (Math.hypot(wrapDelta(px, i * size), wrapDelta(pz, j * size)) > TERRAIN_REACH) return null;
    const key = cellKey(i, j, cellsPer(size));
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    out.push([key, clamp(d, TERRAIN_LIMITS.dMin, TERRAIN_LIMITS.dMax), clamp(dirt, 0, 1), clamp(burn, 0, 1)]);
  }
  return out;
}

/** Chave de célula levada à forma canônica (módulo `n` células em volta do mundo). */
function rekey(key: number, n: number): number {
  const [i, j] = cellIndex(key);
  return cellKey(i, j, n);
}
