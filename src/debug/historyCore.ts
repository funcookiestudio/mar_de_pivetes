/**
 * Partes puras do histórico de desempenho (testadas em `tests/perfHistory.test.ts`): anel de amostras, crescimento
 * entre a primeira e a última amostra, tabela de "quem gastou mais" e os resumos das entradas de long task e de
 * long-animation-frame (LoAF). A coleta fica em `perfHistory.ts` e `offLoop.ts`; a interface, no `PerfPanel`.
 */

/** Anel de tamanho fixo: guarda as últimas `cap` entradas (a mais velha sai quando enche). */
export class RingBuffer<T> {
  private buf: T[] = [];
  private head = 0;
  constructor(readonly cap: number) {}

  get size(): number {
    return this.buf.length;
  }

  push(v: T): void {
    if (this.buf.length < this.cap) this.buf.push(v);
    else {
      this.buf[this.head] = v;
      this.head = (this.head + 1) % this.cap;
    }
  }

  /** Da mais velha para a mais nova. */
  toArray(): T[] {
    return this.buf.length < this.cap ? this.buf.slice() : [...this.buf.slice(this.head), ...this.buf.slice(0, this.head)];
  }

  /** A mais nova, ou `undefined` vazio. */
  latest(): T | undefined {
    if (!this.buf.length) return undefined;
    return this.buf.length < this.cap ? this.buf[this.buf.length - 1] : this.buf[(this.head + this.cap - 1) % this.cap];
  }

  clear(): void {
    this.buf = [];
    this.head = 0;
  }
}

/** Uma amostra do histórico (janela de ~10 s). `null` = medida indisponível neste navegador/momento. */
export interface HistorySample {
  /** Segundos desde o início da coleta (fim da janela). */
  t: number;
  fps: number;
  avgMs: number;
  worstMs: number;
  /** CPU: sistemas (update) e envio do desenho (render), média por quadro. */
  updMs: number;
  renMs: number;
  gpuMs: number | null;
  /** Média por quadro do tempo entre quadros fora do nosso loop (inclui a espera normal pelo vsync). */
  outMs: number;
  /** Quadros com mais de 50 ms fora do loop. */
  gapN: number;
  heapMB: number | null;
  objs: number;
  calls: number;
  tris: number;
  geos: number;
  texs: number;
  progs: number;
  dom: number;
  ripples: number;
  splashes: number;
  sparks: number;
  balls: number;
  smoke: number;
  fish: number;
  parts: number;
  remote: number;
  /** Mensagens por segundo e kB por segundo, recebidas/enviadas. */
  msgIn: number;
  msgOut: number;
  kbIn: number;
  kbOut: number;
  /** Tempo dentro do tratador de mensagens do WebSocket na janela (ms). */
  wsMs: number;
  /** Long tasks (> 50 ms) na janela: soma (ms) e quantas. */
  longMs: number;
  longN: number;
  /** Long animation frames: soma das durações (ms) na janela. */
  loafMs: number;
  /** React: commits medidos pelo Profiler (só em build de desenvolvimento/perfilamento) e renders contados do App. */
  reactMs: number;
  reactCommits: number;
  appRenders: number;
}

/**
 * Tabela de quem gastou mais tempo (chave → ms e vezes), com teto de chaves: cheia, a menor sai. Para os autores de
 * long tasks / scripts de LoAF e os tipos de mensagem de rede.
 */
export class TopTable {
  private map = new Map<string, { ms: number; n: number; max: number }>();
  constructor(readonly maxKeys = 40) {}

  add(key: string, ms: number): void {
    let e = this.map.get(key);
    if (!e) {
      if (this.map.size >= this.maxKeys) this.evictSmallest();
      e = { ms: 0, n: 0, max: 0 };
      this.map.set(key, e);
    }
    e.ms += ms;
    e.n++;
    if (ms > e.max) e.max = ms;
  }

  private evictSmallest(): void {
    let minK: string | null = null;
    let minMs = Infinity;
    for (const [k, v] of this.map) {
      if (v.ms < minMs) {
        minMs = v.ms;
        minK = k;
      }
    }
    if (minK !== null) this.map.delete(minK);
  }

  top(n = 8): Array<{ key: string; ms: number; n: number; max: number }> {
    return [...this.map].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.ms - a.ms).slice(0, n);
  }

  get total(): number {
    let t = 0;
    for (const v of this.map.values()) t += v.ms;
    return t;
  }

  clear(): void {
    this.map.clear();
  }
}

/** Nome curto do arquivo de um sourceURL (sem caminho nem query). */
export function shortSource(url: string | undefined | null): string {
  if (!url) return '';
  const noQuery = url.split(/[?#]/)[0];
  const last = noQuery.slice(noQuery.lastIndexOf('/') + 1);
  return last || noQuery;
}

/** O que precisamos de uma entrada `longtask` (PerformanceLongTaskTiming). */
export interface LongTaskLike {
  name: string;
  duration: number;
  attribution?: ReadonlyArray<{ containerType?: string; containerName?: string; containerSrc?: string; name?: string }>;
}

/** Chave de autoria de uma long task: contexto (`self`, `cross-origin-...`) + contêiner quando houver. */
export function longTaskKey(e: LongTaskLike): string {
  const a = e.attribution?.[0];
  const container = a && (a.containerName || shortSource(a.containerSrc) || (a.containerType && a.containerType !== 'window' ? a.containerType : ''));
  return container ? `${e.name}/${container}` : e.name || 'desconhecida';
}

/** O que precisamos de uma entrada `long-animation-frame` (PerformanceLongAnimationFrameTiming). */
export interface LoafLike {
  startTime: number;
  duration: number;
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: ReadonlyArray<{
    invoker?: string;
    invokerType?: string;
    sourceURL?: string;
    sourceFunctionName?: string;
    duration: number;
    forcedStyleAndLayoutDuration?: number;
  }>;
}

/** Acumulado de LoAFs: duração total, quanto foi script, layout/estilo e desenho, e o que não tem autor. */
export interface LoafTotals {
  frames: number;
  ms: number;
  blockingMs: number;
  scriptMs: number;
  renderMs: number;
  layoutMs: number;
  /** Duração − scripts − desenho: GC, compositor, espera — o que o navegador não atribui a um script. */
  unattributedMs: number;
  worstMs: number;
}

export const emptyLoafTotals = (): LoafTotals => ({ frames: 0, ms: 0, blockingMs: 0, scriptMs: 0, renderMs: 0, layoutMs: 0, unattributedMs: 0, worstMs: 0 });

/** Chave de autoria de um script de LoAF: quem chamou e de qual arquivo/função. */
export function loafScriptKey(s: NonNullable<LoafLike['scripts']>[number]): string {
  const inv = s.invoker || s.invokerType || '?';
  const src = shortSource(s.sourceURL);
  const fn = s.sourceFunctionName ? ` ${s.sourceFunctionName}` : '';
  return src ? `${inv} @${src}${fn}` : `${inv}${fn}`;
}

/** Soma uma entrada LoAF aos totais e aos autores dos scripts (`tops`). */
export function addLoaf(e: LoafLike, totals: LoafTotals, tops: readonly TopTable[]): void {
  const end = e.startTime + e.duration;
  let script = 0;
  for (const s of e.scripts ?? []) {
    script += s.duration;
    const key = loafScriptKey(s);
    for (const t of tops) t.add(key, s.duration);
  }
  const render = e.renderStart && e.renderStart > 0 ? Math.max(0, end - e.renderStart) : 0;
  const layout = e.styleAndLayoutStart && e.styleAndLayoutStart > 0 ? Math.max(0, end - e.styleAndLayoutStart) : 0;
  totals.frames++;
  totals.ms += e.duration;
  totals.blockingMs += e.blockingDuration ?? 0;
  totals.scriptMs += script;
  totals.renderMs += render;
  totals.layoutMs += layout;
  totals.unattributedMs += Math.max(0, e.duration - script - render);
  if (e.duration > totals.worstMs) totals.worstMs = e.duration;
}

/** Acumulador de tempo por tipo de mensagem de rede, sem alocar por mensagem (as chaves são fixas). */
export interface KindAcc {
  n: number;
  ms: number;
  max: number;
  bytes: number;
}
