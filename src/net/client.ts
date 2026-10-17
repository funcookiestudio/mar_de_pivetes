import { decodeStates, PROTOCOL_VERSION, type NetState, type PlayerInfo, type ServerMsg } from './protocol';

/**
 * Rede no jogo: conecta na sala do servidor (`/ws`, no mesmo endereço da página), se apresenta, mantém o relógio igual
 * ao do servidor (ondas, vento e hora do dia saem dele, então todos veem o mesmo mar) e guarda quem está online e o
 * último estado de cada jogador. Sem servidor (arquivo único, `vite dev`), tenta poucas vezes, desiste em silêncio e o
 * jogo segue sozinho como sempre.
 */

/** O pedaço do `WebSocket` que o cliente usa (para trocar por um de mentira nos testes). */
export interface SocketLike {
  binaryType: string;
  readyState: number;
  send(data: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: (() => void) | null;
}

export type NetStatus = 'off' | 'connecting' | 'online' | 'failed';

/** Estado mais recente de outro jogador, com a hora do servidor em que chegou. */
export interface RemotePlayer {
  info: PlayerInfo;
  state: NetState | null;
  at: number;
}

/** Relógio do servidor: guarda a diferença entre a hora dele e a daqui, medida pela troca de ping e pong. */
export class ClockSync {
  /** Hora do servidor menos a hora local (ms). */
  offset = 0;
  /** Ida e volta (ms) da melhor amostra; Infinity antes da primeira medida. */
  rtt = Infinity;
  ready = false;
  private readonly samples: { rtt: number; off: number }[] = [];

  /** Uma medida: `sent`/`recv` na hora local, `server` a hora do servidor quando ele respondeu. */
  add(sent: number, recv: number, server: number): void {
    const rtt = Math.max(0, recv - sent);
    this.samples.push({ rtt, off: server + rtt / 2 - recv });
    if (this.samples.length > 8) this.samples.shift();
    // A amostra de menor ida e volta é a menos distorcida pela rede
    const best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.offset = best.off;
    this.rtt = best.rtt;
    this.ready = true;
  }

  serverNow(local: number): number {
    return local + this.offset;
  }
}

export interface NetOptions {
  url: string;
  name: string;
  createSocket?: (url: string) => SocketLike;
  /** Hora local em ms (monotônica). */
  now?: () => number;
}

/** Tentativas seguidas sem nunca ter conectado antes de desistir (sem servidor por perto). */
const MAX_FIRST_TRIES = 3;
const PING_EVERY = 5_000;
const DEAD_AFTER = 15_000;

export class NetClient {
  status: NetStatus = 'off';
  slot = -1;
  /** Início do relógio do mar da sala (hora do servidor, ms). */
  epoch = 0;
  readonly clock = new ClockSync();
  readonly remotes = new Map<number, RemotePlayer>();
  /** Mensagem do servidor quando recusa (sala cheia, versão diferente). */
  error = '';

  private sock: SocketLike | null = null;
  private tries = 0;
  private everOnline = false;
  private stopped = true;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pinger: ReturnType<typeof setInterval> | null = null;
  private lastPong = 0;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;

  constructor(private readonly opts: NetOptions) {
    this.now = opts.now ?? (() => performance.now());
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Quem está online, contando com você. */
  get onlineCount(): number {
    return this.status === 'online' ? this.remotes.size + 1 : 0;
  }

  /** Segundos do relógio do mar da sala (ondas, vento, hora do dia), ou null se ainda não há relógio. */
  seaTime(): number | null {
    if (this.status !== 'online' || !this.clock.ready) return null;
    return (this.clock.serverNow(this.now()) - this.epoch) / 1000;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.tries = 0;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.cleanup();
    this.set('off');
  }

  private connect(): void {
    this.set('connecting');
    let sock: SocketLike;
    try {
      sock = (this.opts.createSocket ?? ((u) => new WebSocket(u) as unknown as SocketLike))(this.opts.url);
    } catch {
      return this.dropped(0);
    }
    sock.binaryType = 'arraybuffer';
    this.sock = sock;
    sock.onopen = () => sock.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: this.opts.name }));
    sock.onmessage = (e) => this.onMessage(e.data);
    sock.onclose = (e) => {
      if (this.sock === sock) this.dropped(e.code);
    };
    sock.onerror = () => {};
  }

  private onMessage(data: unknown): void {
    if (typeof data !== 'string') {
      const d = decodeStates(new Uint8Array(data as ArrayBuffer));
      if (!d) return;
      for (const { slot, s } of d.list) {
        const r = this.remotes.get(slot);
        if (r) {
          r.state = s;
          r.at = d.now;
        }
      }
      return;
    }
    let msg: ServerMsg;
    try {
      msg = JSON.parse(data) as ServerMsg;
    } catch {
      return;
    }
    switch (msg.t) {
      case 'welcome': {
        this.slot = msg.slot;
        this.epoch = msg.epoch;
        // Primeira estimativa, supondo rede instantânea; os pings afinam
        this.clock.add(this.now(), this.now(), msg.now);
        this.remotes.clear();
        for (const p of msg.players) this.remotes.set(p.slot, { info: p, state: null, at: 0 });
        this.everOnline = true;
        this.tries = 0;
        this.error = '';
        this.lastPong = this.now();
        this.startPinging();
        this.set('online');
        break;
      }
      case 'join':
        this.remotes.set(msg.p.slot, { info: msg.p, state: null, at: 0 });
        this.changed();
        break;
      case 'leave':
        this.remotes.delete(msg.slot);
        this.changed();
        break;
      case 'pong':
        this.lastPong = this.now();
        this.clock.add(msg.c, this.now(), msg.s);
        this.changed();
        break;
      case 'error':
        this.error = msg.msg;
        // Sala cheia ou versão diferente: tentar de novo não adianta
        if (msg.code !== 'bad') this.stopped = true;
        this.changed();
        break;
      default:
        break;
    }
  }

  private startPinging(): void {
    this.stopPinging();
    const ping = () => {
      if (this.now() - this.lastPong > DEAD_AFTER) {
        this.sock?.close(4000, 'sem resposta');
        return;
      }
      if (this.sock?.readyState === 1) this.sock.send(JSON.stringify({ t: 'ping', c: this.now() }));
    };
    ping();
    // Várias medidas no começo, para o relógio acertar logo; depois, de tempos em tempos
    for (const ms of [400, 900, 1600]) setTimeout(() => this.sock && this.status === 'online' && ping(), ms);
    this.pinger = setInterval(ping, PING_EVERY);
  }

  private stopPinging(): void {
    if (this.pinger) clearInterval(this.pinger);
    this.pinger = null;
  }

  private dropped(_code: number): void {
    this.cleanup();
    this.remotes.clear();
    this.slot = -1;
    if (this.stopped) return this.set(this.error ? 'failed' : 'off');
    // Sem servidor desde o começo: poucas tentativas e fim. Quem já esteve online volta a tentar, com espera crescente.
    this.tries++;
    if (!this.everOnline && this.tries >= MAX_FIRST_TRIES) {
      this.stopped = true;
      return this.set('failed');
    }
    this.set('connecting');
    const wait = Math.min(30_000, 1000 * 2 ** Math.min(this.tries, 5));
    this.retry = setTimeout(() => {
      this.retry = null;
      if (!this.stopped) this.connect();
    }, wait);
  }

  private cleanup(): void {
    this.stopPinging();
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const s = this.sock;
    this.sock = null;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      try {
        s.close();
      } catch {
        // já fechado
      }
    }
  }

  private set(status: NetStatus): void {
    this.status = status;
    this.changed();
  }

  private changed(): void {
    this.listeners.forEach((l) => l());
  }
}

/** Endereço da sala: `/ws` no mesmo endereço da página; null onde não faz sentido (arquivo local, `?offline=1`). */
export function defaultNetUrl(loc: Pick<Location, 'protocol' | 'host' | 'search'> = location): string | null {
  if (loc.protocol !== 'http:' && loc.protocol !== 'https:') return null;
  if (!loc.host || new URLSearchParams(loc.search).get('offline') === '1') return null;
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws`;
}

const NAME_KEY = 'mar-de-pivetes.name';

/** Nome do jogador: o guardado no navegador, ou vazio (o servidor dá "Pirata N"). */
export function savedName(): string {
  try {
    return (localStorage.getItem(NAME_KEY) ?? '').slice(0, 20);
  } catch {
    return '';
  }
}

/** A conexão do jogo (uma só). `startNet()` liga; sem servidor, desiste sozinha. */
let net: NetClient | null = null;
export function getNet(): NetClient | null {
  return net;
}
export function startNet(): NetClient | null {
  if (net) return net;
  const url = defaultNetUrl();
  if (!url) return null;
  net = new NetClient({ url, name: savedName() });
  net.start();
  return net;
}
