import { Room, type ConnId, type RoomHost, type RoomStorage } from './room';

/**
 * Várias salas num processo só (o servidor Bun da Railway): uma `Room` por nome, criada quando alguém entra. A sala
 * só aceita conexões depois de ler o mundo salvo; o que chega antes fica na fila. Sala vazia é salva e descartada
 * depois de `IDLE_MS`. Sem nada de plataforma, para ser testado no vitest.
 */

export const DEFAULT_ROOM = 'publico';
const ROOM_RE = /^[a-z0-9-]{1,32}$/;
/** Sala vazia some da memória depois de tanto tempo (ms). */
export const IDLE_MS = 60_000;
/** Mensagens guardadas por conexão enquanto a sala carrega. */
const PENDING_MAX = 32;

/** Nome da sala pedido em `/ws?room=`: vazio vira o padrão; inválido vira null. */
export function roomName(raw: string | null | undefined): string | null {
  if (raw == null || raw === '') return DEFAULT_ROOM;
  return ROOM_RE.test(raw) ? raw : null;
}

/** Chave-valor de todas as salas (SQLite na Railway; em memória nos testes). Os valores são JSON. */
export interface KvStore {
  get(room: string, key: string): string | undefined;
  put(room: string, key: string, value: string): void;
}

/** `RoomStorage` de uma sala por cima do `KvStore`. */
export function roomStorage(kv: KvStore, room: string): RoomStorage {
  return {
    get: async <T>(key: string) => {
      const v = kv.get(room, key);
      return v === undefined ? undefined : (JSON.parse(v) as T);
    },
    put: async (key, value) => kv.put(room, key, JSON.stringify(value)),
  };
}

export function memoryKv(): KvStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (r, k) => data.get(`${r}\n${k}`),
    put: (r, k, v) => void data.set(`${r}\n${k}`, v),
  };
}

interface Entry {
  name: string;
  room: Room;
  ready: boolean;
  conns: Set<ConnId>;
  /** Mensagens que chegaram antes da sala carregar. */
  pending: Map<ConnId, (string | Uint8Array)[]>;
  emptySince: number;
}

export class Hub {
  private readonly rooms = new Map<string, Entry>();
  private readonly byConn = new Map<ConnId, Entry>();
  /** Salvamento em andamento de sala descartada: a próxima com o mesmo nome espera por ele antes de ler. */
  private readonly saving = new Map<string, Promise<void>>();

  constructor(
    private readonly host: RoomHost,
    private readonly storageFor: (room: string) => RoomStorage,
    private readonly idleMs = IDLE_MS,
    /** Chave da identidade assinada das salas (`IDENTITY_KEY`); sem ela a identidade fica desligada. */
    private readonly identityKey: string | null = null
  ) {}

  get roomCount(): number {
    return this.rooms.size;
  }

  /** Jogadores apresentados em cada sala na memória. */
  stats(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of this.rooms.values()) out[e.name] = e.room.playerCount;
    return out;
  }

  open(name: string, conn: ConnId): void {
    const e = this.rooms.get(name) ?? this.create(name);
    e.conns.add(conn);
    this.byConn.set(conn, e);
    if (e.ready) e.room.open(conn);
    else e.pending.set(conn, []);
  }

  message(conn: ConnId, data: string | Uint8Array): void {
    const e = this.byConn.get(conn);
    if (!e) return;
    if (e.ready) return e.room.message(conn, data);
    const q = e.pending.get(conn);
    if (q && q.length < PENDING_MAX) q.push(data);
  }

  closed(conn: ConnId): void {
    const e = this.byConn.get(conn);
    if (!e) return;
    this.byConn.delete(conn);
    e.conns.delete(conn);
    if (e.ready) e.room.closed(conn);
    else e.pending.delete(conn);
    if (!e.conns.size) e.emptySince = this.host.now();
  }

  /** A cada `TICK_MS`: só as salas com gente; as vazias há muito tempo são salvas e descartadas. */
  tick(): void {
    const now = this.host.now();
    for (const e of [...this.rooms.values()]) {
      if (!e.ready) continue;
      if (e.conns.size) e.room.tick();
      else if (now - e.emptySince >= this.idleMs) this.drop(e);
    }
  }

  /** Salva todas as salas (ao desligar o servidor). */
  async saveAll(): Promise<void> {
    await Promise.all([...this.rooms.values()].filter((e) => e.ready).map((e) => e.room.save()));
    await Promise.all(this.saving.values());
  }

  private create(name: string): Entry {
    const room = new Room(this.host, this.storageFor(name), this.identityKey);
    const e: Entry = { name, room, ready: false, conns: new Set(), pending: new Map(), emptySince: this.host.now() };
    this.rooms.set(name, e);
    const before = this.saving.get(name) ?? Promise.resolve();
    before
      .then(() => room.load())
      .then(() => {
        e.ready = true;
        for (const [c, q] of e.pending) {
          room.open(c);
          for (const m of q) room.message(c, m);
        }
        e.pending.clear();
      })
      .catch((err: unknown) => {
        console.error(`sala ${name}: falha ao carregar`, err);
        this.rooms.delete(name);
        for (const c of e.conns) {
          this.byConn.delete(c);
          this.host.close(c, 1011, 'falha ao carregar a sala');
        }
      });
    return e;
  }

  private drop(e: Entry): void {
    this.rooms.delete(e.name);
    const p: Promise<void> = e.room
      .save()
      .catch((err: unknown) => console.error(`sala ${e.name}: falha ao salvar`, err))
      .finally(() => {
        if (this.saving.get(e.name) === p) this.saving.delete(e.name);
      });
    this.saving.set(e.name, p);
  }
}

/** Conexões abertas por IP (evita que um só endereço ocupe as vagas). */
export class IpLimiter {
  private readonly counts = new Map<string, number>();
  constructor(private readonly max = 8) {}
  take(ip: string): boolean {
    const n = this.counts.get(ip) ?? 0;
    if (n >= this.max) return false;
    this.counts.set(ip, n + 1);
    return true;
  }
  release(ip: string): void {
    const n = (this.counts.get(ip) ?? 0) - 1;
    if (n > 0) this.counts.set(ip, n);
    else this.counts.delete(ip);
  }
}
