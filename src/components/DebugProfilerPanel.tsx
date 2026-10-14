import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DEBUG_FLAGS, IS_DEBUG, debugProfiler, getDebugSnapshot, setDebugFlag, setDebugPixelRatio, subscribeDebug, type DebugSnapshot, type DebugToggle, type SystemName } from '../core/debugProfiler';

const SYSTEMS: Array<[SystemName, string]> = [
  ['lensFlare', 'LensFlare'],
  ['fish', 'Peixes'],
  ['weather', 'Clima/Ondulações'],
  ['terrain', 'Terreno'],
  ['render', 'Render'],
];

const TOGGLES: Array<[DebugToggle, string]> = [
  ['lensFlare', 'Flare'],
  ['fish', 'Peixes'],
  ['weatherRipples', 'Clima'],
  ['audio', 'Áudio'],
];

const PIXEL_RATIOS = [1.0, 0.75, 0.5];

const chip = (active: boolean): React.CSSProperties => ({
  padding: '2px 5px',
  margin: '1px 2px',
  fontSize: 9,
  backgroundColor: active ? '#15803d' : '#334155',
  color: '#fff',
  border: '1px solid ' + (active ? '#22c55e' : '#64748b'),
  borderRadius: 3,
  cursor: 'pointer',
});

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div style={{ marginBottom: 6 }}>
    <div style={{ color: '#a8c0ff', fontWeight: 'bold' }}>{title}</div>
    {children}
  </div>
);

const Stats: React.FC<{ s: DebugSnapshot }> = ({ s }) => (
  <div>
    <div style={{ marginBottom: 6, borderBottom: '1px solid #334', paddingBottom: 4, fontWeight: 'bold', color: '#ffc247' }}>
      FPS: <span style={{ color: '#7fe3f0' }}>{s.fps}</span> (Média: {s.avgFps} | Mín: {s.minFps})
    </div>
    <Section title="Tempo por Sistema (ms - Atual / Máx):">
      {SYSTEMS.map(([k, label]) => (
        <div key={k}>
          · {label}: <b>{s.times[k].current.toFixed(2)}</b> ms (máx: {s.times[k].max.toFixed(2)})
        </div>
      ))}
    </Section>
    <Section title="WebGL Renderer:">
      <div>· Draw Calls: <b>{s.calls}</b> | Triângulos: <b>{s.triangles.toLocaleString()}</b></div>
      <div>· Geometrias: <b>{s.geometries}</b> | Texturas: <b>{s.textures}</b></div>
      <div>· Programas Shader: <b>{s.programs}</b></div>
    </Section>
    <Section title="Cena & Luzes (1 Hz):">
      <div>· Malhas: <b>{s.meshes}</b> | Grupos: <b>{s.groups}</b> | Luzes: <b>{s.lights}</b></div>
      <div>· Outros nós 3D: <b>{s.others}</b></div>
    </Section>
    <Section title="Entidades & Partículas:">
      <div>· Ripples: <b>{s.extras.ripples}</b> | Splashes: <b>{s.extras.splashes}</b></div>
      <div>· Faíscas: <b>{s.extras.sparks}</b> | Balas: <b>{s.extras.balas}</b> | Fumaça: <b>{s.extras.fumaca}</b></div>
      <div>· Peixes: <b>{s.extras.peixes}</b> | Partículas chão: <b>{s.extras.particulas}</b></div>
      <div>· Archipelago Edits: <b>{s.extras.edits}</b></div>
    </Section>
    <Section title="DOM & Memória & Eventos:">
      <div>· Nós DOM: <b>{s.domNodes}</b> | Heap JS: <b>{s.heap}</b></div>
      <div>
        · Áudio: <b>{s.audio.started}</b> iniciadas / <b>{s.audio.ended}</b> terminadas (ativas:{' '}
        <b style={{ color: s.audio.active > 4 ? '#ff5555' : '#7fe3f0' }}>{s.audio.active}</b>)
      </div>
      <div>· rAF ativos: <b>{s.raf}</b> | Timers ativos: <b>{s.timers}</b></div>
      <div>· Listeners Window ativos: <b>{s.listeners}</b></div>
    </Section>
    <div style={{ marginTop: 6, paddingTop: 4, borderTop: '1px solid #334' }}>
      <div style={{ fontWeight: 'bold', color: '#ffc247', marginBottom: 2 }}>Buffer Circular ({s.logLines}/60 linhas):</div>
      <div style={{ fontSize: 9, color: '#889', maxHeight: 48, overflowY: 'auto', wordBreak: 'break-all' }}>
        {s.lastLine || 'Gravando a cada 30 segundos...'}
      </div>
    </div>
  </div>
);

/** Painel do profiler de depuração (só com `?debug=1`): chaves liga/desliga, PixelRatio, medições a 1 Hz e o log de 30 s. */
export const DebugProfilerPanel: React.FC = () => {
  const snap = useSyncExternalStore(subscribeDebug, getDebugSnapshot, getDebugSnapshot);
  const [collapsed, setCollapsed] = useState(false);
  const [, force] = useState(0);
  const [copyLabel, setCopyLabel] = useState('📋 Copiar Buffer 30s (Log)');
  const [fallback, setFallback] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!IS_DEBUG) return null;

  const copy = () => {
    const text = debugProfiler.getLog();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopyLabel('✅ Copiado com sucesso!');
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setCopyLabel('📋 Copiar Buffer 30s (Log)'), 2000);
        })
        .catch(() => setFallback(text));
    } else {
      setFallback(text);
    }
  };

  const setPixelRatio = (ratio: number) => {
    setDebugPixelRatio(ratio);
    force((n) => n + 1);
  };

  return (
    <>
      <div
        id="ai-debug-profiler-panel"
        style={{
          position: 'fixed',
          top: 6,
          left: 6,
          zIndex: 999999,
          width: 320,
          maxWidth: '92vw',
          maxHeight: '88vh',
          backgroundColor: 'rgba(10, 16, 28, 0.92)',
          color: '#e2e8f0',
          border: '1px solid #3b82f6',
          borderRadius: 6,
          padding: 8,
          fontFamily: 'monospace, monospace',
          fontSize: 10.5,
          lineHeight: 1.35,
          boxShadow: '0 4px 18px rgba(0,0,0,0.85)',
          overflowY: 'auto',
          pointerEvents: 'auto',
          userSelect: 'text',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, borderBottom: '1px solid #384252', paddingBottom: 4 }}>
          <span style={{ color: '#60a5fa' }}>⚙️ <b>PROFILER DEBUG (?debug=1)</b></span>
          <button
            onClick={() => setCollapsed((c) => !c)}
            style={{ padding: '2px 6px', fontSize: 9.5, backgroundColor: '#1e293b', color: '#cbd5e1', border: '1px solid #475569', borderRadius: 3, cursor: 'pointer' }}
          >
            {collapsed ? 'Expandir' : 'Minimizar'}
          </button>
        </div>

        {!collapsed && (
          <>
            <div style={{ marginBottom: 8, paddingBottom: 6, borderBottom: '1px solid #384252' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', marginBottom: 4 }}>
                {TOGGLES.map(([key, label]) => (
                  <button
                    key={key}
                    style={chip(DEBUG_FLAGS[key])}
                    onClick={() => {
                      setDebugFlag(key, !DEBUG_FLAGS[key]);
                      force((n) => n + 1);
                    }}
                  >
                    {label}: {DEBUG_FLAGS[key] ? 'ON' : 'OFF'}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <span style={{ color: '#94a3b8' }}>PixelRatio:</span>
                {PIXEL_RATIOS.map((r) => (
                  <button key={r} style={chip(DEBUG_FLAGS.pixelRatio === r)} onClick={() => setPixelRatio(r)}>
                    {r}×
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 6 }}>
                <button
                  onClick={copy}
                  style={{ width: '100%', padding: '3px 6px', fontSize: 10, fontWeight: 'bold', backgroundColor: '#0284c7', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}
                >
                  {copyLabel}
                </button>
              </div>
            </div>
            {snap && <Stats s={snap} />}
          </>
        )}
      </div>

      {fallback !== null && (
        <textarea
          readOnly
          autoFocus
          value={fallback}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setFallback(null)}
          style={{
            position: 'fixed',
            bottom: 8,
            left: 8,
            width: 320,
            height: 140,
            zIndex: 1000000,
            backgroundColor: '#111827',
            color: '#f3f4f6',
            fontSize: 9,
            fontFamily: 'monospace',
            border: '1px solid #60a5fa',
            borderRadius: 4,
            padding: 6,
          }}
        />
      )}
    </>
  );
};
