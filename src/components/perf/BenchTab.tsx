import React, { useState, useSyncExternalStore } from 'react';
import { BANDS, BAND_LABEL, BENCH_PLAN, scoreOf } from '../../bench/benchCore';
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
  const r = benchState.result;
  const total = BENCH_PLAN.warmupS + BENCH_PLAN.daySeconds;
  return (
    <>
      <section style={{ gridColumn: '1 / -1', backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
        <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Benchmark: um dia completo do jogo</div>
        <div style={{ color: C.muted, marginBottom: 10 }}>
          Mede o FPS ao longo de um dia inteiro ({mmss(BENCH_PLAN.daySeconds)}) depois de {BENCH_PLAN.warmupS} s de aquecimento (~{mmss(total)} no total). O navio fica parado, a câmera dá uma volta
          (o sol passa de frente) e o clima é fixo, igual em todos os aparelhos. O painel fecha durante a rodada e volta com o relatório. Só offline.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button id="bench-start" style={actionBtn('blue')} disabled={benchRunning()} onClick={() => { startBench(); onStart(); }}>
            Iniciar benchmark
          </button>
        </div>
        {benchState.phase === 'refused' && <div style={{ color: '#f87171', marginTop: 8 }}>{benchState.message}</div>}
        {benchState.phase === 'aborted' && <div style={{ color: '#facc15', marginTop: 8 }}>{benchState.message}</div>}
      </section>

      {r && (
        <>
          <section style={{ backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Resultado</div>
            <div style={{ fontSize: 34, fontWeight: 700, color: fpsColor(r.day.overall.fps) }}>{scoreOf(r.day.overall)}<span style={{ fontSize: 14, color: C.muted }}> / 100</span></div>
            <div>Média {r.day.overall.fps.toFixed(1)} FPS · 1% piores {r.day.overall.fpsLow.toFixed(1)} FPS</div>
            <div style={{ color: C.muted }}>
              Quadro p50 {r.day.overall.p50.toFixed(1)} · p95 {r.day.overall.p95.toFixed(1)} · p99 {r.day.overall.p99.toFixed(1)} ms · &gt;33 ms: {r.day.overall.hitches}
            </div>
            <div style={{ marginTop: 8, color: r.day.trendPct <= -10 ? '#f87171' : C.muted }}>
              Tendência: {r.day.firstMin.fps.toFixed(1)} → {r.day.lastMin.fps.toFixed(1)} FPS ({r.day.trendPct >= 0 ? '+' : ''}{r.day.trendPct.toFixed(1)}%)
            </div>
          </section>

          <section style={{ backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>Por faixa do dia</div>
            {BANDS.map((b) => {
              const s = r.day.bands[b];
              return (
                <div key={b} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '1px 0' }}>
                  <span style={{ color: C.muted }}>{BAND_LABEL[b]}</span>
                  <span style={{ color: s.n ? fpsColor(s.fps) : C.muted }}>{s.n ? `${s.fps.toFixed(1)} FPS · p99 ${s.p99.toFixed(1)} ms` : '—'}</span>
                </div>
              );
            })}
          </section>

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
    </>
  );
};
