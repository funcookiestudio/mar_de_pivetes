/**
 * Tipos mínimos do Bun usados pelo servidor (`server/railway.ts`) e por `scripts/mpSmoke.ts`, para não depender do
 * pacote `@types/bun`. Só o que é usado; o resto do Bun não aparece aqui de propósito.
 */

declare module 'bun:sqlite' {
  export interface Statement {
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): unknown;
  }
  export class Database {
    constructor(path: string, options?: { create?: boolean });
    exec(sql: string): void;
    query(sql: string): Statement;
    close(): void;
  }
}

interface BunServerWebSocket<T> {
  readonly data: T;
  readonly remoteAddress: string;
  send(data: string | Uint8Array): number;
  close(code?: number, reason?: string): void;
}

interface BunServer {
  readonly port: number;
  upgrade<T>(req: Request, options: { data: T; headers?: HeadersInit }): boolean;
  requestIP(req: Request): { address: string } | null;
  stop(closeActive?: boolean): void;
}

interface BunServeOptions<T> {
  port?: number | string;
  hostname?: string;
  fetch(req: Request, server: BunServer): Response | Promise<Response> | undefined;
  websocket: {
    maxPayloadLength?: number;
    idleTimeout?: number;
    open?(ws: BunServerWebSocket<T>): void;
    message(ws: BunServerWebSocket<T>, message: string | Uint8Array): void;
    close?(ws: BunServerWebSocket<T>, code: number, reason: string): void;
  };
}

interface BunFile extends Blob {
  exists(): Promise<boolean>;
}

declare const Bun: {
  serve<T>(options: BunServeOptions<T>): BunServer;
  file(path: string): BunFile;
};
