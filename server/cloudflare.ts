/**
 * Servidor do Cloudflare: o Worker serve o build do jogo (`dist/`, pelos Static Assets) e manda `/ws?room=<nome>` ao
 * Durable Object da sala (um por nome). A sala é a mesma `Room` de `server/core`, como na Railway; aqui é só a ligação
 * com o Durable Object (WebSocket com hibernação, mundo no storage SQLite dele, tique por alarme).
 *
 *   bun run build && wrangler deploy
 */
import { TICK_MS, type PlayerInfo } from '../src/net/protocol';
import { roomName } from './core/hub';
import { Room, type ConnId, type RoomHost } from './core/room';

/** Maior mensagem aceita (bytes), igual à Railway. */
export const MAX_MESSAGE = 64 * 1024;

export interface Env {
  ASSETS: CfFetcher;
  ROOMS: CfDurableObjectNamespace;
  /** Chave da identidade assinada (segredo do Worker); sem ela a identidade fica desligada. */
  IDENTITY_KEY?: string;
}

/** O que fica guardado em cada WebSocket e sobrevive à hibernação. */
interface Attachment {
  id: ConnId;
  info: PlayerInfo | null;
}

/** O que só existe no Cloudflare (trocado nos testes, que rodam no Node). */
export const cf = {
  pair(): [CfWebSocket, CfWebSocket] {
    const p = new WebSocketPair();
    return [p[0], p[1]];
  },
  upgrade(client: CfWebSocket): Response {
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  },
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok', { headers: { 'cache-control': 'no-store' } });
    if (url.pathname === '/ws') {
      const room = roomName(url.searchParams.get('room'));
      if (!room) return new Response('nome de sala inválido', { status: 400 });
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket')
        return new Response('esperava WebSocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

export class RoomDO {
  private readonly sockets = new Map<ConnId, { ws: CfWebSocket; info: PlayerInfo | null }>();
  private readonly room: Room;

  constructor(private readonly ctx: CfDurableObjectState, env?: Env) {
    const host: RoomHost = {
      send: (c, d) => {
        try {
          this.sockets.get(c)?.ws.send(d);
        } catch {
          // conexão já fechando
        }
      },
      close: (c, code, reason) => {
        const s = this.sockets.get(c);
        this.sockets.delete(c);
        try {
          s?.ws.close(code, reason);
        } catch {
          // já fechada
        }
      },
      now: () => Date.now(),
    };
    this.room = new Room(
      host,
      {
        get: (k) => ctx.storage.get(k),
        put: (k, v) => ctx.storage.put(k, v),
      },
      env?.IDENTITY_KEY || null
    );
    void ctx.blockConcurrencyWhile(async () => {
      await this.room.load();
      // Acordando da hibernação: as conexões continuam abertas, só a memória foi perdida
      for (const ws of ctx.getWebSockets()) {
        const a = ws.deserializeAttachment() as Attachment | null;
        if (!a?.id) continue;
        this.sockets.set(a.id, { ws, info: a.info });
        this.room.restore(a.id, a.info);
      }
      if (this.sockets.size) await this.schedule();
    });
  }

  async fetch(_req: Request): Promise<Response> {
    const [client, server] = cf.pair();
    const id = crypto.randomUUID();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, info: null } satisfies Attachment);
    this.sockets.set(id, { ws: server, info: null });
    this.room.open(id);
    await this.schedule();
    return cf.upgrade(client);
  }

  async webSocketMessage(ws: CfWebSocket, msg: string | ArrayBuffer): Promise<void> {
    const a = ws.deserializeAttachment() as Attachment | null;
    if (!a?.id) return;
    const size =
      typeof msg === 'string'
        ? msg.length * 3 > MAX_MESSAGE
          ? new TextEncoder().encode(msg).length
          : msg.length
        : msg.byteLength;
    if (size > MAX_MESSAGE) {
      ws.close(1009, 'mensagem grande demais');
      return this.gone(a.id);
    }
    this.room.message(a.id, msg);
    // Guarda a vaga e o nome no WebSocket quando a conexão se apresenta (para voltar depois da hibernação)
    const s = this.sockets.get(a.id);
    const info = this.room.peerInfo(a.id);
    if (s && info !== s.info) {
      s.info = info;
      ws.serializeAttachment({ id: a.id, info } satisfies Attachment);
    }
  }

  async webSocketClose(ws: CfWebSocket, code: number, reason: string): Promise<void> {
    const a = ws.deserializeAttachment() as Attachment | null;
    try {
      ws.close(code === 1005 ? 1000 : code, reason);
    } catch {
      // já fechada
    }
    if (a?.id) this.gone(a.id);
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    const a = ws.deserializeAttachment() as Attachment | null;
    if (a?.id) this.gone(a.id);
  }

  /** Tique da sala: reagenda enquanto houver conexões; sem ninguém, salva e para. */
  async alarm(): Promise<void> {
    this.room.tick();
    if (this.sockets.size) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
    else await this.room.save();
  }

  private async schedule(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }

  private gone(id: ConnId): void {
    this.sockets.delete(id);
    this.room.closed(id);
  }
}
