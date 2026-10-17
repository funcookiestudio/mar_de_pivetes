// Pedaços mínimos da API do Bun usados por `railway.ts` (evita depender de @types/bun só para o typecheck).
declare module 'bun:sqlite' {
  export class Database {
    constructor(path: string);
    run(sql: string, ...params: unknown[]): void;
    query(sql: string): { get(...params: unknown[]): unknown; run(...params: unknown[]): void };
  }
}
declare const Bun: {
  serve(opts: unknown): { port: number };
  file(path: string): { exists(): Promise<boolean> };
};
interface ImportMeta {
  /** Pasta do arquivo atual (Bun). */
  dir: string;
}
