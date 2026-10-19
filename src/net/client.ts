import {
  BIN,
  decodeStates,
  encodeState,
  BODY_HEAL_MS,
  BODY_HP,
  HULL_HP,
  RIG_MAX,
  NOT_ABOARD,
  PROTOCOL_VERSION,
  type Shot,
  type FxKind,
  type NetState,
  type PlayerInfo,
  type ServerMsg,
  type TerrainCell,
  type WorldData,
  type CrewCmd,
  type SideScore,
  type Weather,
} from './protocol';
import { nearestImage, WORLD_SIZE, wrap } from '../core/torus';
import { countFactions, type Faction, type FactionCounts } from './faction';
import { dataBytes, netKind, netStats, noteNetIn, noteNetOut, type NetKind } from '../debug/offLoop';

/**
 * Conexão do jogo com o servidor (`/ws` no mesmo endereço da página): apresentação com nome, relógio sincronizado por
 * ping/pong, envio do próprio estado ~12 vezes por segundo e os estados dos outros guardados para a suavização.
 * Tudo que é do navegador (WebSocket, relógio, timers) entra por `NetDeps`, para os testes usarem um falso.
 */

export type NetStatus = 'off' | 'connecting' | 'online';

/** O mínimo do WebSocket que o cliente usa. */
export interface SocketLike {
  binaryType: string;
  readyState: number;
  send(data: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
  onerror: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
}

export interface NetDeps {
  socket(url: string): SocketLike;
  /** Hora local em ms (monótona). */
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
  /** Estado do próprio navio e personagem; `slot` é a própria vaga (para `aboard`). */
  readLocal(slot: number): NetState;
  /**
   * Mundo em toro: posição (quadro local, contínuo) do próprio navio. A rede é canônica; toda coordenada que chega é levada
   * à imagem mais perto desta (ou da amostra anterior do mesmo jogador) na entrada. Sem isto, chega como veio.
   */
  frame?: { px: number; pz: number };
  /** Identidade assinada da sala: o token guardado no aparelho e como guardar o novo que a sala emitir. */
  token?: { get(): string | null; set(t: string): void };
}

/** Intervalo (ms) entre os estados mandados (~12 Hz). */
export const SEND_MS = 83;
/** Atraso (ms) da suavização: mostra os outros um pouco no passado, entre dois estados recebidos. */
export const INTERP_DELAY = 120;
/** Além do último estado, segue pela velocidade no máximo por tanto tempo (ms). */
const EXTRAPOLATE_MAX = 250;
/** Estados guardados por jogador (1,5 s a 10 por segundo). */
const BUFFER_MAX = 15;
/** Amostras do relógio (a mediana vale) e intervalo entre pings depois das primeiras. */
const CLOCK_SAMPLES = 7;
const PING_FAST_MS = 300;
const PING_MS = 10_000;
/** Amostra anterior do mesmo jogador só serve de referência de imagem se for mais nova que isto (ms do servidor). */
const PREV_REF_MS = 1000;
/** Espera para reconectar: dobra a cada falha, até o teto. */
const RETRY_MIN = 1_000;
const RETRY_MAX = 30_000;

export interface RemotePlayer {
  slot: number;
  name: string;
  faction: Faction;
  /** Estado suavizado (null se ainda não chegou nenhum). */
  s: NetState | null;
}

interface Sample {
  t: number;
  s: NetState;
}

export class NetClient {
  status: NetStatus = 'off';
  /** Própria vaga e quem está na sala (inclusive o próprio jogador). */
  slot = -1;
  players: PlayerInfo[] = [];
  /** Início do relógio do mar da sala (ms do servidor). */
  epoch = 0;
  /** Quantas vezes já tentou reconectar seguidas. */
  retries = 0;

  private ws: SocketLike | null = null;
  private running = false;
  private offset = 0;
  private offsets: number[] = [];
  private buffers = new Map<number, Sample[]>();
  private sendTimer: unknown = null;
  private pingTimer: unknown = null;
  private retryTimer: unknown = null;
  private respawn = false;
  /**
   * Com isto ligado, depois de cada entrada o próprio estado só começa a ir quando o jogo avisa (`markPlaced`) que já
   * pôs o navio na vaga dele: assim ninguém vê, por um instante, o navio de quem entra em cima do seu no píer (e a
   * colisão empurra o seu para longe).
   */
  holdUntilPlaced = false;
  private placed = false;
  private listeners = new Set<() => void>();

  /** Conta as entradas na sala: muda a cada `welcome` (o mundo da sala deve ser aplicado de novo). */
  session = 0;
  /** Espelho do terreno da sala (o que veio ao entrar, mais o que mudou depois, inclusive o que este jogador mandou). */
  private readonly worldCoarse = new Map<number, TerrainCell>();
  private readonly worldFine = new Map<number, TerrainCell>();

  /** Células de terreno que outro jogador mudou. */
  onTerrain: ((coarse: TerrainCell[], fine: TerrainCell[], from: number) => void) | null = null;
  /** Vida do casco de cada vaga (a sala decide; sem entrada, cheia). */
  readonly hp = new Map<number, number>();
  /** Vida do corpo do próprio jogador (a sala decide; volta a 100 sem levar bala por `BODY_HEAL_MS`). */
  private bodyHp = BODY_HP;
  private bodyHitAt = 0;
  /** Vida do corpo dos outros (só quem levou bala; some sem entrada = cheia) e quando foi o último tiro. */
  private readonly bodies = new Map<number, { hp: number; at: number }>();
  /** Vida do corpo de outra vaga agora (0..100): volta a cheia sem levar bala por `BODY_HEAL_MS`, como a da sala. */
  bodyOfSlot(slot: number): number {
    if (slot === this.slot) return this.bodyOf();
    const b = this.bodies.get(slot);
    if (!b) return BODY_HP;
    if (b.hp > 0 && this.deps.now() - b.at >= BODY_HEAL_MS) {
      this.bodies.delete(slot);
      return BODY_HP;
    }
    return b.hp;
  }
  /** Vida do corpo do próprio jogador agora (0..100). */
  bodyOf(): number {
    if (this.bodyHp > 0 && this.bodyHp < BODY_HP && this.deps.now() - this.bodyHitAt >= BODY_HEAL_MS) this.bodyHp = BODY_HP;
    return this.bodyHp;
  }
  /** Clima que a sala decidiu (null antes de entrar): vento e mar de todos. */
  weather: Weather | null = null;
  /** Placar: por vaga [navios, abates, mortes] e totais de cada lado (a sala manda). */
  readonly scoreRows = new Map<number, [number, number, number]>();
  scoreSides: Record<Faction, SideScore> = { pirata: [0, 0, 0], marinha: [0, 0, 0] };
  /** Integridade do velame de cada vaga (idem). */
  readonly rig = new Map<number, number>();
  /** Bala de outro jogador (só para mostrar). */
  onShot: ((s: Shot, from: number) => void) | null = null;
  /** Um navio (inclusive o próprio) levou uma bala; `hp` 0 é afundando; `rig` é o velame que sobrou. */
  onHit: ((slot: number, hp: number, by: number, x: number, y: number, z: number, rig: number) => void) | null = null;
  /** Ordem de um tripulante a bordo do próprio navio. */
  onCrewCmd: ((from: number, cmd: CrewCmd) => void) | null = null;
  /** Alguém fora de navio (nadando ou em terra) levou uma bala; `hp` 0 é morto. */
  onPersonHit: ((slot: number, hp: number, by: number, x: number, y: number, z: number) => void) | null = null;
  /** Quem morreu fora de navio renasceu. */
  onPersonRevive: ((slot: number) => void) | null = null;
  /** Um navio afundado renasceu com a vida cheia. */
  onRevive: ((slot: number) => void) | null = null;
  /** Efeito de ferramenta de outro jogador (estouro, pá, picareta). */
  onFx: ((k: FxKind, x: number, y: number, z: number, from: number) => void) | null = null;

  constructor(
    private readonly url: string,
    private readonly deps: NetDeps,
    public name: string,
    public faction: Faction = 'pirata'
  ) {}

  /** Vaga do píer do próprio lado nesta entrada (a sala decide; -1 sem entrada). */
  berth = -1;
  /** A sala recusou a entrada (lado cheio): o cliente para de tentar e a tela de início volta. */
  rejected:
    | { code: 'faction_full'; counts: FactionCounts }
    | { code: 'version' | 'world' | 'name_taken'; msg: string }
    | null = null;

  /** Jogadores de cada lado na sala (com o próprio). */
  counts(): FactionCounts {
    return countFactions(this.players);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.rejected = null;
    this.connect();
  }

  stop(): void {
    this.running = false;
    this.deps.clearTimeout(this.retryTimer);
    this.drop();
    this.ws?.close(1000, 'saiu');
    this.ws = null;
    this.setStatus('off');
  }

  /** Troca o nome: a sala só lê o nome na apresentação, então reconecta. */
  setName(name: string): void {
    this.name = name;
    if (this.running && this.ws) this.ws.close(1000, 'novo nome');
  }

  /** O próximo estado leva o aviso de renascimento (a posição pode saltar). */
  markRespawn(): void {
    this.respawn = true;
  }

  /** O navio já está na vaga de partida desta entrada: o próprio estado pode começar a ir. */
  markPlaced(): void {
    this.placed = true;
  }

  /** Manda células de terreno mudadas pelo próprio jogador (valores absolutos); false sem conexão. */
  sendTerrain(coarse: TerrainCell[], fine: TerrainCell[]): boolean {
    if (!this.ws || this.status !== 'online') return false;
    send(this.ws, JSON.stringify({ t: 'terrain', coarse, fine }));
    this.mergeWorld(coarse, fine);
    return true;
  }

  /** O terreno da sala como está agora (para aplicar inteiro: ao entrar ou quando o terreno local é recriado). */
  worldSnapshot(): WorldData {
    return { edits: [...this.worldCoarse.values()], fine: [...this.worldFine.values()] };
  }

  private mergeWorld(coarse: readonly TerrainCell[], fine: readonly TerrainCell[]): void {
    for (const c of coarse) this.worldCoarse.set(c[0], c);
    for (const c of fine) this.worldFine.set(c[0], c);
  }

  /** Manda um efeito de ferramenta para os outros verem e ouvirem. */
  sendFx(k: FxKind, x: number, y: number, z: number): void {
    if (!this.ws || this.status !== 'online') return;
    const r = (v: number) => Math.round(v * 100) / 100;
    // Saída canônica (a sala e os outros trabalham em [-W/2, W/2))
    send(this.ws, JSON.stringify({ t: 'fx', k, x: r(wrap(x)), y: r(y), z: r(wrap(z)) }));
  }

  /** Vida do casco da vaga (a própria, sem argumento). */
  hpOf(slot = this.slot): number {
    return this.hp.get(slot) ?? HULL_HP;
  }

  /** Integridade do velame da vaga (a própria, sem argumento). */
  rigOf(slot = this.slot): number {
    return this.rig.get(slot) ?? RIG_MAX;
  }

  /** Manda uma bala disparada pelo próprio navio (boca do canhão, velocidade, munição e vento); false sem conexão. */
  sendShot(x: number, y: number, z: number, vx: number, vy: number, vz: number, am: number, wx: number, wz: number): boolean {
    const at = this.serverNow();
    if (!this.ws || at === null || this.hpOf() <= 0) return false;
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const shot: Shot = { x: r(wrap(x)), y: r(y), z: r(wrap(z)), vx: r(vx), vy: r(vy), vz: r(vz), am, wx: r(wx), wz: r(wz), at: Math.round(at) };
    send(this.ws, JSON.stringify({ t: 'shot', ...shot }));
    return true;
  }

  /** Pede um passo de reparo do próprio navio; false sem conexão. */
  sendRepair(): boolean {
    if (!this.ws || this.status !== 'online') return false;
    send(this.ws, JSON.stringify({ t: 'repair' }));
    return true;
  }

  /** Avisa que o próprio navio bateu no fundo com esta velocidade de impacto (m/s); false sem conexão. */
  sendGround(impact: number): boolean {
    if (!this.ws || this.status !== 'online') return false;
    send(this.ws, JSON.stringify({ t: 'ground', impact: Math.round(impact * 100) / 100 }));
    return true;
  }

  /** Manda uma ordem de tripulante ao dono do navio em que está a bordo; false sem conexão. */
  sendCrewCmd(cmd: CrewCmd): boolean {
    if (!this.ws || this.status !== 'online') return false;
    send(this.ws, JSON.stringify({ t: 'crewcmd', ...cmd }));
    return true;
  }

  /** Hora do servidor (ms) agora, ou null sem conexão. */
  serverNow(): number | null {
    return this.status === 'online' ? this.deps.now() + this.offset : null;
  }

  /** Segundos desde o início do relógio do mar da sala, ou null sem conexão. */
  seaTime(): number | null {
    const now = this.serverNow();
    return now === null ? null : (now - this.epoch) / 1000;
  }

  private readonly remoteOut: RemotePlayer[] = [];
  private readonly remotePool = new Map<number, RemotePlayer>();

  /** Os outros jogadores, com o estado suavizado `delay` ms no passado (hora do servidor). */
  remotePlayers(delay = INTERP_DELAY): RemotePlayer[] {
    const now = this.serverNow();
    // Reaproveita a lista e os objetos por vaga: sem alocação por quadro (o resultado vale até a próxima chamada)
    const out = this.remoteOut;
    out.length = 0;
    for (const p of this.players) {
      if (p.slot === this.slot) continue;
      const buf = this.buffers.get(p.slot);
      let r = this.remotePool.get(p.slot);
      if (!r) {
        r = { slot: p.slot, name: p.name, faction: p.faction, s: null };
        this.remotePool.set(p.slot, r);
      }
      r.name = p.name;
      r.faction = p.faction;
      if (now !== null && buf?.length) {
        r.s = sampleAt(buf, now - delay, r.s ?? ({} as NetState));
      } else {
        r.s = null;
      }
      out.push(r);
    }
    if (this.remotePool.size > this.players.length + 8) {
      const live = new Set(this.players.map((p) => p.slot));
      for (const k of this.remotePool.keys()) if (!live.has(k)) this.remotePool.delete(k);
    }
    return out;
  }

  /** Avisa quando muda o status ou a lista de jogadores (para a interface). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    netStats.remote = this.slot >= 0 ? Math.max(0, this.players.length - 1) : 0;
    for (const fn of this.listeners) fn();
  }

  private setStatus(s: NetStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.emit();
  }

  private connect(): void {
    if (!this.running) return;
    this.setStatus('connecting');
    let ws: SocketLike;
    try {
      ws = this.deps.socket(this.url);
    } catch {
      return this.retry();
    }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => send(ws, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, w: WORLD_SIZE, name: this.name, faction: this.faction, token: this.deps.token?.get() ?? undefined }));
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.drop();
      if (this.running) this.retry();
    };
  }

  private retry(): void {
    this.setStatus('connecting');
    const wait = Math.min(RETRY_MAX, RETRY_MIN * 2 ** this.retries);
    this.retries++;
    this.retryTimer = this.deps.setTimeout(() => this.connect(), wait);
  }

  /** Esquece a sessão atual (timers, jogadores, estados). */
  private drop(): void {
    this.deps.clearTimeout(this.sendTimer);
    this.deps.clearTimeout(this.pingTimer);
    this.sendTimer = this.pingTimer = null;
    this.slot = -1;
    this.berth = -1;
    this.players = [];
    this.buffers.clear();
    this.hp.clear();
    this.offsets = [];
    if (this.status === 'online') this.setStatus('connecting');
  }

  /** Trata uma mensagem medindo o tempo gasto (por tipo) para o painel de desempenho: só contadores, sem alocar. */
  private onMessage(data: unknown): void {
    const t0 = performance.now();
    const kind = this.dispatch(data);
    noteNetIn(kind, dataBytes(data), performance.now() - t0);
  }

  private dispatch(data: unknown): NetKind {
    if (typeof data !== 'string') {
      const b = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (b && b[0] === BIN.states) {
        this.onStates(b);
        return 'states';
      }
      return 'bin';
    }
    let msg: ServerMsg;
    try {
      msg = JSON.parse(data) as ServerMsg;
    } catch {
      return 'outro';
    }
    this.handle(msg);
    return netKind(msg.t);
  }

  private handle(msg: ServerMsg): void {
    switch (msg.t) {
      case 'welcome':
        if (msg.worldSize !== WORLD_SIZE) {
          // Sala com outro tamanho de mundo: as posições não batem, então nem entra
          this.reject({ code: 'world', msg: `Esta sala tem um mundo de ${msg.worldSize} m e o jogo, de ${WORLD_SIZE} m. Atualize a página.` });
          break;
        }
        this.slot = msg.slot;
        this.placed = false;
        this.epoch = msg.epoch;
        this.berth = msg.me.berth;
        this.rejected = null;
        this.players = [...msg.players.map(({ slot, name, faction, berth }) => ({ slot, name, faction, berth })), { ...msg.me, slot: msg.slot }].sort(
          (a, b) => a.slot - b.slot
       );
        this.weather = msg.weather ?? null;
        this.bodyHp = BODY_HP;
        if (msg.token) this.deps.token?.set(msg.token);
        this.hp.clear();
        this.rig.clear();
        for (const p of msg.players) {
          if (typeof p.hp === 'number') this.hp.set(p.slot, p.hp);
          if (typeof p.rig === 'number') this.rig.set(p.slot, p.rig);
        }
        // Primeira estimativa do relógio (sem contar a ida); os pings refinam
        this.offset = msg.now - this.deps.now();
        this.retries = 0;
        this.worldCoarse.clear();
        this.worldFine.clear();
        this.mergeWorld(msg.world.edits, msg.world.fine);
        this.session++;
        this.setStatus('online');
        this.emit();
        this.ping(0);
        this.sendLoop();
        break;
      case 'join':
        this.players = [...this.players.filter((p) => p.slot !== msg.p.slot), msg.p].sort((a, b) => a.slot - b.slot);
        this.hp.delete(msg.p.slot);
        this.rig.delete(msg.p.slot);
        this.emit();
        break;
      case 'leave':
        this.players = this.players.filter((p) => p.slot !== msg.slot);
        this.buffers.delete(msg.slot);
        this.hp.delete(msg.slot);
        this.rig.delete(msg.slot);
        this.emit();
        break;
      case 'pong':
        this.onPong(msg.c, msg.s);
        break;
      case 'terrain':
        this.mergeWorld(msg.coarse, msg.fine);
        this.onTerrain?.(msg.coarse, msg.fine, msg.from);
        break;
      case 'fx':
        this.onFx?.(msg.k, this.localX(msg.x), msg.y, this.localZ(msg.z), msg.from);
        break;
      case 'shot': {
        const { t: _t, from, ...shot } = msg;
        shot.x = this.localX(shot.x);
        shot.z = this.localZ(shot.z);
        this.onShot?.(shot, from);
        break;
      }
      case 'hit':
        this.hp.set(msg.slot, msg.hp);
        this.rig.set(msg.slot, msg.rig);
        this.onHit?.(msg.slot, msg.hp, msg.by, this.localX(msg.x), msg.y, this.localZ(msg.z), msg.rig);
        this.emit();
        break;
      case 'weather': {
        const { t: _t, ...w } = msg;
        this.weather = w;
        this.emit();
        break;
      }
      case 'score':
        this.scoreRows.clear();
        for (const [slot, a, b, d] of msg.rows) this.scoreRows.set(slot, [a, b, d]);
        this.scoreSides = msg.f;
        this.emit();
        break;
      case 'crewcmd': {
        const { t: _t, from, ...cmd } = msg;
        this.onCrewCmd?.(from, cmd as CrewCmd);
        break;
      }
      case 'phit':
        if (msg.slot === this.slot) {
          this.bodyHp = msg.hp;
          this.bodyHitAt = this.deps.now();
        } else this.bodies.set(msg.slot, { hp: msg.hp, at: this.deps.now() });
        this.onPersonHit?.(msg.slot, msg.hp, msg.by, this.localX(msg.x), msg.y, this.localZ(msg.z));
        break;
      case 'previve':
        if (msg.slot === this.slot) this.bodyHp = BODY_HP;
        else this.bodies.delete(msg.slot);
        this.onPersonRevive?.(msg.slot);
        break;
      case 'cond':
        this.hp.set(msg.slot, msg.hp);
        this.rig.set(msg.slot, msg.rig);
        this.emit();
        break;
      case 'revive':
        this.hp.set(msg.slot, msg.hp);
        this.rig.set(msg.slot, msg.rig);
        this.onRevive?.(msg.slot);
        this.emit();
        break;
      case 'error':
        if (msg.code === 'version' || msg.code === 'world') {
          this.reject({ code: msg.code, msg: msg.code === 'world' ? 'Esta sala tem outro tamanho de mundo. Atualize a página.' : 'Versão do jogo diferente da sala. Atualize a página.' });
          break;
        }
        if (msg.code === 'name_taken') {
          this.reject({ code: 'name_taken', msg: 'Este nome já é de outro jogador. Escolha outro nome.' });
          break;
        }
        if (msg.code === 'faction_full') {
          // Lado cheio: não adianta reconectar sozinho; quem joga escolhe o outro lado ou espera
          this.rejected = { code: 'faction_full', counts: msg.counts ?? { pirata: 0, marinha: 0 } };
          this.stop();
          this.emit();
          break;
        }
        console.warn(`servidor: ${msg.msg}`);
        break;
    }
  }

  /** Recusa definitiva (versão ou mundo diferentes): para de tentar e avisa a interface. */
  private reject(r: { code: 'version' | 'world' | 'name_taken'; msg: string }): void {
    this.rejected = r;
    this.stop();
    this.emit();
  }

  /** Coordenada canônica recebida levada à imagem mais perto do próprio navio (quadro local, contínuo). */
  private localX(x: number): number {
    return this.imageNear(x, 'px');
  }

  private localZ(z: number): number {
    return this.imageNear(z, 'pz');
  }

  /**
   * Imagem de `v` mais perto do próprio navio no eixo `axis`. Se ela fica a mais de W/4 dele (a decisão entre duas
   * imagens quase empata e nada aí aparece nem chega pela sala, que só manda quem está a 700 m), vale a mais perto de
   * `prev`, a amostra anterior do mesmo jogador, para a sequência não saltar W.
   */
  private imageNear(v: number, axis: 'px' | 'pz', prev?: number): number {
    const ref = this.deps.frame?.[axis];
    if (ref === undefined) return prev === undefined ? v : nearestImage(v, prev);
    const local = nearestImage(v, ref);
    return prev !== undefined && Math.abs(local - ref) > WORLD_SIZE / 4 ? nearestImage(v, prev) : local;
  }

  /** Depois de um rebase do quadro local (subtraiu dx, dz de tudo): os buffers dos outros seguem no mesmo quadro. */
  rebase(dx: number, dz: number): void {
    for (const buf of this.buffers.values()) {
      for (const { s } of buf) {
        s.sx -= dx;
        s.sz -= dz;
        if (s.aboard === NOT_ABOARD) {
          s.px -= dx;
          s.pz -= dz;
        }
      }
    }
  }

  private ping(n: number): void {
    if (!this.ws || this.status !== 'online') return;
    send(this.ws, JSON.stringify({ t: 'ping', c: this.deps.now() }));
    this.pingTimer = this.deps.setTimeout(() => this.ping(n + 1), n < CLOCK_SAMPLES - 1 ? PING_FAST_MS : PING_MS);
  }

  /** Hora do servidor menos a local, supondo ida e volta iguais; a mediana das últimas amostras ignora picos. */
  private onPong(c: number, s: number): void {
    const now = this.deps.now();
    if (typeof c !== 'number' || typeof s !== 'number' || c > now) return;
    this.offsets.push(s - (c + now) / 2);
    if (this.offsets.length > CLOCK_SAMPLES) this.offsets.shift();
    this.offset = median(this.offsets);
  }

  private sendLoop(): void {
    if (!this.ws || this.status !== 'online') return;
    if (this.holdUntilPlaced && !this.placed) {
      this.sendTimer = this.deps.setTimeout(() => this.sendLoop(), SEND_MS);
      return;
    }
    const s = this.deps.readLocal(this.slot);
    if (this.respawn) {
      s.mode |= 0x80;
      this.respawn = false;
    }
    send(this.ws, encodeState(s));
    this.sendTimer = this.deps.setTimeout(() => this.sendLoop(), SEND_MS);
  }

  private onStates(b: Uint8Array): void {
    const m = decodeStates(b);
    if (!m) return;
    for (const { slot, s } of m.list) {
      if (slot === this.slot) continue;
      let buf = this.buffers.get(slot);
      if (!buf) this.buffers.set(slot, (buf = []));
      const last = buf.length ? buf[buf.length - 1] : null;
      if (last && last.t >= m.now) continue;
      // Posição canônica -> quadro local, uma vez, aqui. Referência: o próprio navio (um teleporte do outro, ou do
      // próprio jogador, cai na imagem certa). Só no que está longe demais para a imagem mais perto ser segura (perto
      // de W/2) vale a amostra anterior do mesmo jogador: sequência contínua, a emenda nunca vira salto de 8 km.
      const prev = last && m.now - last.t < PREV_REF_MS ? last.s : null;
      s.sx = this.imageNear(s.sx, 'px', prev?.sx);
      s.sz = this.imageNear(s.sz, 'pz', prev?.sz);
      if (s.aboard === NOT_ABOARD) {
        // A pé: o ponto do mundo perto do navio de quem vê
        const pp = prev && prev.aboard === NOT_ABOARD ? prev : null;
        s.px = this.imageNear(s.px, 'px', pp?.px);
        s.pz = this.imageNear(s.pz, 'pz', pp?.pz);
      }
      buf.push({ t: m.now, s });
      if (buf.length > BUFFER_MAX) buf.shift();
    }
  }
}

/** Manda pelo socket contando mensagens e bytes (painel de desempenho). */
function send(ws: SocketLike, data: string | Uint8Array): void {
  noteNetOut(dataBytes(data));
  ws.send(data);
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Interpola ângulos pelo lado mais curto. */
const lerpAng = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Estado no instante `t` (hora do servidor): entre os dois que o cercam; depois do último, segue pela velocidade. */
export function sampleAt(buf: { t: number; s: NetState }[], t: number, out: NetState = {} as NetState): NetState {
  if (t <= buf[0].t) return Object.assign(out, buf[0].s);
  for (let i = 1; i < buf.length; i++) {
    const a = buf[i - 1];
    const b = buf[i];
    if (t > b.t) continue;
    const k = (t - a.t) / (b.t - a.t);
    // Mudou de modo ou de navio: sem mistura (as coordenadas do personagem mudam de base)
    if (a.s.mode !== b.s.mode || a.s.aboard !== b.s.aboard) return Object.assign(out, k < 0.5 ? a.s : b.s);
    out.sx = lerp(a.s.sx, b.s.sx, k);
    out.sz = lerp(a.s.sz, b.s.sz, k);
    out.sy = lerp(a.s.sy, b.s.sy, k);
    out.hd = lerpAng(a.s.hd, b.s.hd, k);
    out.v = lerp(a.s.v, b.s.v, k);
    out.heel = lerpAng(a.s.heel, b.s.heel, k);
    out.pitch = lerpAng(a.s.pitch, b.s.pitch, k);
    out.sail = lerp(a.s.sail, b.s.sail, k);
    out.helm = lerp(a.s.helm, b.s.helm, k);
    out.anchor = lerp(a.s.anchor, b.s.anchor, k);
    out.mode = b.s.mode;
    out.aboard = b.s.aboard;
    out.px = lerp(a.s.px, b.s.px, k);
    out.py = lerp(a.s.py, b.s.py, k);
    out.pz = lerp(a.s.pz, b.s.pz, k);
    out.yaw = lerpAng(a.s.yaw, b.s.yaw, k);
    return out;
  }
  const last = buf[buf.length - 1];
  const dt = Math.min(t - last.t, EXTRAPOLATE_MAX) / 1000;
  const s = Object.assign(out, last.s);
  // Rumo 0 anda para +Z (sin -> X, cos -> Z), como na física do navio
  s.sx += Math.sin(s.hd) * s.v * dt;
  s.sz += Math.cos(s.hd) * s.v * dt;
  return s;
}

/** Endereço do WebSocket: `VITE_SERVER_URL` (http(s) ou ws(s)) ou `/ws` no mesmo endereço da página. */
export function serverUrl(loc: { protocol: string; host: string }, override?: string, room?: string): string | null {
  let base: string;
  if (override) {
    base = override.replace(/^http/, 'ws').replace(/\/+$/, '');
    if (!/\/ws$/.test(base)) base += '/ws';
  } else {
    if (loc.protocol !== 'http:' && loc.protocol !== 'https:') return null;
    base = `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws`;
  }
  return room ? `${base}?room=${encodeURIComponent(room)}` : base;
}
