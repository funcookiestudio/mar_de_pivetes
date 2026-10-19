import { scoreOf, type DayStats } from './benchCore';

/** Resumo de uma rodada guardado no aparelho para comparar com as próximas (só números, sem o relatório inteiro). */
export interface SavedRun {
  when: string;
  device: string;
  preset: string;
  resolution: string;
  score: number | null;
  fps: number | null;
  fpsLow: number | null;
  p99: number | null;
  trendPct: number | null;
  /** Custo por recurso (ms por quadro) quando a rodada mediu a matriz. */
  cost: Record<string, number> | null;
}

const KEY = 'mar-de-pivetes:bench-runs';
export const MAX_RUNS = 10;

export function loadRuns(): SavedRun[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as SavedRun[]).filter((r) => r && typeof r.when === 'string') : [];
  } catch {
    return [];
  }
}

/** Guarda a rodada (a mais nova primeiro) e devolve a lista. Sem armazenamento disponível, a lista fica só na memória da chamada. */
export function saveRun(run: SavedRun, prev: SavedRun[] = loadRuns()): SavedRun[] {
  const list = [run, ...prev].slice(0, MAX_RUNS);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch { /* cheio ou bloqueado */ }
  return list;
}

export function clearRuns(): void {
  try {
    localStorage.removeItem(KEY);
  } catch { /* nada a limpar */ }
}

export function makeRun(base: { when: string; device: string; preset: string; resolution: string }, day: DayStats | null, cost: Record<string, number> | null): SavedRun {
  return {
    ...base,
    score: day ? scoreOf(day.overall) : null,
    fps: day ? day.overall.fps : null,
    fpsLow: day ? day.overall.fpsLow : null,
    p99: day ? day.overall.p99 : null,
    trendPct: day ? day.trendPct : null,
    cost,
  };
}

/** A rodada anterior comparável: mesmo aparelho e mesmo preset (e com nota, se a nova tem). */
export function previousOf(run: SavedRun, list: readonly SavedRun[]): SavedRun | null {
  return list.find((r) => r.when !== run.when && r.device === run.device && r.preset === run.preset && (run.score === null || r.score !== null)) ?? null;
}

export interface RunDiff {
  scoreDelta: number | null;
  fpsDelta: number | null;
  p99Delta: number | null;
  /** Recursos cujo custo mudou mais de 0,5 ms (positivo = ficou mais caro), do maior para o menor. */
  cost: { key: string; deltaMs: number }[];
}

export function diffRuns(now: SavedRun, before: SavedRun): RunDiff {
  const d = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
  const cost: RunDiff['cost'] = [];
  if (now.cost && before.cost) {
    for (const k of Object.keys(now.cost)) {
      const b = before.cost[k];
      if (b === undefined) continue;
      const deltaMs = now.cost[k] - b;
      if (Math.abs(deltaMs) >= 0.5) cost.push({ key: k, deltaMs });
    }
    cost.sort((a, b) => Math.abs(b.deltaMs) - Math.abs(a.deltaMs));
  }
  return { scoreDelta: d(now.score, before.score), fpsDelta: d(now.fps, before.fps), p99Delta: d(now.p99, before.p99), cost };
}

/** Texto curto da comparação, para colar junto do relatório. */
export function diffText(now: SavedRun, before: SavedRun): string {
  const x = diffRuns(now, before);
  const s = (v: number | null, u: string) => (v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}${u}`);
  const L = [`--- Comparação com a rodada de ${before.when.slice(0, 16).replace('T', ' ')} (mesmo aparelho e preset) ---`, `Nota ${s(x.scoreDelta, '')} | FPS ${s(x.fpsDelta, '')} | p99 ${s(x.p99Delta, ' ms')}`];
  if (x.cost.length) L.push('Custo por recurso: ' + x.cost.slice(0, 6).map((c) => `${c.key} ${s(c.deltaMs, ' ms')}`).join(', '));
  return L.join('\n');
}
