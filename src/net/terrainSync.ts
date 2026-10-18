import { wrapDelta } from '../core/torus';
import { TERRAIN_MAX_CELLS, TERRAIN_REACH, COARSE_CELL, FINE_CELL, cellIndex, type TerrainCell } from './protocol';

/** Intervalo mínimo (ms) entre duas mensagens de terreno: a sala aceita 8 por segundo. */
export const TERRAIN_SEND_MS = 130;
/** Folga (m) dentro do alcance da sala: célula além disto não é mandada (a sala recusaria a mensagem inteira). */
const REACH_MARGIN = 1;

export interface TerrainOutboxDeps {
  /** Valor atual [desvio, terra, queimado] da célula grossa ou fina, ou null se ela não existe mais. */
  readCoarse(key: number): ArrayLike<number> | null;
  readFine(key: number): ArrayLike<number> | null;
  /** Onde o jogador está agora (o mesmo ponto que a sala usa para conferir o alcance). */
  where(): { x: number; z: number };
  send(coarse: TerrainCell[], fine: TerrainCell[]): boolean;
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
}

/**
 * Junta as células de terreno mudadas pelo próprio jogador e manda à sala aos poucos: no máximo uma mensagem a cada
 * `TERRAIN_SEND_MS`, com até `TERRAIN_MAX_CELLS` células (uma bomba pode passar disso e vai em duas). Vai o valor
 * atual da célula na hora de mandar, então vários golpes no mesmo lugar viram uma célula só.
 */
export class TerrainOutbox {
  private readonly coarse = new Set<number>();
  private readonly fine = new Set<number>();
  private timer: unknown = null;
  private last = -Infinity;

  constructor(private readonly deps: TerrainOutboxDeps) {}

  get pending(): number {
    return this.coarse.size + this.fine.size;
  }

  mark(coarse: readonly number[], fine: readonly number[]): void {
    for (const k of coarse) this.coarse.add(k);
    for (const k of fine) this.fine.add(k);
    this.schedule();
  }

  /** Esquece o que não foi mandado (saiu da sala: o mundo da próxima entrada vem dela). */
  clear(): void {
    this.coarse.clear();
    this.fine.clear();
  }

  private schedule(): void {
    if (this.timer !== null || !this.pending) return;
    const wait = Math.max(0, this.last + TERRAIN_SEND_MS - this.deps.now());
    this.timer = this.deps.setTimeout(() => {
      this.timer = null;
      this.flush();
    }, wait);
  }

  /** Manda uma mensagem com o que couber; o resto fica para a próxima. */
  flush(): void {
    if (!this.pending) return;
    const coarse = this.take(this.coarse, COARSE_CELL, (k) => this.deps.readCoarse(k), TERRAIN_MAX_CELLS);
    const fine = this.take(this.fine, FINE_CELL, (k) => this.deps.readFine(k), TERRAIN_MAX_CELLS - coarse.length);
    if (coarse.length || fine.length) {
      this.last = this.deps.now();
      this.deps.send(coarse, fine);
    }
    this.schedule();
  }

  /** Tira até `limit` células do conjunto, com o valor atual; a que sumiu ou está longe demais fica só aqui. */
  private take(set: Set<number>, size: number, read: (k: number) => ArrayLike<number> | null, limit: number): TerrainCell[] {
    const { x, z } = this.deps.where();
    const reach = TERRAIN_REACH - REACH_MARGIN;
    const out: TerrainCell[] = [];
    for (const k of set) {
      if (out.length >= limit) break;
      set.delete(k);
      const v = read(k);
      if (!v) continue;
      const [i, j] = cellIndex(k);
      if (Math.hypot(wrapDelta(x, i * size), wrapDelta(z, j * size)) > reach) continue;
      out.push([k, round(v[0]), round(v[1]), round(v[2])]);
    }
    return out;
  }
}

/** Três casas bastam (milímetros) e encurtam a mensagem. */
const round = (v: number) => Math.round(v * 1000) / 1000;
