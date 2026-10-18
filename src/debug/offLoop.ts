/**
 * Tempo gasto fora do loop do jogo: long tasks, long animation frames (LoAF), o tratador de mensagens do WebSocket e
 * os commits do React. Fica sempre ligado porque o histórico precisa existir quando o jogador abre o painel depois de
 * jogar; o custo é só de contadores:
 *  - os observadores do navegador só chamam de volta em tarefas/quadros > 50 ms (raros num jogo saudável);
 *  - rede: dois `performance.now()` e somas em objetos com chaves fixas por mensagem (nada é alocado);
 *  - React: o `Profiler` só mede em build de desenvolvimento/perfilamento (em produção ele é um repasse sem custo);
 *    os renders contados do App valem também em produção.
 * Cada 10 s o `perfHistory` lê a janela (`takeWindow`) e zera.
 */
import { addLoaf, emptyLoafTotals, longTaskKey, TopTable, type KindAcc, type LoafLike, type LoafTotals, type LongTaskLike } from './historyCore';

/** Tipos de mensagem recebida (binária de estados + tipos JSON do protocolo); o resto cai em `outro`. */
export const NET_KINDS = ['states', 'bin', 'welcome', 'join', 'leave', 'pong', 'terrain', 'fx', 'shot', 'hit', 'revive', 'error', 'outro'] as const;
export type NetKind = (typeof NET_KINDS)[number];

const makeKinds = (): Record<NetKind, KindAcc> => {
  const o = {} as Record<NetKind, KindAcc>;
  for (const k of NET_KINDS) o[k] = { n: 0, ms: 0, max: 0, bytes: 0 };
  return o;
};

const zeroKinds = (o: Record<NetKind, KindAcc>) => {
  for (const k of NET_KINDS) {
    const v = o[k];
    v.n = v.ms = v.max = v.bytes = 0;
  }
};

/** Contadores de rede (escritos por `net/client.ts`). */
export const netStats = {
  inMsgs: 0,
  inBytes: 0,
  outMsgs: 0,
  outBytes: 0,
  /** Tempo dentro do tratador de mensagens (ms) na janela e o pior. */
  handlerMs: 0,
  handlerMax: 0,
  /** Outros jogadores na sala agora. */
  remote: 0,
  kinds: makeKinds(),
  /** Desde o início (não zera na janela). */
  totalKinds: makeKinds(),
  totalIn: 0,
  totalOut: 0,
  totalInBytes: 0,
  totalOutBytes: 0,
};

/** Normaliza o tipo de uma mensagem para uma das chaves fixas. */
export function netKind(t: unknown): NetKind {
  return typeof t === 'string' && (NET_KINDS as readonly string[]).includes(t) ? (t as NetKind) : 'outro';
}

/** Uma mensagem recebida foi tratada em `ms`. */
export function noteNetIn(kind: NetKind, bytes: number, ms: number): void {
  const s = netStats;
  s.inMsgs++;
  s.inBytes += bytes;
  s.totalIn++;
  s.totalInBytes += bytes;
  s.handlerMs += ms;
  if (ms > s.handlerMax) s.handlerMax = ms;
  const w = s.kinds[kind];
  w.n++;
  w.ms += ms;
  w.bytes += bytes;
  if (ms > w.max) w.max = ms;
  const t = s.totalKinds[kind];
  t.n++;
  t.ms += ms;
  t.bytes += bytes;
  if (ms > t.max) t.max = ms;
}

export function noteNetOut(bytes: number): void {
  netStats.outMsgs++;
  netStats.outBytes += bytes;
  netStats.totalOut++;
  netStats.totalOutBytes += bytes;
}

/** Tamanho (aprox. em bytes) de um dado do WebSocket. */
export function dataBytes(d: unknown): number {
  if (typeof d === 'string') return d.length;
  if (d instanceof ArrayBuffer) return d.byteLength;
  if (ArrayBuffer.isView(d)) return d.byteLength;
  return 0;
}

// ---------- React ----------

/** Commits do React por id do Profiler (janela e total) e renders contados à mão. */
export const reactStats = {
  commits: 0,
  ms: 0,
  max: 0,
  byId: new TopTable(16),
  totalById: new TopTable(16),
  /** Algum `onRender` já chegou? (Em produção o Profiler não mede.) */
  measured: false,
  renders: {} as Record<string, number>,
  totalRenders: {} as Record<string, number>,
};

/** `onRender` do `<Profiler>`. */
export function onReactRender(id: string, _phase: string, actualDuration: number): void {
  const r = reactStats;
  r.measured = true;
  r.commits++;
  r.ms += actualDuration;
  if (actualDuration > r.max) r.max = actualDuration;
  r.byId.add(id, actualDuration);
  r.totalById.add(id, actualDuration);
}

/** Conta um render do componente (chamada no corpo dele; vale em produção). */
export function countRender(id: string): void {
  reactStats.renders[id] = (reactStats.renders[id] ?? 0) + 1;
  reactStats.totalRenders[id] = (reactStats.totalRenders[id] ?? 0) + 1;
}

// ---------- Long tasks e LoAF ----------

export const longTasks = {
  supported: false,
  ms: 0,
  n: 0,
  top: new TopTable(30),
  totalTop: new TopTable(40),
  totalMs: 0,
  totalN: 0,
};

export const loaf = {
  supported: false,
  window: emptyLoafTotals(),
  total: emptyLoafTotals(),
  top: new TopTable(30),
  totalTop: new TopTable(40),
};

let installed = false;

/** Liga os observadores (uma vez; sem `PerformanceObserver` não faz nada). */
export function installOffLoopObservers(): void {
  if (installed || typeof PerformanceObserver === 'undefined') return;
  installed = true;
  const types: readonly string[] = (PerformanceObserver as unknown as { supportedEntryTypes?: string[] }).supportedEntryTypes ?? [];
  if (types.includes('longtask')) {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as LongTaskLike[]) {
          const key = longTaskKey(e);
          longTasks.ms += e.duration;
          longTasks.n++;
          longTasks.totalMs += e.duration;
          longTasks.totalN++;
          longTasks.top.add(key, e.duration);
          longTasks.totalTop.add(key, e.duration);
        }
      }).observe({ type: 'longtask', buffered: true });
      longTasks.supported = true;
    } catch {
      /* navegador sem long tasks */
    }
  }
  if (types.includes('long-animation-frame')) {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as LoafLike[]) {
          addLoaf(e, loaf.window, [loaf.top, loaf.totalTop]);
          addLoaf(e, loaf.total, []);
        }
      }).observe({ type: 'long-animation-frame', buffered: true });
      loaf.supported = true;
    } catch {
      /* navegador sem LoAF */
    }
  }
}

// ---------- Janela de 10 s ----------

export interface OffLoopWindow {
  msgIn: number;
  msgOut: number;
  bytesIn: number;
  bytesOut: number;
  wsMs: number;
  wsMax: number;
  kinds: Record<NetKind, KindAcc>;
  longMs: number;
  longN: number;
  longTop: ReturnType<TopTable['top']>;
  loaf: LoafTotals;
  loafTop: ReturnType<TopTable['top']>;
  reactMs: number;
  reactMax: number;
  reactCommits: number;
  reactTop: ReturnType<TopTable['top']>;
  renders: Record<string, number>;
}

/** Copia a janela atual (a cada 10 s) e zera os contadores dela. */
export function takeWindow(): OffLoopWindow {
  const kinds = makeKinds();
  for (const k of NET_KINDS) Object.assign(kinds[k], netStats.kinds[k]);
  const w: OffLoopWindow = {
    msgIn: netStats.inMsgs,
    msgOut: netStats.outMsgs,
    bytesIn: netStats.inBytes,
    bytesOut: netStats.outBytes,
    wsMs: netStats.handlerMs,
    wsMax: netStats.handlerMax,
    kinds,
    longMs: longTasks.ms,
    longN: longTasks.n,
    longTop: longTasks.top.top(5),
    loaf: { ...loaf.window },
    loafTop: loaf.top.top(5),
    reactMs: reactStats.ms,
    reactMax: reactStats.max,
    reactCommits: reactStats.commits,
    reactTop: reactStats.byId.top(5),
    renders: { ...reactStats.renders },
  };
  netStats.inMsgs = netStats.inBytes = netStats.outMsgs = netStats.outBytes = netStats.handlerMs = netStats.handlerMax = 0;
  zeroKinds(netStats.kinds);
  longTasks.ms = longTasks.n = 0;
  longTasks.top.clear();
  loaf.window = emptyLoafTotals();
  loaf.top.clear();
  reactStats.ms = reactStats.max = reactStats.commits = 0;
  reactStats.byId.clear();
  for (const k of Object.keys(reactStats.renders)) reactStats.renders[k] = 0;
  return w;
}
