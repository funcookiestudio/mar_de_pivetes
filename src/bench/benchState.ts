import type { DayStats, StepResult } from './benchCore';

/**
 * Estado da rodada do benchmark visto pela interface. A rodada em si roda no `benchSystem`; a aba "Benchmark" do painel
 * de FPS e o aviso na tela só leem este objeto e chamam `startBench`/`stopBench`.
 */
export type BenchPhase = 'idle' | 'warmup' | 'day' | 'matrix' | 'done' | 'aborted' | 'refused';

/** O que a rodada faz depois do aquecimento: o dia completo, a matriz de custo por recurso, ou os dois. */
export type BenchMode = 'full' | 'day' | 'matrix' | 'observe';

export interface BenchResult {
  report: string;
  day: DayStats | null;
  matrix: StepResult[] | null;
}

export interface BenchState {
  phase: BenchPhase;
  /** Segundos decorridos na fase atual e duração dela. */
  t: number;
  total: number;
  /** Progresso da rodada toda (0..1). */
  progress: number;
  /** Aviso para o jogador (por que não começou, como cancelar...). */
  message: string;
  result: BenchResult | null;
  /** Pedido de começar ou parar, atendido no próximo quadro pelo `benchSystem`. */
  request: 'start' | 'stop' | null;
  mode: BenchMode;
  /** Rótulo do passo da matriz em andamento. */
  step: string;
}

export const benchState: BenchState = { phase: 'idle', t: 0, total: 0, progress: 0, message: '', result: null, request: null, mode: 'full', step: '' };

const listeners = new Set<() => void>();
let version = 0;

export function subscribeBench(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Versão do estado (para `useSyncExternalStore`): muda a cada `notifyBench`. */
export const benchVersion = (): number => version;

export function notifyBench(): void {
  version++;
  listeners.forEach((fn) => fn());
}

export const benchRunning = (): boolean => benchState.phase === 'warmup' || benchState.phase === 'day' || benchState.phase === 'matrix';

export function startBench(mode: BenchMode = 'full'): void {
  if (benchRunning()) return;
  benchState.mode = mode;
  benchState.request = 'start';
}

export function stopBench(): void {
  if (benchRunning()) benchState.request = 'stop';
}
