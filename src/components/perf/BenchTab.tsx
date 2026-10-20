import React, { useState, useSyncExternalStore } from 'react';
import { BANDS, BAND_LABEL, BENCH_PLAN, costRows, matrixSeconds, observeSeconds, OBSERVE_PLAN, scoreOf } from '../../bench/benchCore';
import { clearRuns, loadRuns } from '../../bench/benchHistory';
import { benchRunning, benchState, benchVersion, startBench, stopBench, subscribeBench } from '../../bench/benchState';

const C = { card: '#111a2b', line: '#26344d', text: '#e6edf7', muted: '#8fa3bf', accent: '#38bdf8' };
const fpsColor = (fps: number) => (fps >= 55 ? '#4ade80' : fps >= 35 ? '#facc15' : '#f87171');

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const actionBtn = (tone: 'blue' | 'red'): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 14px',
  fontSize: 13,
  fontFamily: 'inherit',
  color: C.text,
  backgroundColor: tone === 'blue' ? '#0c4a6e' : '#7f1d1d',
  border: `1px solid ${tone === 'blue' ? C.accent : '#ef4444'}`,
  borderRadius: 6,
  cursor: 'pointer',
  touchAction: 'manipulation',
});

/** Aba "Benchmark" do painel de FPS: começa a rodada (o painel fecha) e mostra o resultado quando ela termina. */
export const BenchTab: React.FC<{ onStart: () => void; copy: (text: string) => void }> = ({ onStart, copy }) => {
  useSyncExternalStore(subscribeBench, benchVersion, benchVersion);
  const [copied, setCopied] = useState(false);
  const [cleared, setCleared] = useState(0);
  const r = benchState.result;
  const dayTotal = BENCH_PLAN.warmupS + BENCH_PLAN.daySeconds;
  const mx = matrixSeconds();
  const day = r?.day ?? null;
  const cost = r?.matrix ? costRows(r.matrix) : null;
  const runs = cleared >= 0 ? loadRuns() : [];
  const go = (mode: 'full' | 'day' | 'matrix' | 'observe') => () => { startBench(mode); onStart(); };
  return (
    <>
      <section style={{ gridColumn: '1 / -1', backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
        <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Benchmark: um dia completo do jogo</div>
        <div style={{ color: C.muted, marginBottom: 10 }}>
          Mede o FPS ao longo de um dia inteiro ({mmss(BENCH_PLAN.daySeconds)}) depois de {BENCH_PLAN.warmupS} s de aquecimento (~{mmss(dayTotal)} no total). O navio fica parado, a câmera dá uma volta
          (o sol passa de frente) e o clima é fixo, igual em todos os aparelhos. O painel fecha durante a rodada e volta com o relatório. O modo "Observar" também roda online: não mexe em hora, clima nem câmera, só mede o jogo como está e desliga navios dos outros, partículas e sons um por vez. Os demais só offline. A medida de custo por recurso (~{mmss(mx)}) liga cada recurso desligado sozinho, às 17:48, com a resolução dobrada (carga extra para sair do teto de 60 FPS), e mostra quanto ele pesa.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button id="bench-start" style={actionBtn('blue')} disabled={benchRunning()} onClick={go('full')}>
            Completo (~{mmss(dayTotal + mx)})
          </button>
          <button id="bench-start-day" style={actionBtn('blue')} disabled={benchRunning()} onClick={go('day')}>
            Só o dia (~{mmss(dayTotal)})
          </button>
          <button id="bench-start-matrix" style={actionBtn('blue')} disabled={benchRunning()} onClick={go('matrix')}>
            Só custo por recurso (~{mmss(mx)})
          </button>
          <button id="bench-start-observe" style={actionBtn('blue')} disabled={benchRunning()} onClick={go('observe')}>
            Observar, online ou offline (~{mmss(OBSERVE_PLAN.warmupS + observeSeconds())})
          </button>
        </div>
        {benchState.phase === 'refused' && <div style={{ color: '#f87171', marginTop: 8 }}>{benchState.message}</div>}
        {benchState.phase === 'aborted' && <div style={{ color: '#facc15', marginTop: 8 }}>{benchState.message}</div>}
      </section>

      {r && (
        <>
          {day && (<>
          <section style={{ backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Resultado</div>
            <div style={{ fontSize: 34, fontWeight: 700, color: fpsColor(day.overall.fps) }}>{scoreOf(day.overall)}<span style={{ fontSize: 14, color: C.muted }}> / 100</span></div>
            <div>Média {day.overall.fps.toFixed(1)} FPS · 1% piores {day.overall.fpsLow.toFixed(1)} FPS</div>
            <div style={{ color: C.muted }}>
              Quadro p50 {day.overall.p50.toFixed(1)} · p95 {day.overall.p95.toFixed(1)} · p99 {day.overall.p99.toFixed(1)} ms · &gt;33 ms: {day.overall.hitches}
            </div>
            <div style={{ marginTop: 8, color: day.trendPct <= -10 ? '#f87171' : C.muted }}>
              Tendência: {day.firstMin.fps.toFixed(1)} → {day.lastMin.fps.toFixed(1)} FPS ({day.trendPct >= 0 ? '+' : ''}{day.trendPct.toFixed(1)}%)
            </div>
          </section>

          <section style={{ backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Por faixa do dia</div>
            {BANDS.map((b) => {
              const s = day.bands[b];
              return (
                <div key={b} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '1px 0' }}>
                  <span style={{ color: C.muted }}>{BAND_LABEL[b]}</span>
                  <span style={{ color: s.n ? fpsColor(s.fps) : C.muted }}>{s.n ? `${s.fps.toFixed(1)} FPS · p99 ${s.p99.toFixed(1)} ms` : '—'}</span>
                </div>
              );
            })}
          </section>
          </>)}

          {cost && cost.rows.length > 0 && (
            <section style={{ gridColumn: '1 / -1', backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
              <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Custo por recurso (ms por quadro que ele gasta)</div>
              {[...cost.rows].sort((a, b) => b.savedMs - a.savedMs).map((c) => (
                <div key={c.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '1px 0' }}>
                  <span style={{ color: C.muted }}>{c.label}</span>
                  <span style={{ color: c.noise ? C.muted : c.savedMs > 0 ? '#facc15' : C.text }}>
                    {c.noise ? '≈ 0' : `${c.savedMs.toFixed(1)} ms (${c.pct.toFixed(0)}%)`}{c.savedGpuMs !== null ? ` · GPU ${c.savedGpuMs.toFixed(1)}` : ''}
                  </span>
                </div>
              ))}
            </section>
          )}

          <section style={{ gridColumn: '1 / -1', backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ color: C.accent, fontWeight: 700, fontSize: 12 }}>Relatório</span>
              <button id="bench-copy" style={actionBtn('blue')} onClick={() => { copy(r.report); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }}>
                {copied ? '✓ Copiado!' : 'Copiar relatório'}
              </button>
            </div>
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: C.text, fontSize: 11 }}>{r.report}</pre>
          </section>
        </>
      )}
      {runs.length > 0 && (
        <section style={{ gridColumn: '1 / -1', backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ color: C.accent, fontWeight: 700, fontSize: 12 }}>Rodadas anteriores (neste aparelho)</span>
            <button id="bench-clear" style={actionBtn('red')} disabled={benchRunning()} onClick={() => { clearRuns(); setCleared((n) => n + 1); }}>Limpar</button>
          </div>
          {runs.map((x) => (
            <div key={x.when} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '1px 0' }}>
              <span style={{ color: C.muted }}>{x.when.slice(5, 16).replace('T', ' ')} · {x.preset}</span>
              <span style={{ color: x.fps !== null ? fpsColor(x.fps) : C.muted }}>{x.score !== null ? `nota ${x.score} · ${x.fps?.toFixed(1)} FPS · p99 ${x.p99?.toFixed(1)} ms` : 'só custo por recurso'}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
};
