import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { TICK_MS } from '../src/net/protocol';
import { Room, type ConnId, type RoomHost, type RoomStorage } from './core/room';

/**
 * Servidor da Railway (Bun): serve a página (`dist/`) e o WebSocket em `/ws`. Uma sala (um "mar") por processo; o mundo
 * e o relógio do mar ficam num SQLite no volume (`DATA_DIR`), então sobrevivem a reinícios.
 *
 *   bun run build && bun server/railway.ts      (PORT e DATA_DIR opcionais)
 */

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = process.env.DATA_DIR ?? './data';
const DIST = normalize(join(import.meta.dir, '..', 'dist'));

mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(join(DATA_DIR, 'world.sqlite'));
db.run('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

const storage: RoomStorage = {
  async get<T>(key: string) {
    const row = db.query('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | null;
    return row ? (JSON.parse(row.value) as T) : undefined;
  },
  async put(key, value) {
    db.query('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
  },
};

interface Sock {
  data: { id: ConnId };
  send(d: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
}
const socks = new Map<ConnId, Sock>();
let nextId = 1;

const host: RoomHost = {
  send: (c, d) => socks.get(c)?.send(d),
  close: (c, code, reason) => socks.get(c)?.close(code, reason),
  now: () => Date.now(),
};

const room = new Room(host, storage);
await room.load();
setInterval(() => room.tick(), TICK_MS);

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
  json: 'application/json',
  woff2: 'font/woff2',
};

/** Arquivo de `dist/` para o caminho pedido (nunca fora da pasta); a raiz e caminhos sem arquivo caem no `index.html`. */
async function asset(pathname: string): Promise<Response> {
  const safe = normalize(join(DIST, decodeURIComponent(pathname)));
  let path = join(DIST, 'index.html');
  if (pathname !== '/' && safe.startsWith(DIST) && (await Bun.file(safe).exists())) path = safe;
  const headers: Record<string, string> = { 'content-type': TYPES[path.split('.').pop() ?? ''] ?? 'application/octet-stream' };
  // Arquivos com hash no nome nunca mudam
  if (pathname.startsWith('/assets/')) headers['cache-control'] = 'public, max-age=31536000, immutable';
  return new Response(Bun.file(path) as unknown as BodyInit, { headers });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req: Request, srv: { upgrade(r: Request, o: unknown): boolean }) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if (srv.upgrade(req, { data: { id: `c${nextId++}` } })) return undefined;
      return new Response('Precisa de WebSocket', { status: 426 });
    }
    if (url.pathname === '/health') return new Response(JSON.stringify({ ok: true, players: room.playerCount }), { headers: { 'content-type': 'application/json' } });
    return asset(url.pathname);
  },
  websocket: {
    // Estados de 36 bytes, 15 vezes por segundo, de 16 jogadores: cabe com folga
    maxPayloadLength: 64 * 1024,
    idleTimeout: 60,
    open(ws: Sock) {
      socks.set(ws.data.id, ws);
      room.open(ws.data.id);
    },
    message(ws: Sock, data: string | Uint8Array) {
      room.message(ws.data.id, data);
    },
    close(ws: Sock) {
      socks.delete(ws.data.id);
      room.closed(ws.data.id);
    },
  },
});

process.stdout.write(`Mar de Pivetes no ar: http://localhost:${server.port} (dados em ${DATA_DIR})\n`);

// Grava o mundo antes de sair (a Railway manda SIGTERM ao reiniciar)
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    void room.save().finally(() => process.exit(0));
  });
}
