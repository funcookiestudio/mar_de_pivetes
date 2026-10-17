import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  clearPerf,
  getPerfReport,
  getPerfSnapshot,
  markPerf,
  refreshPerfSceneCount,
  subscribePerf,
  type PerfSnapshot,
} from '../debug/perfMetrics';
import { isAdvancedDebug, setAdvancedDebug, subscribeDebug } from '../core/debugProfiler';
import { AdvancedPerf } from './perf/AdvancedPerf';
import { GRAPHICS, saveGraphicsSettings, subscribeGraphicsSettings } from '../core/graphicsSettings';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
const BTN = 44;
const PANEL_W = 280;
const PANEL_H = 360; // altura estimada até o painel ser medido

const fpsColor = (fps: number) => (fps >= 55 ? '#4ade80' : fps >= 35 ? '#facc15' : '#f87171');

function formatNumber(num: number): string {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
  return num.toString();
}

/** Liga e desliga as nuvens volumétricas (o mesmo ajuste do painel de gráficos), para medir o custo delas. */
const CloudsButton: React.FC = () => {
  const [on, setOn] = useState(GRAPHICS.cloudsAndSky);
  useEffect(() => subscribeGraphicsSettings((g) => setOn(g.cloudsAndSky)), []);
  return (
    <button
      id="perf-overlay-clouds-btn"
      style={ACTION_STYLE(
        on ? 'rgba(34, 197, 94, 0.3)' : 'rgba(148, 163, 184, 0.2)',
        on ? 'rgba(34, 197, 94, 0.7)' : 'rgba(148, 163, 184, 0.5)',
        on ? '#4ade80' : '#cbd5e1',
      )}
      onClick={(e) => {
        e.stopPropagation();
        saveGraphicsSettings({ ...GRAPHICS, cloudsAndSky: !on });
      }}
    >
      Nuvens: {on ? 'ON' : 'OFF'}
    </button>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode; color?: string; bold?: boolean }> = ({ label, children, color, bold }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
    <span>{label}</span>
    <span style={{ color, fontWeight: bold ? 700 : undefined }}>{children}</span>
  </div>
);

const PerfStats: React.FC<{ s: PerfSnapshot }> = ({ s }) => {
  const extras = Object.entries(s.extras);
  return (
    <div style={{ pointerEvents: 'none' }}>
      <div
        style={{
          fontWeight: 700,
          color: '#38bdf8',
          marginBottom: 4,
          borderBottom: '1px solid rgba(255,255,255,0.15)',
          paddingBottom: 2,
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>PERF OVERLAY</span>
        <span style={{ fontSize: 10, color: '#94a3b8' }}>
          CSV {s.csvLines}/{s.csvMax}
        </span>
      </div>
      <Row label="FPS:" color={fpsColor(s.fps)} bold>{s.fps}</Row>
      <Row label="Tempo médio:">{s.avgMs.toFixed(1)} ms</Row>
      <Row label="Pior 15s:" color={s.worstIntervalMs > 33.3 ? '#f87171' : '#facc15'}>{s.worstIntervalMs.toFixed(1)} ms</Row>
      <Row label="Pior total:" color={s.worstTotalMs > 33.3 ? '#f87171' : '#facc15'}>{s.worstTotalMs.toFixed(1)} ms</Row>
      <Row label="Hitches (>33ms):">{s.hitches}</Row>
      <Row label="CPU upd / ren:">{s.avgUpdMs.toFixed(1)} ms / {s.avgRenMs.toFixed(1)} ms</Row>
      <Row label="Draw calls:">{s.drawCalls}</Row>
      <Row label="Triângulos:">{formatNumber(s.triangles)}</Row>
      <Row label="Geometrias:">{s.geometries} (órfãs: {s.orphanGeometries})</Row>
      <Row label="Texturas:">{s.textures}</Row>
      <Row label="Programs:">{s.programs}</Row>
      <Row label="Objetos cena:">{s.sceneObjects}</Row>
      <Row label="PixelRatio:">{s.pixelRatio.toFixed(2)}</Row>
      <Row label="Ativ: hm/ch+/ch-/mod:">
        {s.activity.hm} / {s.activity.ch_add} / {s.activity.ch_del} / {s.activity.mods}
      </Row>
      {extras.length > 0 && (
        <div style={{ marginTop: 4, paddingTop: 4, borderTop: '1px dashed rgba(255,255,255,0.15)' }}>
          {extras.map(([k, v]) => (
            <Row key={k} label={`${k}:`} color="#93c5fd">{v}</Row>
          ))}
        </div>
      )}
    </div>
  );
};

const ACTION_STYLE = (bg: string, border: string, color: string): React.CSSProperties => ({
  pointerEvents: 'auto',
  backgroundColor: bg,
  color,
  border: `1px solid ${border}`,
  borderRadius: 4,
  padding: '4px 6px',
  fontSize: 10,
  fontFamily: 'inherit',
  cursor: 'pointer',
  flex: 1,
  textAlign: 'center',
});

/** Texto que volta ao rótulo original depois de um instante. */
function useFlash(idle: string): [string, (msg: string, ms: number) => void] {
  const [label, setLabel] = useState(idle);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const flash = useCallback(
    (msg: string, ms: number) => {
      setLabel(msg);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setLabel(idle), ms);
    },
    [idle],
  );
  return [label, flash];
}

const FallbackModal: React.FC<{ text: string; onClose: () => void }> = ({ text, onClose }) => {
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const id = window.setTimeout(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.select();
      el.setSelectionRange(0, 99999);
    }, 40);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div
      id="perf-overlay-fallback-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 'var(--z-top)',
        backgroundColor: 'rgba(0, 0, 0, 0.94)',
        display: 'flex',
        flexDirection: 'column',
        padding: 16,
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ color: '#38bdf8', fontFamily: 'monospace', fontWeight: 'bold', fontSize: 14 }}>Relatório de Performance (CSV)</span>
        <button
          onClick={onClose}
          style={{ padding: '6px 14px', backgroundColor: '#ef4444', color: '#fff', border: 'none', borderRadius: 4, fontSize: 12, fontWeight: 'bold', cursor: 'pointer' }}
        >
          Fechar
        </button>
      </div>
      <div style={{ color: '#94a3b8', fontSize: 11, fontFamily: 'sans-serif', marginBottom: 8 }}>
        Texto já selecionado. Segure o dedo sobre a área para copiar:
      </div>
      <textarea
        id="perf-overlay-modal-textarea"
        ref={area}
        readOnly
        value={text}
        style={{
          flex: 1,
          width: '100%',
          backgroundColor: '#0f172a',
          color: '#e2e8f0',
          fontFamily: 'ui-monospace, monospace',
          fontSize: 11,
          lineHeight: 1.4,
          padding: 10,
          borderRadius: 6,
          border: '1px solid #334155',
          boxSizing: 'border-box',
          resize: 'none',
        }}
      />
    </div>
  );
};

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

function placePanel(panel: HTMLElement, btn: HTMLElement): void {
  const r = btn.getBoundingClientRect();
  let top = r.bottom + 6;
  let left = r.left;
  if (left + PANEL_W > window.innerWidth - 8) left = Math.max(8, window.innerWidth - (PANEL_W + 8));
  // Nunca maior que a tela: o excesso rola dentro do painel. Só captura toques quando há o que rolar,
  // para o painel pequeno continuar deixando passar os toques para o jogo.
  panel.style.maxHeight = `${Math.max(120, window.innerHeight - 16)}px`;
  const h = panel.offsetHeight || PANEL_H;
  if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - (h + 8));
  panel.style.pointerEvents = panel.scrollHeight > panel.clientHeight + 1 ? 'auto' : 'none';
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
}

/**
 * Monitor de desempenho: botão de FPS sempre visível; toque (ou F3) abre o painel com as métricas e o relatório CSV.
 * O botão "Avançado" do painel liga as medições extras (tempo por sistema, cena, memória) e as chaves de isolamento.
 */
export const PerfOverlay: React.FC = () => {
  const snap = useSyncExternalStore(subscribePerf, getPerfSnapshot, getPerfSnapshot);
  const [open, setOpen] = useState(false);
  const advanced = useSyncExternalStore(subscribeDebug, isAdvancedDebug, isAdvancedDebug);
  const [fallback, setFallback] = useState<string | null>(null);
  const [copyLabel, flashCopy] = useFlash('Copiar');
  const [markLabel, flashMark] = useFlash('Marcar');
  const [clearLabel, flashClear] = useFlash('Zerar');
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const ready = snap !== null;

  const toggle = useCallback(() => setOpen((v) => !v), []);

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

  useEffect(() => {
    if (open) refreshPerfSceneCount();
  }, [open]);

  const layout = useCallback(() => {
    if (!btnRef.current) return;
    placeButton(btnRef.current);
    if (panelRef.current) placePanel(panelRef.current, btnRef.current);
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

  useLayoutEffect(() => {
    if (open) layout();
  }, [open, advanced, layout]);

  const copy = () => {
    const text = getPerfReport();
    const done = (ok: boolean) => (ok ? flashCopy('✓ Copiado!', 1500) : setFallback(text));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => done(true)).catch(() => done(false));
    } else {
      done(false);
    }
  };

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
          opacity: 0.8,
          zIndex: 'var(--z-perf)',
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 15,
          fontWeight: 'bold',
          fontFamily: MONO,
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
          color: fpsColor(snap.fps),
          border: '1px solid rgba(255, 255, 255, 0.25)',
          borderRadius: 8,
          boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
          cursor: 'pointer',
          userSelect: 'none',
          touchAction: 'manipulation',
          transition: 'opacity 0.2s ease, transform 0.1s ease',
        }}
      >
        {snap.fps}
      </button>

      {open && (
        <div
          id="debug-perf-overlay"
          ref={panelRef}
          style={{
            position: 'fixed',
            zIndex: 'var(--z-perf)',
            pointerEvents: 'none',
            fontFamily: MONO,
            fontSize: 11,
            lineHeight: 1.35,
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            color: '#f1f5f9',
            padding: '8px 10px',
            borderRadius: 6,
            border: '1px solid rgba(255, 255, 255, 0.18)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
            minWidth: 230,
            maxWidth: 310,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            boxSizing: 'border-box',
            userSelect: 'none',
          }}
        >
          <PerfStats s={snap} />
          <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid rgba(255, 255, 255, 0.15)', display: 'flex', gap: 6 }}>
            <button
              style={ACTION_STYLE('rgba(56, 189, 248, 0.25)', 'rgba(56, 189, 248, 0.55)', '#38bdf8')}
              onClick={(e) => {
                e.stopPropagation();
                copy();
              }}
            >
              {copyLabel}
            </button>
            <button
              style={ACTION_STYLE('rgba(245, 158, 11, 0.25)', 'rgba(245, 158, 11, 0.55)', '#fbbf24')}
              onClick={(e) => {
                e.stopPropagation();
                markPerf();
                flashMark('✓ Marcado!', 1000);
              }}
            >
              {markLabel}
            </button>
            <button
              style={ACTION_STYLE('rgba(239, 68, 68, 0.25)', 'rgba(239, 68, 68, 0.55)', '#f87171')}
              onClick={(e) => {
                e.stopPropagation();
                clearPerf();
                flashClear('✓ Zerado!', 1000);
              }}
            >
              {clearLabel}
            </button>
          </div>
          <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
            <CloudsButton />
            <button
              id="perf-overlay-advanced-btn"
              style={ACTION_STYLE(
                advanced ? 'rgba(34, 197, 94, 0.3)' : 'rgba(148, 163, 184, 0.2)',
                advanced ? 'rgba(34, 197, 94, 0.7)' : 'rgba(148, 163, 184, 0.5)',
                advanced ? '#4ade80' : '#cbd5e1',
              )}
              onClick={(e) => {
                e.stopPropagation();
                setAdvancedDebug(!advanced);
              }}
            >
              Avançado: {advanced ? 'ON' : 'OFF'}
            </button>
          </div>
          {advanced && <AdvancedPerf onFallback={setFallback} />}
        </div>
      )}

      {fallback !== null && <FallbackModal text={fallback} onClose={() => setFallback(null)} />}
    </>
  );
};
