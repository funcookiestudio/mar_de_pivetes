/**
 * Servidor da Railway (Bun): serve o build do jogo (`dist/`) e o multiplayer em `/ws?room=<nome>`. As salas ficam em
 * `server/core` (iguais às do Cloudflare); aqui é só a ligação com o Bun e o SQLite no volume (`DATA_DIR`).
 *
 *   bun run build && bun run start
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TICK_MS } from '../src/net/protocol';
import { Hub, IpLimiter, roomName, roomStorage } from './core/hub';
import type { RoomHost } from './core/room';
import { sqliteKv } from './sqliteKv';
import { cacheControl, mimeType, staticPath } from './static';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = process.env.DATA_DIR ?? './data';
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
/** Maior mensagem aceita (bytes): o terreno mais pesado fica bem abaixo disso. */
const MAX_MESSAGE = 64 * 1024;
/** Conexões abertas por IP ao mesmo tempo. */
const MAX_PER_IP = 8;

interface WsData {
  id: string;
  room: string;
  ip: string;
}

const sockets = new Map<string, BunServerWebSocket<WsData>>();
const host: RoomHost = {
  send: (c, d) => void sockets.get(c)?.send(d),
  close: (c, code, reason) => sockets.get(c)?.close(code, reason),
  now: () => Date.now(),
};
const kv = sqliteKv(DATA_DIR);
// Identidade assinada: ligada só se a variável IDENTITY_KEY existir (defina um segredo longo e aleatório na Railway)
const hub = new Hub(host, (name) => roomStorage(kv, name), undefined, process.env.IDENTITY_KEY || null);
const limiter = new IpLimiter(MAX_PER_IP);

/** IP de quem conecta: atrás do proxy da Railway vem em `x-forwarded-for`. */
function clientIp(req: Request, server: BunServer): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return server.requestIP(req)?.address ?? '?';
}

async function serveStatic(pathname: string): Promise<Response> {
  const rel = staticPath(pathname);
  if (!rel) return new Response('caminho inválido', { status: 400 });
  let path = rel;
  let file = Bun.file(join(DIST, path));
  if (!(await file.exists())) {
    // Arquivo de assets que não existe é 404 de verdade; o resto cai na página do jogo
    if (rel.startsWith('assets/')) return new Response('não encontrado', { status: 404 });
    path = 'index.html';
    file = Bun.file(join(DIST, path));
    if (!(await file.exists())) return new Response('build não encontrado: rode bun run build', { status: 500 });
  }
  return new Response(file, { headers: { 'content-type': mimeType(path), 'cache-control': cacheControl(path) } });
}

const server = Bun.serve<WsData>({
  port: PORT,
  fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok', { headers: { 'cache-control': 'no-store' } });
    if (url.pathname === '/ws') {
      const room = roomName(url.searchParams.get('room'));
      if (!room) return new Response('nome de sala inválido', { status: 400 });
      const ip = clientIp(req, srv);
      if (!limiter.take(ip)) return new Response('conexões demais', { status: 429 });
      if (srv.upgrade(req, { data: { id: crypto.randomUUID(), room, ip } })) return undefined;
      limiter.release(ip);
      return new Response('esperava WebSocket', { status: 426 });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('método não permitido', { status: 405 });
    return serveStatic(url.pathname);
  },
  websocket: {
    maxPayloadLength: MAX_MESSAGE,
    idleTimeout: 60,
    open(ws) {
      sockets.set(ws.data.id, ws);
      hub.open(ws.data.room, ws.data.id);
    },
    message(ws, msg) {
      hub.message(ws.data.id, msg);
    },
    close(ws) {
      sockets.delete(ws.data.id);
      limiter.release(ws.data.ip);
      hub.closed(ws.data.id);
    },
  },
});

// Tique das salas: cada sala só trabalha enquanto tem conexões (veja Hub.tick)
setInterval(() => hub.tick(), TICK_MS);

let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  server.stop(true);
  await hub.saveAll();
  kv.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());

console.warn(`mar de pivetes: porta ${server.port}, dados em ${DATA_DIR}`);
