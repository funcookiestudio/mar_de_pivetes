import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  DEBUG_FLAGS,
  debugProfiler,
  getDebugSnapshot,
  setDebugFlag,
  subscribeDebug,
  type DebugSnapshot,
  type DebugToggle,
  type SystemName,
} from '../../core/debugProfiler';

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
  ['ocean', 'Oceano'],
  ['farTerrain', 'Terreno longe'],
  ['nearTerrain', 'Terreno perto'],
  ['ship', 'Navio'],
  ['shadows', 'Sombras'],
  ['lights', 'Luzes'],
  ['pbr', 'Luz PBR'],
  ['wetSand', 'Areia molhada'],
];

const chip = (active: boolean): React.CSSProperties => ({
  padding: '3px 7px',
  margin: '2px 3px 2px 0',
  fontSize: 10,
  fontFamily: 'inherit',
  backgroundColor: active ? '#15803d' : '#334155',
  color: '#fff',
  border: '1px solid ' + (active ? '#22c55e' : '#64748b'),
  borderRadius: 4,
  cursor: 'pointer',
});

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div style={{ marginBottom: 6 }}>
    <div style={{ color: '#a8c0ff', fontWeight: 700 }}>{title}</div>
    {children}
  </div>
);

/** Medições do modo avançado (1 Hz): tempo por sistema, cena, entidades, DOM e memória. */
export const AdvancedStats: React.FC<{ s: DebugSnapshot }> = ({ s }) => (
  <div>
    <Section title="Tempo por sistema (ms, atual / máx):">
      {SYSTEMS.map(([k, label]) => (
        <div key={k}>
          · {label}: <b>{s.times[k].current.toFixed(2)}</b> (máx {s.times[k].max.toFixed(2)})
        </div>
      ))}
    </Section>
    <Section title="Cena:">
      <div>· Malhas: <b>{s.meshes}</b> | Grupos: <b>{s.groups}</b> | Luzes: <b>{s.lights}</b></div>
      <div>· Outros nós 3D: <b>{s.others}</b></div>
    </Section>
    <Section title="Entidades e partículas:">
      <div>· Ripples: <b>{s.extras.ripples}</b> | Splashes: <b>{s.extras.splashes}</b></div>
      <div>· Faíscas: <b>{s.extras.sparks}</b> | Balas: <b>{s.extras.balas}</b> | Fumaça: <b>{s.extras.fumaca}</b></div>
      <div>· Peixes: <b>{s.extras.peixes}</b> | Partículas chão: <b>{s.extras.particulas}</b></div>
      <div>· Archipelago edits: <b>{s.extras.edits}</b></div>
    </Section>
    <Section title="DOM, memória e eventos:">
      <div>· Nós DOM: <b>{s.domNodes}</b> | Heap JS: <b>{s.heap}</b></div>
      <div>
        · Áudio: <b>{s.audio.started}</b> iniciadas / <b>{s.audio.ended}</b> terminadas (ativas:{' '}
        <b style={{ color: s.audio.active > 4 ? '#ff5555' : '#7fe3f0' }}>{s.audio.active}</b>)
      </div>
      {s.instrumented ? (
        <>
          <div>· rAF ativos: <b>{s.raf}</b> | Timers ativos: <b>{s.timers}</b></div>
          <div>· Listeners Window ativos: <b>{s.listeners}</b></div>
        </>
      ) : (
        <div style={{ color: '#94a3b8' }}>· rAF/timers/listeners: só com ?debug=1 no endereço</div>
      )}
    </Section>
    <div style={{ fontSize: 9, color: '#94a3b8', wordBreak: 'break-all' }}>
      Log 10 s ({s.logLines}/120): {s.lastLine || 'gravando a cada 10 segundos...'}
    </div>
  </div>
);

/** Parte "Avançado" do painel de FPS: chaves liga/desliga para isolar custos, medições extras e o log de 10 s. */
export const AdvancedPerf: React.FC<{ onFallback: (text: string) => void }> = ({ onFallback }) => {
  const snap = useSyncExternalStore(subscribeDebug, getDebugSnapshot, getDebugSnapshot);
  const [, force] = useState(0);
  const [copyLabel, setCopyLabel] = useState('Copiar log (10 s)');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = useCallback(() => {
    const text = debugProfiler.getLog();
    const flash = () => {
      setCopyLabel('✓ Copiado!');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopyLabel('Copiar log (10 s)'), 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(flash).catch(() => onFallback(text));
    } else {
      onFallback(text);
    }
  }, [onFallback]);

  return (
    <div
      id="perf-overlay-advanced"
      style={{
        pointerEvents: 'auto',
        marginTop: 8,
        paddingTop: 6,
        borderTop: '1px solid rgba(255, 255, 255, 0.15)',
        maxHeight: 'min(46vh, 340px)',
        overflowY: 'auto',
        touchAction: 'pan-y',
        userSelect: 'text',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', marginBottom: 4 }}>
        {TOGGLES.map(([key, label]) => (
          <button
            key={key}
            style={chip(DEBUG_FLAGS[key])}
            onClick={(e) => {
              e.stopPropagation();
              setDebugFlag(key, !DEBUG_FLAGS[key]);
              force((n) => n + 1);
            }}
          >
            {label}: {DEBUG_FLAGS[key] ? 'ON' : 'OFF'}
          </button>
        ))}
      </div>
      {snap ? <AdvancedStats s={snap} /> : <div style={{ color: '#94a3b8' }}>Medindo... (1 s)</div>}
      <button
        style={{ ...chip(false), width: '100%', margin: '6px 0 0', backgroundColor: 'rgba(56, 189, 248, 0.25)', borderColor: 'rgba(56, 189, 248, 0.55)', color: '#38bdf8' }}
        onClick={(e) => {
          e.stopPropagation();
          copy();
        }}
      >
        {copyLabel}
      </button>
    </div>
  );
};
