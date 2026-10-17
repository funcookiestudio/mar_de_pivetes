/**
 * Tipos mínimos do Cloudflare Workers usados por `server/cloudflare.ts`, para não depender do pacote
 * `@cloudflare/workers-types`. Só o que é usado.
 */

interface CfWebSocket {
  send(data: string | ArrayBuffer | Uint8Array): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

interface CfStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  getAlarm(): Promise<number | null>;
  setAlarm(time: number): Promise<void>;
}

interface CfDurableObjectState {
  readonly storage: CfStorage;
  acceptWebSocket(ws: CfWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}

interface CfDurableObjectStub {
  fetch(req: Request): Promise<Response>;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): CfDurableObjectStub;
}

interface CfFetcher {
  fetch(req: Request): Promise<Response>;
}

declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket } };
