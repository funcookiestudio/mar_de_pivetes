/**
 * Benchmark do jogo (contas puras, sem React nem 3D): o plano da rodada, as estatísticas de tempo de quadro, as faixas
 * do dia, a tendência de aquecimento, a nota e o texto do relatório. A rodada em si (câmera, hora, chaves) está em
 * `ocean/systems/debug/benchSystem.ts`; o estado visto pela interface, em `benchState.ts`.
 */

/** Tempos do plano (s). O dia usa o ciclo real do jogo (300 s). */
export const BENCH_PLAN = {
  warmupS: 20,
  daySeconds: 300,
  /** Hora em que o dia começa (amanhecer). */
  dayStartHour: 6,
  /** Câmera: uma volta completa de azimute por dia (o sol passa de frente uma vez). */
  cameraTurns: 1,
} as const;

/** Clima fixo da rodada (igual em todos os aparelhos): vento em m/s, rajadas, ondas (m) e agitação. */
export const BENCH_WEATHER = { windSpeed: 8, gustiness: 0.45, waveHeight: 0.4, choppiness: 0.5 } as const;

/** Faixas do dia, pela hora do jogo. */
export type Band = 'amanhecer' | 'dia' | 'entardecer' | 'noite';
export const BANDS: Band[] = ['amanhecer', 'dia', 'entardecer', 'noite'];
export const BAND_LABEL: Record<Band, string> = { amanhecer: 'Amanhecer (5–8 h)', dia: 'Dia (8–17 h)', entardecer: 'Entardecer (17–20 h)', noite: 'Noite (20–5 h)' };

export function bandOf(hour: number): Band {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 8) return 'amanhecer';
  if (h >= 8 && h < 17) return 'dia';
  if (h >= 17 && h < 20) return 'entardecer';
  return 'noite';
}

/** Hora do jogo `t` segundos depois do início do dia da rodada. */
export function hourAt(t: number): number {
  return (BENCH_PLAN.dayStartHour + (24 * t) / BENCH_PLAN.daySeconds) % 24;
}

/** Azimute da câmera (rad) `t` segundos depois do início do dia: gira `cameraTurns` voltas ao longo dele. */
export function cameraAzimuthAt(t: number, az0: number): number {
  return az0 + (Math.PI * 2 * BENCH_PLAN.cameraTurns * t) / BENCH_PLAN.daySeconds;
}

/** Quadros acima disto (ms) são pausa (aba escondida), não quadro lento: ficam de fora das estatísticas. */
export const PAUSE_MS = 1000;

export interface Stats {
  n: number;
  /** Tempo médio de quadro (ms) e os percentis 50, 95 e 99. */
  avgMs: number;
  p50: number;
  p95: number;
  p99: number;
  /** FPS médio (1000 / tempo médio) e dos 1% piores quadros (1000 / p99). */
  fps: number;
  fpsLow: number;
  /** Quadros acima de 33,3 ms e de 100 ms. */
  hitches: number;
  long: number;
}

export const EMPTY_STATS: Stats = { n: 0, avgMs: 0, p50: 0, p95: 0, p99: 0, fps: 0, fpsLow: 0, hitches: 0, long: 0 };

/** Percentil `p` (0..1) de uma lista já ordenada (interpolado). */
export function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, p * (sorted.length - 1)));
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** Estatísticas de uma lista de tempos de quadro (ms). */
export function statsOf(frames: readonly number[]): Stats {
  if (!frames.length) return { ...EMPTY_STATS };
  const s = [...frames].sort((a, b) => a - b);
  const avg = s.reduce((a, b) => a + b, 0) / s.length;
  const p99 = percentile(s, 0.99);
  return {
    n: s.length,
    avgMs: avg,
    p50: percentile(s, 0.5),
    p95: percentile(s, 0.95),
    p99,
    fps: 1000 / avg,
    fpsLow: p99 > 0 ? 1000 / p99 : 0,
    hitches: s.filter((v) => v > 33.4).length,
    long: s.filter((v) => v > 100).length,
  };
}

/** Acumula os quadros de uma rodada: tudo, cada faixa do dia, o primeiro e o último minuto. */
export class DayRecorder {
  readonly all: number[] = [];
  readonly bands: Record<Band, number[]> = { amanhecer: [], dia: [], entardecer: [], noite: [] };
  readonly firstMin: number[] = [];
  readonly lastMin: number[] = [];
  /** Quadros de pausa descartados (aba escondida). */
  paused = 0;
  /** Os últimos 60 s precisam ser guardados à parte: ficam numa fila com o instante de cada quadro. */
  private tail: Array<{ t: number; ms: number }> = [];

  /** Um quadro de `ms` ms, `t` segundos depois do começo do dia, com o relógio do jogo em `hour`. */
  push(ms: number, t: number, hour: number): void {
    if (ms > PAUSE_MS) {
      this.paused++;
      return;
    }
    this.all.push(ms);
    this.bands[bandOf(hour)].push(ms);
    if (t < 60) this.firstMin.push(ms);
    this.tail.push({ t, ms });
    while (this.tail.length && this.tail[0].t < t - 60) this.tail.shift();
  }

  /** Fecha a rodada: o último minuto é o que sobrou na fila. */
  finish(): void {
    this.lastMin.length = 0;
    for (const f of this.tail) this.lastMin.push(f.ms);
  }
}

export interface DayStats {
  overall: Stats;
  bands: Record<Band, Stats>;
  firstMin: Stats;
  lastMin: Stats;
  /** Variação do FPS do primeiro para o último minuto (%, negativo = caiu, ex.: aquecimento). */
  trendPct: number;
  paused: number;
}

export function dayStats(r: DayRecorder): DayStats {
  r.finish();
  const firstMin = statsOf(r.firstMin), lastMin = statsOf(r.lastMin);
  return {
    overall: statsOf(r.all),
    bands: Object.fromEntries(BANDS.map((b) => [b, statsOf(r.bands[b])])) as Record<Band, Stats>,
    firstMin,
    lastMin,
    trendPct: firstMin.fps > 0 ? ((lastMin.fps - firstMin.fps) / firstMin.fps) * 100 : 0,
    paused: r.paused,
  };
}

/** Nota de 0 a 100: metade pelo FPS médio e metade pelo FPS dos 1% piores, ambos contra 60 FPS. */
export function scoreOf(s: Pick<Stats, 'fps' | 'fpsLow'>): number {
  const k = (v: number) => Math.max(0, Math.min(1, v / 60));
  return Math.round(100 * (0.5 * k(s.fps) + 0.5 * k(s.fpsLow)));
}

/** O quadro está preso ao teto de 60 FPS (vsync)? Aí a sobra de desempenho não aparece no FPS. */
export function vsyncBound(s: Pick<Stats, 'p50'>, refreshMs = 16.7): boolean {
  return s.p50 > 0 && s.p50 <= refreshMs + 1.2;
}

const f1 = (n: number) => n.toFixed(1);

export interface BenchReportInput {
  when: string;
  device: string;
  preset: string;
  resolution: string;
  day: DayStats;
  /** Tempo médio de GPU por quadro (ms) durante o dia, se o aparelho mede. */
  gpuMs: number | null;
  heapStartMB: number | null;
  heapEndMB: number | null;
  /** Programas de shader compilados durante a rodada (depois do aquecimento). */
  compiled: number;
}

const statLine = (s: Stats) =>
  s.n ? `FPS ${f1(s.fps)} | quadro ${f1(s.avgMs)} ms (p50 ${f1(s.p50)}, p95 ${f1(s.p95)}, p99 ${f1(s.p99)}) | 1% piores ${f1(s.fpsLow)} FPS | >33 ms: ${s.hitches}, >100 ms: ${s.long}` : '(sem quadros)';

/** Texto do relatório do dia completo. */
export function buildDayReport(r: BenchReportInput): string {
  const d = r.day;
  const L: string[] = [
    `=== Benchmark (${r.when}) ===`,
    `Aparelho: ${r.device}`,
    `Preset: ${r.preset} | resolução: ${r.resolution}`,
    `NOTA ${scoreOf(d.overall)}/100 (média ${f1(d.overall.fps)} FPS, 1% piores ${f1(d.overall.fpsLow)} FPS)`,
    vsyncBound(d.overall) ? 'Aviso: o quadro está preso a ~60 FPS (vsync): a folga do aparelho não aparece no FPS.' : '',
    '--- Dia completo (5 min) ---',
    statLine(d.overall),
    r.gpuMs !== null ? `GPU média ${f1(r.gpuMs)} ms/quadro` : 'GPU: sem timer neste navegador',
    '--- Por faixa do dia ---',
    ...BANDS.map((b) => `${BAND_LABEL[b]}: ${statLine(d.bands[b])}`),
    '--- Tendência (aquecimento) ---',
    `1º minuto: ${f1(d.firstMin.fps)} FPS | último minuto: ${f1(d.lastMin.fps)} FPS | variação ${d.trendPct >= 0 ? '+' : ''}${f1(d.trendPct)}%${d.trendPct <= -10 ? ' (QUEDA: provável aquecimento do aparelho)' : ''}`,
    '--- Memória e compilação ---',
    r.heapStartMB !== null && r.heapEndMB !== null ? `Heap JS: ${f1(r.heapStartMB)} → ${f1(r.heapEndMB)} MB (${r.heapEndMB - r.heapStartMB >= 0 ? '+' : ''}${f1(r.heapEndMB - r.heapStartMB)})` : 'Heap: indisponível',
    `Shaders compilados durante a rodada: ${r.compiled}`,
    d.paused ? `Quadros de pausa descartados: ${d.paused}` : '',
  ];
  return L.filter((l) => l !== '').join('\n');
}


/* ---------- Matriz de custo por recurso ---------- */

/** Plano da matriz: cada passo espera `settleS` (shaders recompilam ao trocar sombras, luz...) e mede `measureS`. */
export const MATRIX_PLAN = {
  settleS: 4,
  measureS: 12,
  hour: 17.8,
  /** PixelRatio forçado na matriz: sob carga o aparelho sai do teto de 60 FPS e o custo de cada recurso aparece. */
  loadRatio: 2,
} as const;

/** Um passo: `key` é a chave do painel de FPS que fica DESLIGADA (todas as outras ligadas); 'base' = nada desligado; 'all' = tudo desligado. */
export interface MatrixStep {
  key: string;
  label: string;
}

/** Os passos, na ordem em que rodam (as chaves que recompilam shaders ficam por último). */
export const MATRIX_STEPS: readonly MatrixStep[] = [
  { key: 'base', label: 'Tudo ligado (referência)' },
  { key: 'ocean', label: 'Oceano' },
  { key: 'waves', label: 'Ondas' },
  { key: 'sky', label: 'Céu' },
  { key: 'farTerrain', label: 'Terreno longe' },
  { key: 'nearTerrain', label: 'Terreno perto' },
  { key: 'islands', label: 'Ilhas/construções' },
  { key: 'vegetation', label: 'Vegetação' },
  { key: 'seabed', label: 'Fundo do mar' },
  { key: 'fish', label: 'Peixes' },
  { key: 'windFx', label: 'Vento (riscos)' },
  { key: 'weatherRipples', label: 'Respingos/ondulações' },
  { key: 'terrainFx', label: 'Partículas da areia' },
  { key: 'shipFx', label: 'Partículas do barco' },
  { key: 'lensFlare', label: 'Flare' },
  { key: 'ship', label: 'Meu navio' },
  { key: 'shadows', label: 'Sombras' },
  { key: 'lights', label: 'Luzes' },
  { key: 'pbr', label: 'Luz PBR' },
  { key: 'oceanFoam', label: 'Mar: espuma das ondas' },
  { key: 'oceanWake', label: 'Mar: casco e esteira' },
  { key: 'oceanShore', label: 'Mar: praia/arrebentação' },
  { key: 'oceanSwimFoam', label: 'Mar: espuma do nadador' },
  { key: 'oceanShallow', label: 'Mar: cor do raso' },
  { key: 'oceanSss', label: 'Mar: luz na onda' },
  { key: 'oceanCloud', label: 'Mar: sombra de nuvem' },
  { key: 'oceanRefl', label: 'Mar: reflexo do céu' },
  { key: 'oceanSpec', label: 'Mar: brilho Sol/Lua' },
  { key: 'oceanTint', label: 'Mar: tom por altura' },
  { key: 'oceanDiffuse', label: 'Mar: luz na inclinação' },
  { key: 'oceanScatter', label: 'Mar: cor por espalhamento' },
  { key: 'oceanSunFog', label: 'Mar: névoa quente do Sol' },
  { key: 'all', label: 'Tudo desligado (o que sobra)' },
];

/**
 * Modo "observar": roda online ou offline sem mexer em hora, clima, câmera nem navio. Mede o jogo como está e, em passos
 * curtos, desliga uma parte por vez (navios dos outros, partículas, sons...) para ver quanto o online pesa.
 */
export const OBSERVE_PLAN = { warmupS: 5, settleS: 3, measureS: 10 } as const;
export const OBSERVE_STEPS: readonly MatrixStep[] = [
  { key: 'base', label: 'Como está (referência)' },
  { key: 'remoteShips', label: 'Navios dos outros jogadores' },
  { key: 'shipFx', label: 'Partículas do barco' },
  { key: 'effects', label: 'Fogueiras das ilhas' },
  { key: 'windFx', label: 'Vento (riscos)' },
  { key: 'fauna', label: 'Pessoas e animais' },
  { key: 'audio', label: 'Áudio' },
  { key: 'all', label: 'Tudo desligado (o que sobra)' },
];
export const observeSeconds = (): number => OBSERVE_STEPS.length * (OBSERVE_PLAN.settleS + OBSERVE_PLAN.measureS);

/** Segundos totais da matriz. */
export const matrixSeconds = (): number => MATRIX_STEPS.length * (MATRIX_PLAN.settleS + MATRIX_PLAN.measureS);

export interface StepResult {
  key: string;
  label: string;
  stats: Stats;
  /** Tempo médio de GPU por quadro (ms) no passo, se o aparelho mede. */
  gpuMs: number | null;
}

export interface CostRow {
  key: string;
  label: string;
  /** Milissegundos por quadro que o recurso gasta (referência − passo sem ele). Pode ser ~0 ou negativo (ruído). */
  savedMs: number;
  /** O mesmo em % do quadro de referência. */
  pct: number;
  /** Economia de GPU (ms), se medida. */
  savedGpuMs: number | null;
  /** Abaixo do ruído da medição: tratar como "sem custo mensurável". */
  noise: boolean;
}

/** Diferença abaixo disto (ms) é ruído da medição. */
export const NOISE_MS = 0.4;

/** Custo de cada recurso: tempo médio de quadro da referência menos o do passo sem ele, do que mais pesa ao que menos pesa. */
export function costRows(steps: readonly StepResult[]): { base: StepResult | null; floor: StepResult | null; rows: CostRow[] } {
  const base = steps.find((s) => s.key === 'base') ?? null;
  const floor = steps.find((s) => s.key === 'all') ?? null;
  if (!base || !base.stats.n) return { base, floor, rows: [] };
  const rows = steps
    .filter((s) => s.key !== 'base' && s.key !== 'all' && s.stats.n)
    .map((s): CostRow => {
      const savedMs = base.stats.avgMs - s.stats.avgMs;
      return {
        key: s.key,
        label: s.label,
        savedMs,
        pct: base.stats.avgMs > 0 ? (savedMs / base.stats.avgMs) * 100 : 0,
        savedGpuMs: base.gpuMs !== null && s.gpuMs !== null ? base.gpuMs - s.gpuMs : null,
        noise: Math.abs(savedMs) < NOISE_MS,
      };
    })
    .sort((a, b) => b.savedMs - a.savedMs);
  return { base, floor, rows };
}

/** Texto da matriz de custo para o relatório. */
export function buildMatrixReport(steps: readonly StepResult[], title = '', loadRatio: number = MATRIX_PLAN.loadRatio): string {
  const { base, floor, rows } = costRows(steps);
  if (!base || !base.stats.n) return '--- Custo por recurso ---\n(sem medida)';
  const vs = vsyncBound(base.stats);
  const L = [
    title || `--- Custo por recurso (hora fixa ${MATRIX_PLAN.hour} h, sol de frente, pixelRatio ${loadRatio} para sair do teto de 60 FPS; cada recurso desligado sozinho) ---`,
    `Referência: quadro ${f1(base.stats.avgMs)} ms (${f1(base.stats.fps)} FPS)${base.gpuMs !== null ? `, GPU ${f1(base.gpuMs)} ms` : ''}`,
    vs ? 'Aviso: a referência está presa a ~60 FPS (vsync): o custo em ms de quadro some; use a coluna de GPU quando houver.' : '',
    ...rows.map((r) => `${r.noise ? '  ≈' : r.savedMs > 0 ? '  −' : '  +'} ${r.label}: ${r.savedMs >= 0 ? '' : '+'}${f1(Math.abs(r.savedMs))} ms (${f1(Math.abs(r.pct))}%)${r.savedGpuMs !== null ? ` | GPU ${f1(r.savedGpuMs)} ms` : ''}${r.noise ? ' (dentro do ruído)' : ''}`),
    floor && floor.stats.n ? `Sobra com tudo desligado: ${f1(floor.stats.avgMs)} ms por quadro (${f1(floor.stats.fps)} FPS): o que não é cena 3D (jogo, interface, navegador).` : '',
  ];
  return L.filter((l) => l !== '').join('\n');
}
