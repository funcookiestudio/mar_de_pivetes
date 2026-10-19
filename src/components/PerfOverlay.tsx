import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BenchHud } from './BenchHud';
import { benchState, startBench, subscribeBench } from '../bench/benchState';
import { getPerfSnapshot, refreshPerfSceneCount, subscribePerf } from '../debug/perfMetrics';

// O painel de diagnóstico (tela cheia) só é baixado ao abrir: fechado, custa só o botão de FPS
const PerfPanel = lazy(() => import('./perf/PerfPanel'));

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
const BTN = 44;

const fpsColor = (fps: number) => (fps >= 55 ? '#4ade80' : fps >= 35 ? '#facc15' : '#f87171');

/** Posição do botão de FPS: ao lado da telemetria (#tel) ou dos botões de ação (#acts), ou no canto. */
function placeButton(btn: HTMLElement): void {
  const anchor = document.getElementById('tel') ?? document.getElementById('acts');
  if (anchor) {
    const rect = anchor.getBoundingClientRect();
    let left = rect.right + 8;
    let top = rect.top;
    if (left + BTN > window.innerWidth - 8) {
      top = rect.bottom + 6;
      left = rect.right - BTN;
    }
    btn.style.left = `${Math.round(left)}px`;
    btn.style.top = `${Math.round(top)}px`;
  } else {
    btn.style.left = 'max(8px, var(--sa-left))';
    btn.style.top = 'max(8px, var(--sa-top))';
  }
}

/**
 * Monitor de desempenho: botão de FPS sempre visível; toque (ou F3) abre o painel de diagnóstico em tela cheia
 * (`perf/PerfPanel.tsx`), com as chaves de isolamento, a resolução de teste, o aparelho/GPU e o relatório.
 */
export const PerfOverlay: React.FC = () => {
  const snap = useSyncExternalStore(subscribePerf, getPerfSnapshot, getPerfSnapshot);
  const [open, setOpen] = useState(false);
  // Ao fim da rodada do benchmark o painel reabre na aba dele, com o relatório
  const [startTab, setStartTab] = useState<'bench' | undefined>(undefined);
  const btnRef = useRef<HTMLButtonElement>(null);
  const ready = snap !== null;

  const toggle = useCallback(() => setOpen((v) => !v), []);
  const close = useCallback(() => {
    setOpen(false);
    setStartTab(undefined);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F3') {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  useEffect(
    () =>
      subscribeBench(() => {
        if (benchState.phase === 'done' || benchState.phase === 'aborted' || benchState.phase === 'refused') {
          setStartTab('bench');
          setOpen(true);
        }
      }),
    [],
  );

  // `?bench=full|day|matrix` no endereço: inicia a rodada sozinha ~3 s depois de abrir (útil para repetir no celular).
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('bench');
    if (m !== 'full' && m !== 'day' && m !== 'matrix') return;
    const id = window.setTimeout(() => startBench(m), 3000);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (open) refreshPerfSceneCount();
  }, [open]);

  const layout = useCallback(() => {
    if (btnRef.current) placeButton(btnRef.current);
  }, []);

  useLayoutEffect(() => {
    if (!ready) return;
    layout();
    window.addEventListener('resize', layout);
    const id = window.setInterval(layout, 1000);
    return () => {
      window.removeEventListener('resize', layout);
      window.clearInterval(id);
    };
  }, [ready, layout]);

  if (!snap) return null;

  return (
    <>
      <button
        id="perf-overlay-fps-btn"
        ref={btnRef}
        aria-label="Monitor de FPS"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        style={{
          position: 'fixed',
          width: BTN,
          height: BTN,
          zIndex: 'var(--z-perf)',
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 15,
          fontWeight: 'bold',
          fontFamily: MONO,
          backgroundColor: '#0f172a',
          color: fpsColor(snap.fps),
          border: '1px solid #475569',
          borderRadius: 8,
          cursor: 'pointer',
          userSelect: 'none',
          touchAction: 'manipulation',
        }}
      >
        {snap.fps}
      </button>

      <BenchHud />

      {open && (
        <Suspense fallback={null}>
          <PerfPanel onClose={close} initialTab={startTab} />
        </Suspense>
      )}
    </>
  );
};
