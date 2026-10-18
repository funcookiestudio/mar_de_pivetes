import React from 'react';
import {
  buildHistoryReport,
  computeGrowth,
  formatCell,
  formatKinds,
  formatLoafTotals,
  formatTop,
  HISTORY_COLUMNS,
  isSuspiciousGrowth,
  type OffLoopTotals,
} from '../../debug/historyReport';
import { loaf, longTasks, netStats, reactStats } from '../../debug/offLoop';
import { IS_DEBUG } from '../../core/debugProfiler';
import { getHistory, history, historyAgeSec, lastWindow } from '../../debug/perfHistory';

/** Com `?debug=1` o contador de rAF embrulha todos os callbacks: o LoAF atribui o loop do jogo a debugProfiler.ts. */
const DEBUG_RAF_NOTE = 'com ?debug=1 os callbacks de rAF (o loop do jogo inclusive) aparecem como @debugProfiler.ts no LoAF, porque o contador de rAF os embrulha';

/** Totais desde o início do tempo fora do loop. */
export function offLoopTotals(): OffLoopTotals {
  return {
    ageSec: historyAgeSec(),
    longSupported: longTasks.supported,
    loafSupported: loaf.supported,
    longMs: longTasks.totalMs,
    longN: longTasks.totalN,
    longTop: longTasks.totalTop.top(8),
    loaf: loaf.total,
    loafTop: loaf.totalTop.top(8),
    netKinds: netStats.totalKinds,
    netIn: netStats.totalIn,
    netOut: netStats.totalOut,
    netInBytes: netStats.totalInBytes,
    netOutBytes: netStats.totalOutBytes,
    reactMeasured: reactStats.measured,
    reactTop: reactStats.totalById.top(8),
    renders: reactStats.totalRenders,
    notes: IS_DEBUG ? [DEBUG_RAF_NOTE] : [],
  };
}

/** Seções de histórico e fora do loop do relatório ("Copiar relatório"). */
export function collectHistoryReport(): string {
  return buildHistoryReport(getHistory(), lastWindow, offLoopTotals());
}

const th: React.CSSProperties = { position: 'sticky', top: 0, background: '#0f172a', color: '#93c5fd', padding: '2px 4px', textAlign: 'right', fontWeight: 600 };
const td: React.CSSProperties = { padding: '1px 4px', textAlign: 'right', whiteSpace: 'nowrap' };

/** Tabela do histórico (mais nova em cima) com a linha de crescimento (1ª → última); o que subiu ≥20% fica vermelho. */
export const HistoryTable: React.FC = () => {
  const samples = getHistory();
  if (!samples.length) return <div style={{ color: '#94a3b8' }}>Primeira amostra 10 s depois do início do jogo.</div>;
  const growth = new Map(computeGrowth(samples).map((g) => [g.key, g]));
  const rows = samples.slice().reverse();
  return (
    <div id="perf-history-table" style={{ overflow: 'auto', maxHeight: 340, fontSize: 10 }}>
      <table style={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
        <thead>
          <tr>
            {HISTORY_COLUMNS.map(([k, label]) => (
              <th key={k} style={th}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr style={{ background: 'rgba(56,189,248,0.12)' }}>
            {HISTORY_COLUMNS.map(([k, , dec]) => {
              const g = growth.get(k);
              if (k === 't') return <td key={k} style={{ ...td, color: '#38bdf8' }}>Δ</td>;
              const bad = g && isSuspiciousGrowth(g);
              return (
                <td key={k} style={{ ...td, color: bad ? '#f87171' : '#94a3b8', fontWeight: bad ? 700 : 400 }} title={g ? `${g.first} → ${g.last}` : ''}>
                  {g ? `${g.delta > 0 ? '+' : ''}${dec ? g.delta.toFixed(dec) : Math.round(g.delta)}` : '-'}
                </td>
              );
            })}
          </tr>
          {rows.map((s) => (
            <tr key={s.t} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              {HISTORY_COLUMNS.map(([k, , dec]) => (
                <td key={k} style={td}>{formatCell(s, k, dec)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ overflowWrap: 'anywhere' }}>
    <span style={{ color: '#cbd5e1' }}>{label}: </span>
    {children}
  </div>
);

/** Tempo fora do loop: long tasks, LoAF, WebSocket e React (últimos 10 s e desde o início). */
export const OffLoopStats: React.FC = () => {
  const w = lastWindow;
  const t = offLoopTotals();
  const last = history.latest();
  return (
    <div id="perf-offloop">
      {t.notes?.map((n) => (
        <div key={n} style={{ color: '#94a3b8' }}>Obs.: {n}</div>
      ))}
      <Line label="Suporte">
        longtask {t.longSupported ? 'sim' : 'não'} · LoAF {t.loafSupported ? 'sim' : 'não'} · React.Profiler {t.reactMeasured ? 'medindo' : 'sem medida (produção)'}
      </Line>
      {last && (
        <Line label="Fora do loop / quadro">
          {last.outMs.toFixed(1)} ms (quadros com &gt;50 ms: {last.gapN}) — inclui a espera normal pelo vsync
        </Line>
      )}
      <div style={{ color: '#a8c0ff', fontWeight: 700, margin: '6px 0 2px' }}>Últimos 10 s</div>
      {w ? (
        <>
          <Line label="Long tasks">{w.longN} ({w.longMs.toFixed(0)} ms) — {formatTop(w.longTop)}</Line>
          <Line label="LoAF">{formatLoafTotals(w.loaf)}</Line>
          <Line label="LoAF scripts">{formatTop(w.loafTop)}</Line>
          <Line label="WebSocket">{w.wsMs.toFixed(1)} ms (máx {w.wsMax.toFixed(1)}) — {formatKinds(w.kinds)}</Line>
          <Line label="React">
            {w.reactCommits} commits, {w.reactMs.toFixed(1)} ms — {formatTop(w.reactTop)} · renders App {w.renders.App ?? 0}, OceanUI {w.renders.OceanUI ?? 0}
          </Line>
        </>
      ) : (
        <div style={{ color: '#94a3b8' }}>Primeira janela em 10 s.</div>
      )}
      <div style={{ color: '#a8c0ff', fontWeight: 700, margin: '6px 0 2px' }}>Desde o início ({Math.round(t.ageSec)} s)</div>
      <Line label="Long tasks">{t.longN} ({t.longMs.toFixed(0)} ms) — {formatTop(t.longTop)}</Line>
      <Line label="LoAF">{formatLoafTotals(t.loaf)}</Line>
      <Line label="LoAF scripts">{formatTop(t.loafTop)}</Line>
      <Line label="Rede">
        {t.netIn} recebidas ({(t.netInBytes / 1024).toFixed(0)} kB) · {t.netOut} enviadas ({(t.netOutBytes / 1024).toFixed(0)} kB)
      </Line>
      <Line label="WebSocket por tipo">{formatKinds(t.netKinds)}</Line>
      <Line label="React">{formatTop(t.reactTop)}</Line>
    </div>
  );
};
