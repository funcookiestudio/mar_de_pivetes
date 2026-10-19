import React from 'react';
import { shipState } from '../../core/state';
import { canonicalPos, rebaseState } from '../../core/rebaseCore';
import type { DebugSnapshot, SystemName } from '../../core/debugProfiler';

export const SYSTEMS: Array<[SystemName, string]> = [
  ['lensFlare', 'LensFlare'],
  ['fish', 'Peixes'],
  ['weather', 'Clima/Ondulações'],
  ['terrain', 'Terreno'],
  ['render', 'Render'],
];

const SEAM_BTN: React.CSSProperties = { minHeight: 36, padding: '4px 8px', fontFamily: 'inherit', fontSize: 11, color: '#e6edf7', backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 6, cursor: 'pointer' };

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
    <Section title="Mundo em toro:">
      <div>
        · Local: <b>{shipState.px.toFixed(0)}, {shipState.pz.toFixed(0)}</b> | Canônica: <b>{canonicalPos(shipState.px, shipState.pz).map((v) => v.toFixed(0)).join(', ')}</b> | Rebases: <b>{rebaseState.count}</b>
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
        <button type="button" style={SEAM_BTN} onClick={() => (window as unknown as { __torus?: { goToSeam(): void } }).__torus?.goToSeam()}>
          Ir à emenda (F9)
        </button>
        <button type="button" style={SEAM_BTN} onClick={() => (window as unknown as { __torus?: { goHome(): void } }).__torus?.goHome()}>
          Voltar ao píer
        </button>
      </div>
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
