/**
 * Texto do histórico e do tempo fora do loop para o relatório e a tabela do painel ("Copiar relatório"). Pura:
 * recebe os dados já coletados (`collectHistoryReport` em `components/perf/HistoryPanel.tsx` junta os do jogo). Fica
 * fora de `historyCore.ts` para ir só no arquivo do painel, baixado ao abrir.
 */
import type { HistorySample, KindAcc, LoafTotals, TopTable } from './historyCore';

type TopRows = ReturnType<TopTable['top']>;

/** Colunas da tabela e do relatório, na ordem. `dec` casas decimais. */
export const HISTORY_COLUMNS: Array<[keyof HistorySample, string, number]> = [
  ['t', 't', 0],
  ['fps', 'fps', 1],
  ['avgMs', 'ms', 1],
  ['worstMs', 'pior', 0],
  ['updMs', 'upd', 1],
  ['renMs', 'ren', 1],
  ['gpuMs', 'gpu', 1],
  ['outMs', 'fora', 1],
  ['gapN', 'gap50', 0],
  ['heapMB', 'heapMB', 0],
  ['objs', 'objs', 0],
  ['calls', 'calls', 0],
  ['tris', 'tris', 0],
  ['geos', 'geos', 0],
  ['texs', 'texs', 0],
  ['progs', 'progs', 0],
  ['dom', 'dom', 0],
  ['ripples', 'rip', 0],
  ['splashes', 'spl', 0],
  ['sparks', 'spk', 0],
  ['balls', 'bal', 0],
  ['smoke', 'fum', 0],
  ['fish', 'pxs', 0],
  ['parts', 'ptc', 0],
  ['remote', 'remotos', 0],
  ['msgIn', 'msgIn/s', 1],
  ['msgOut', 'msgOut/s', 1],
  ['kbIn', 'kBin/s', 1],
  ['kbOut', 'kBout/s', 1],
  ['wsMs', 'wsMs', 1],
  ['longMs', 'longMs', 0],
  ['longN', 'longN', 0],
  ['loafMs', 'loafMs', 0],
  ['reactMs', 'reactMs', 1],
  ['reactCommits', 'commits', 0],
  ['appRenders', 'appRend', 0],
];

/** Contadores que, se só sobem com o tempo, indicam vazamento: entram no "crescimento". */
export const GROWTH_KEYS: Array<keyof HistorySample> = [
  'heapMB', 'objs', 'calls', 'tris', 'geos', 'texs', 'progs', 'dom',
  'ripples', 'splashes', 'sparks', 'balls', 'smoke', 'fish', 'parts', 'remote',
  'avgMs', 'worstMs', 'updMs', 'renMs', 'gpuMs', 'outMs', 'wsMs', 'longMs', 'reactMs', 'appRenders', 'msgIn', 'kbIn',
];

export interface Growth {
  key: keyof HistorySample;
  first: number;
  last: number;
  delta: number;
  /** Variação relativa (%); `null` quando o primeiro valor é 0. */
  pct: number | null;
}

/** Diferença entre a primeira e a última amostra (de cada chave com valor nas duas). */
/** Amostras iniciais (10 s cada) que o crescimento ignora quando há bastante histórico: o carregamento e a compilação de shaders não são crescimento. */
export const GROWTH_WARMUP = 2;

export function computeGrowth(samples: readonly HistorySample[], keys: readonly (keyof HistorySample)[] = GROWTH_KEYS): Growth[] {
  if (samples.length < 2) return [];
  const a = samples.length >= GROWTH_WARMUP + 4 ? samples[GROWTH_WARMUP] : samples[0];
  const b = samples[samples.length - 1];
  const out: Growth[] = [];
  for (const key of keys) {
    const first = a[key];
    const last = b[key];
    if (typeof first !== 'number' || typeof last !== 'number') continue;
    const delta = last - first;
    out.push({ key, first, last, delta, pct: first !== 0 ? (delta / Math.abs(first)) * 100 : null });
  }
  return out;
}

/** Crescimento "suspeito": subiu pelo menos `minPct` % e `minAbs` em valor absoluto. */
export function isSuspiciousGrowth(g: Growth, minPct = 20, minAbs = 1): boolean {
  if (g.delta < minAbs) return false;
  // De zero a uma peça não é crescimento: sem base, só conta a partir de 5
  return g.pct === null ? g.delta >= Math.max(minAbs, 5) : g.pct >= minPct;
}

const fmt = (v: number | null, dec: number) => (v === null || !Number.isFinite(v) ? '-' : dec ? v.toFixed(dec) : String(Math.round(v)));

export function formatGrowth(g: Growth): string {
  const dec = HISTORY_COLUMNS.find((c) => c[0] === g.key)?.[2] ?? 0;
  const sign = g.delta > 0 ? '+' : '';
  return `${g.key} ${fmt(g.first, dec)}→${fmt(g.last, dec)} (${sign}${fmt(g.delta, dec)}${g.pct === null ? '' : `, ${sign}${g.pct.toFixed(0)}%`})`;
}

/** Linhas CSV do histórico (cabeçalho + uma por amostra, da mais velha à mais nova). */
export function historyCsv(samples: readonly HistorySample[]): string {
  const head = HISTORY_COLUMNS.map((c) => c[1]).join(',');
  return [head, ...samples.map((s) => HISTORY_COLUMNS.map(([k, , dec]) => fmt(s[k] as number | null, dec)).join(','))].join('\n');
}

export function formatCell(s: HistorySample, key: keyof HistorySample, dec: number): string {
  return fmt(s[key] as number | null, dec);
}

/** Tira o endereço da página dos nomes de script (só atrapalha a leitura): "e @https://host/_f/1/ e" vira "e @ e". */
export const shortKey = (key: string): string => key.replace(/https?:\/\/\S*\//g, '');

export function formatTop(rows: ReturnType<TopTable['top']>): string {
  return rows.length ? rows.map((r) => `${shortKey(r.key)} ${r.ms.toFixed(0)} ms/${r.n}x (máx ${r.max.toFixed(0)})`).join(' | ') : '(nada)';
}

export function formatLoafTotals(t: LoafTotals): string {
  if (!t.frames) return '0 quadros';
  return `${t.frames} quadros, ${t.ms.toFixed(0)} ms (bloqueio ${t.blockingMs.toFixed(0)}) | scripts ${t.scriptMs.toFixed(0)} | desenho ${t.renderMs.toFixed(0)} (estilo/layout ${t.layoutMs.toFixed(0)}) | sem autor ${t.unattributedMs.toFixed(0)} | pior ${t.worstMs.toFixed(0)} ms`;
}

export function formatKinds(kinds: Record<string, KindAcc>): string {
  const rows = Object.entries(kinds)
    .filter(([, v]) => v.n > 0)
    .sort((a, b) => b[1].ms - a[1].ms)
    .map(([k, v]) => `${k} ${v.n}x ${v.ms.toFixed(1)} ms (máx ${v.max.toFixed(1)}, ${(v.bytes / 1024).toFixed(1)} kB)`);
  return rows.length ? rows.join(' | ') : '(nenhuma)';
}

export interface OffLoopTotals {
  ageSec: number;
  longSupported: boolean;
  loafSupported: boolean;
  longMs: number;
  longN: number;
  longTop: TopRows;
  loaf: LoafTotals;
  loafTop: TopRows;
  netKinds: Record<string, KindAcc>;
  netIn: number;
  netOut: number;
  netInBytes: number;
  netOutBytes: number;
  reactMeasured: boolean;
  reactTop: TopRows;
  renders: Record<string, number>;
  /** Avisos sobre a medição (ex.: atribuição do LoAF com `?debug=1`). */
  notes?: string[];
}

/** O que a última janela de 10 s registrou (formato de `OffLoopWindow`, só o que o texto usa). */
export interface OffLoopLast {
  longMs: number;
  longN: number;
  longTop: TopRows;
  loaf: LoafTotals;
  loafTop: TopRows;
  wsMs: number;
  wsMax: number;
  kinds: Record<string, KindAcc>;
  reactMs: number;
  reactMax: number;
  reactCommits: number;
  reactTop: TopRows;
  renders: Record<string, number>;
}

const fmtRenders = (r: Record<string, number>) => {
  const e = Object.entries(r).filter(([, n]) => n > 0);
  return e.length ? e.map(([k, n]) => `${k} ${n}`).join(' | ') : '(nenhum)';
};

/** Quantas amostras do histórico (10 s cada) vão na tabela do relatório. */
const REPORT_ROWS = 18;

/** Seções "Histórico" e "Fora do loop" do relatório. */
export function buildHistoryReport(samples: readonly HistorySample[], last: OffLoopLast | null, tot: OffLoopTotals): string {
  const L: string[] = [];
  L.push(`--- Histórico (1 amostra / 10 s, ${samples.length} amostras, ${Math.round(tot.ageSec / 60)} min de coleta) ---`);
  if (samples.length) {
    const growth = computeGrowth(samples);
    const sus = growth.filter((g) => isSuspiciousGrowth(g));
    // Só o que mudou de verdade (≥10% ou, sem base, qualquer valor): o resto é ruído na linha
    const moved = growth.filter((g) => (g.pct === null ? g.delta !== 0 : Math.abs(g.pct) >= 10));
    const from = samples.length >= GROWTH_WARMUP + 4 ? `a partir da ${GROWTH_WARMUP + 1}ª amostra` : '1ª → última';
    L.push(`Crescimento (${from}): ${growth.length ? (moved.length ? moved.map(formatGrowth).join(' | ') : 'estável') : 'precisa de 2 amostras'}`);
    if (sus.length) L.push(`SUBIU (≥20%): ${sus.map((g) => g.key).join(', ')}`);
    // Só as amostras mais novas (3 min): o crescimento acima já resume o resto
    if (samples.length > REPORT_ROWS) L.push(`(tabela: últimas ${REPORT_ROWS} de ${samples.length} amostras)`);
    L.push(historyCsv(samples.slice(-REPORT_ROWS)));
  } else {
    L.push('(ainda sem amostra: a primeira sai 10 s depois do início do jogo)');
  }
  L.push('--- Fora do loop ---');
  const sup = `long tasks ${tot.longSupported ? 'sim' : 'não suportado'} | LoAF ${tot.loafSupported ? 'sim' : 'não suportado'} | React.Profiler ${tot.reactMeasured ? 'medindo' : 'sem medida (build de produção: veja os scripts @vendor-react no LoAF)'}`;
  L.push(`Suporte: ${sup}`);
  for (const n of tot.notes ?? []) L.push(`Obs.: ${n}`);
  if (last) {
    L.push('[últimos 10 s]');
    L.push(`Long tasks: ${last.longN} (${last.longMs.toFixed(0)} ms) — ${formatTop(last.longTop)}`);
    L.push(`LoAF: ${formatLoafTotals(last.loaf)}`);
    L.push(`LoAF scripts: ${formatTop(last.loafTop)}`);
    L.push(`WebSocket: ${last.wsMs.toFixed(1)} ms (máx ${last.wsMax.toFixed(1)}) — ${formatKinds(last.kinds)}`);
    L.push(`React: ${last.reactCommits} commits, ${last.reactMs.toFixed(1)} ms (máx ${last.reactMax.toFixed(1)}) — ${formatTop(last.reactTop)} | renders ${fmtRenders(last.renders)}`);
  }
  L.push('[desde o início]');
  L.push(`Long tasks: ${tot.longN} (${tot.longMs.toFixed(0)} ms) — ${formatTop(tot.longTop)}`);
  L.push(`LoAF: ${formatLoafTotals(tot.loaf)}`);
  L.push(`LoAF scripts: ${formatTop(tot.loafTop)}`);
  L.push(`Rede: ${tot.netIn} recebidas (${(tot.netInBytes / 1024).toFixed(0)} kB), ${tot.netOut} enviadas (${(tot.netOutBytes / 1024).toFixed(0)} kB)`);
  L.push(`WebSocket por tipo: ${formatKinds(tot.netKinds)}`);
  L.push(`React: ${formatTop(tot.reactTop)} | renders ${fmtRenders(tot.renders)}`);
  return L.join('\n');
}
