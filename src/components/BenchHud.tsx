import React, { useSyncExternalStore } from 'react';
import { benchRunning, benchState, benchVersion, stopBench, subscribeBench } from '../bench/benchState';

const C = { line: '#26344d', text: '#e6edf7' };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Aviso fixo durante a rodada (o painel está fechado): fase, progresso e um botão para cancelar. */
export const BenchHud: React.FC = () => {
  useSyncExternalStore(subscribeBench, benchVersion, benchVersion);
  if (!benchRunning()) return null;
  const pct = Math.round(benchState.progress * 100);
  const name = benchState.phase === 'warmup' ? 'Aquecimento' : benchState.phase === 'matrix' ? `${benchState.mode === 'observe' ? 'Observar' : 'Custo'}: ${benchState.step || '…'}` : 'Dia';
  const label = `${name} ${mmss(benchState.t)} / ${mmss(benchState.total)}`;
  return (
    <div
      id="bench-hud"
      style={{
        position: 'fixed',
        top: 'max(8px, var(--sa-top))',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 'var(--z-loading)',
        backgroundColor: '#0b1220',
        border: `1px solid ${C.line}`,
        borderRadius: 8,
        padding: '6px 10px',
        color: C.text,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        pointerEvents: 'auto',
      }}
    >
      <span>Benchmark {pct}% · {label}</span>
      <button id="bench-cancel" style={{ minHeight: 32, padding: '2px 10px', fontFamily: 'inherit', fontSize: 12, color: C.text, backgroundColor: '#7f1d1d', border: '1px solid #ef4444', borderRadius: 6, cursor: 'pointer', touchAction: 'manipulation' }} onClick={stopBench}>
        Cancelar
      </button>
    </div>
  );
};
