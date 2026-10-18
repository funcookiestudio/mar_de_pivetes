import type { SocketLike } from './client';
import type { FactionCounts } from './faction';
import type { ServerMsg } from './protocol';

/** Intervalo (ms) entre as perguntas enquanto a tela de início está aberta. */
export const PROBE_MS = 3000;

export interface ProbeDeps {
  socket(url: string): SocketLike;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}

/**
 * Quantos há em cada lado, para a tela de início: uma conexão que só pergunta (`peek`) a cada `PROBE_MS`, sem se
 * apresentar nem ocupar vaga. Fecha ao sair da tela. Sem servidor, nunca responde (os cartões ficam sem número).
 */
export class FactionProbe {
  private ws: SocketLike | null = null;
  private timer: unknown = null;
  private stopped = false;

  constructor(
    private readonly url: string,
    private readonly deps: ProbeDeps,
    private readonly onCounts: (c: FactionCounts, max: number) => void
  ) {}

  start(): void {
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.deps.clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      try {
        ws.close(1000, 'escolheu');
      } catch {
        // já fechada
      }
    }
  }

  private open(): void {
    if (this.stopped) return;
    let ws: SocketLike;
    try {
      ws = this.deps.socket(this.url);
    } catch {
      return this.later(() => this.open());
    }
    this.ws = ws;
    ws.onopen = () => this.ask();
    ws.onerror = () => {};
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const msg = JSON.parse(ev.data) as ServerMsg;
        if (msg.t === 'counts') this.onCounts(msg.counts, msg.max);
      } catch {
        // mensagem estranha: ignora
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.deps.clearTimeout(this.timer);
      this.later(() => this.open());
    };
  }

  private ask(): void {
    if (this.stopped || !this.ws) return;
    try {
      this.ws.send(JSON.stringify({ t: 'peek' }));
    } catch {
      return;
    }
    this.later(() => this.ask());
  }

  private later(fn: () => void): void {
    if (this.stopped) return;
    this.timer = this.deps.setTimeout(fn, PROBE_MS);
  }
}
