import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import {
  clearPerf,
  getPerfRenderer,
  getPerfReport,
  getPerfSnapshot,
  markPerf,
  perfStalls,
  setPerfPanelOpen,
  subscribePerf,
  type PerfSnapshot,
} from '../../debug/perfMetrics';
import {
  DEBUG_FLAGS,
  debugProfiler,
  getDebugSnapshot,
  isAdvancedDebug,
  setAdvancedDebug,
  setAllDebugFlags,
  setDebugFlag,
  subscribeDebug,
  type DebugToggle,
} from '../../core/debugProfiler';
import { GRAPHICS, SHADOW_MAP_SIZE, saveGraphicsSettings, subscribeGraphicsSettings } from '../../core/graphicsSettings';
import { dynResState } from '../../core/dynamicResolution';
import { cloudScale, CLOUD_SCALE } from '../../ocean/CloudPass';
import { gpuTimer } from '../../debug/gpuTimer';
import {
  buildDiagReport,
  fpsCapLimiting,
  readDeviceInfo,
  RES_CHOICES,
  resOverride,
  setResolutionOverride,
  type DeviceInfo,
  type ResChoice,
} from '../../debug/perfDiag';
import { AdvancedStats, SYSTEMS } from './AdvancedPerf';
import { collectHistoryReport, HistoryTable, OffLoopStats } from './HistoryPanel';
import { subscribeHistory } from '../../debug/perfHistory';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
const fpsColor = (fps: number) => (fps >= 55 ? '#4ade80' : fps >= 35 ? '#facc15' : '#f87171');

/** Chaves de isolamento de custo, na ordem do painel. */
const TOGGLES: Array<[DebugToggle, string]> = [
  ['ocean', 'Oceano'],
  ['sky', 'Céu'],
  ['nearTerrain', 'Terreno perto'],
  ['farTerrain', 'Terreno longe'],
  ['islands', 'Ilhas/construções'],
  ['vegetation', 'Vegetação'],
  ['seabed', 'Fundo do mar'],
  ['fauna', 'Pessoas/animais'],
  ['ship', 'Navio'],
  ['remoteShips', 'Navios remotos'],
  ['effects', 'Efeitos'],
  ['shadows', 'Sombras'],
  ['wetSand', 'Areia molhada'],
  ['lights', 'Luzes'],
  ['pbr', 'Luz PBR'],
  ['lensFlare', 'Flare'],
  ['fish', 'Peixes'],
  ['weatherRipples', 'Clima'],
  ['audio', 'Áudio'],
];

const CLOUD_SCALES = [0.25, 0.5, 1];

function formatNumber(num: number): string {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
  return num.toString();
}

const btn = (active: boolean, tone: 'on' | 'blue' | 'amber' | 'red' = 'on'): React.CSSProperties => {
  const c = { on: ['#15803d', '#22c55e'], blue: ['rgba(56,189,248,0.25)', 'rgba(56,189,248,0.6)'], amber: ['rgba(245,158,11,0.25)', 'rgba(245,158,11,0.6)'], red: ['rgba(239,68,68,0.3)', 'rgba(239,68,68,0.7)'] }[tone];
  return {
    minHeight: 40,
    padding: '6px 6px',
    fontSize: 11,
    fontFamily: 'inherit',
    backgroundColor: active || tone !== 'on' ? c[0] : '#334155',
    color: '#fff',
    border: '1px solid ' + (active || tone !== 'on' ? c[1] : '#64748b'),
    borderRadius: 6,
    cursor: 'pointer',
    touchAction: 'manipulation',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  };
};

const grid = (min: number): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`,
  gap: 6,
});

// Grade responsiva: uma coluna no retrato do celular, duas ou mais na paisagem e no PC; as chaves ocupam duas colunas
// quando há duas. Media query não cabe em estilo inline, por isso o <style>.
const PANEL_CSS = `
.pp-grid{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));align-items:start}
@media (min-width:560px){.pp-wide{grid-column:span 2}}
.pp-full{grid-column:1/-1}
`;

const Card: React.FC<{ title: string; children: React.ReactNode; wide?: boolean; full?: boolean }> = ({ title, children, wide, full }) => (
  <section
    className={full ? 'pp-full' : wide ? 'pp-wide' : undefined}
    style={{
      backgroundColor: 'rgba(15, 23, 42, 0.86)',
      border: '1px solid rgba(255,255,255,0.14)',
      borderRadius: 8,
      padding: '8px 10px',
      minWidth: 0,
    }}
  >
    <div style={{ color: '#38bdf8', fontWeight: 700, marginBottom: 6, fontSize: 12 }}>{title}</div>
    {children}
  </section>
);

const Row: React.FC<{ label: string; children: React.ReactNode; color?: string }> = ({ label, children, color }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
    <span style={{ color: '#cbd5e1', flexShrink: 0 }}>{label}</span>
    <span style={{ color, textAlign: 'right', overflowWrap: 'anywhere' }}>{children}</span>
  </div>
);

/** Texto que volta ao rótulo original depois de um instante. */
function useFlash(idle: string): [string, (msg: string) => void] {
  const [label, setLabel] = useState(idle);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const flash = useCallback(
    (msg: string) => {
      setLabel(msg);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setLabel(idle), 1500);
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
      el.setSelectionRange(0, 999999);
    }, 40);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div
      id="perf-overlay-fallback-modal"
      style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-top)', backgroundColor: 'rgba(0, 0, 0, 0.94)', display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ color: '#38bdf8', fontFamily: 'monospace', fontWeight: 'bold', fontSize: 14 }}>Relatório de Performance</span>
        <button onClick={onClose} style={{ ...btn(false, 'red'), padding: '6px 14px' }}>
          Fechar
        </button>
      </div>
      <div style={{ color: '#94a3b8', fontSize: 11, fontFamily: 'sans-serif', marginBottom: 8 }}>Texto já selecionado. Segure o dedo sobre a área para copiar:</div>
      <textarea
        id="perf-overlay-modal-textarea"
        ref={area}
        readOnly
        value={text}
        style={{ flex: 1, width: '100%', backgroundColor: '#0f172a', color: '#e2e8f0', fontFamily: 'ui-monospace, monospace', fontSize: 11, lineHeight: 1.4, padding: 10, borderRadius: 6, border: '1px solid #334155', boxSizing: 'border-box', resize: 'none' }}
      />
    </div>
  );
};

/** Liga e desliga as nuvens volumétricas (é o ajuste salvo dos Gráficos), marcando a troca no relatório. */
const CloudsButton: React.FC = () => {
  const [on, setOn] = useState(GRAPHICS.cloudsAndSky);
  useEffect(() => subscribeGraphicsSettings((g) => setOn(g.cloudsAndSky)), []);
  return (
    <button
      id="perf-overlay-clouds-btn"
      style={btn(on)}
      onClick={() => {
        const label = `nuvens=${on ? 'OFF' : 'ON'}`;
        markPerf(label);
        debugProfiler.noteEvent(label);
        saveGraphicsSettings({ ...GRAPHICS, cloudsAndSky: !on });
      }}
    >
      Nuvens: {on ? 'ON' : 'OFF'}
    </button>
  );
};

function copyText(text: string, ok: () => void, fail: (t: string) => void): void {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok).catch(() => fail(text));
  else fail(text);
}

/** Ajustes de gráficos que pesam na GPU, para o relatório e o cartão do aparelho. */
function settingsSummary(): Record<string, string | number | boolean> {
  const g = GRAPHICS;
  return {
    preset: g.preset,
    pixelRatio: g.pixelRatio,
    sombras: `${g.shadowQuality} (${SHADOW_MAP_SIZE[g.shadowQuality] || 'sem'} px, ${g.shadowDistance} m)`,
    ondas: g.waveQuality,
    antialias: g.antialias,
    nuvens: g.cloudsAndSky,
    reflexo: g.reflection,
    ilhas: g.islandDetail,
    distancia: g.renderDistance,
    flare: g.lensFlare,
    maxFps: g.maxFps || 'sem limite',
    resDinamica: g.dynamicResolution ? `ligada (min ${Math.round(g.dynamicResolutionMin * 100)}%, alvo ${g.dynamicResolutionTarget} FPS)` : 'desligada',
  };
}

const size = new THREE.Vector2();

/**
 * Painel de diagnóstico em tela cheia (carregado só ao abrir o monitor de FPS): resumo, chaves de isolamento,
 * resolução de teste, aparelho/GPU, tempo por sistema e o relatório. O jogo continua desenhando atrás (fundo
 * translúcido), para a mudança de FPS de cada chave aparecer na hora.
 */
const PerfPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const snap = useSyncExternalStore(subscribePerf, getPerfSnapshot, getPerfSnapshot) as PerfSnapshot | null;
  const dbg = useSyncExternalStore(subscribeDebug, getDebugSnapshot, getDebugSnapshot);
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const [fallback, setFallback] = useState<string | null>(null);
  const [copyLabel, flashCopy] = useFlash('Copiar relatório');
  const [csvLabel, flashCsv] = useFlash('Copiar CSV');
  const [logLabel, flashLog] = useFlash('Copiar log 10 s');
  const [markLabel, flashMark] = useFlash('Marcar');
  const [clearLabel, flashClear] = useFlash('Zerar');
  const renderer = getPerfRenderer();
  const device: DeviceInfo | null = useMemo(() => (renderer ? readDeviceInfo(renderer.getContext()) : null), [renderer]);
  const gpuOk = useMemo(() => gpuTimer.available(), []);
  // Nova amostra do histórico (a cada 10 s): redesenha a tabela
  useEffect(() => subscribeHistory(rerender), []);

  // Aberto: mede a GPU e liga o modo avançado (tempo por sistema). Ao fechar, volta tudo como estava, inclusive a
  // resolução e a escala das nuvens de teste.
  useEffect(() => {
    const wasAdvanced = isAdvancedDebug();
    setPerfPanelOpen(true);
    gpuTimer.enabled = true;
    setAdvancedDebug(true);
    return () => {
      setPerfPanelOpen(false);
      gpuTimer.enabled = false;
      gpuTimer.result = null;
      if (!wasAdvanced) setAdvancedDebug(false);
      if (resOverride.choice !== null) {
        setResolutionOverride(null, window.devicePixelRatio || 1);
        markPerf('resolucao=Ajustes');
      }
      if (cloudScale.value !== CLOUD_SCALE) {
        cloudScale.value = CLOUD_SCALE;
        markPerf(`nuvens_escala=${CLOUD_SCALE}`);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!snap) return null;

  if (renderer) renderer.getDrawingBufferSize(size);
  const canvas = renderer?.domElement;
  const css: [number, number] = canvas ? [canvas.clientWidth, canvas.clientHeight] : [0, 0];
  const buffer: [number, number] = [size.x, size.y];
  const gpu = gpuTimer.result;
  const gpuNote = gpuOk ? 'medindo...' : 'indisponível neste navegador';
  const cpuMs = snap.avgUpdMs + snap.avgRenMs;
  const capped = fpsCapLimiting(GRAPHICS.maxFps, snap.fps);
  // Leitura rápida: quadro bem mais longo que a CPU gasta = esperando a GPU (ou o teto de FPS)
  const verdict = capped
    ? `teto de ${GRAPHICS.maxFps} FPS dos Ajustes`
    : snap.avgMs > cpuMs * 1.5 + 4
      ? 'GPU (quadro bem mais longo que a CPU)'
      : 'CPU (quadro ≈ tempo de CPU)';

  const report = () =>
    buildDiagReport({
      when: new Date().toISOString(),
      fps: snap.fps,
      avgMs: snap.avgMs,
      updMs: snap.avgUpdMs,
      renMs: snap.avgRenMs,
      calls: snap.drawCalls,
      triangles: snap.triangles,
      programs: snap.programs,
      textures: snap.textures,
      geometries: snap.geometries,
      device,
      canvasCss: css,
      buffer,
      pixelRatio: snap.pixelRatio,
      dynScale: dynResState.active ? dynResState.scale : null,
      resChoice: resOverride.choice,
      cloudScale: cloudScale.value,
      settings: settingsSummary(),
      maxFps: GRAPHICS.maxFps,
      flags: { ...DEBUG_FLAGS, nuvens: GRAPHICS.cloudsAndSky },
      gpu,
      gpuNote,
      stalls: perfStalls,
      systems: dbg ? SYSTEMS.map(([k, label]) => [label, dbg.times[k].current, dbg.times[k].max]) : [],
      csv: getPerfReport(),
      log: debugProfiler.getLog(),
      history: collectHistoryReport(),
    });

  const setRes = (c: ResChoice | null) => {
    setResolutionOverride(c, window.devicePixelRatio || 1);
    markPerf(`resolucao=${c === null ? 'Ajustes' : c === 'nativa' ? 'nativa' : c + '%'}`);
    debugProfiler.noteEvent(`resolucao=${c ?? 'Ajustes'}`);
    rerender();
  };

  const settings = settingsSummary();

  return (
    <div
      id="debug-perf-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 'var(--z-perf)',
        backgroundColor: 'rgba(2, 6, 23, 0.45)',
        color: '#f1f5f9',
        fontFamily: MONO,
        fontSize: 11,
        lineHeight: 1.4,
        overflowY: 'auto',
        overflowX: 'hidden',
        overscrollBehavior: 'contain',
        touchAction: 'pan-y',
        WebkitOverflowScrolling: 'touch',
        boxSizing: 'border-box',
        padding: 'max(8px, var(--sa-top)) max(8px, var(--sa-right)) max(8px, var(--sa-bottom)) max(8px, var(--sa-left))',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          border: '1px solid rgba(255,255,255,0.18)',
          borderRadius: 8,
          padding: '4px 8px',
          marginBottom: 8,
        }}
      >
        <span style={{ fontSize: 22, fontWeight: 700, color: fpsColor(snap.fps), minWidth: 44 }}>{snap.fps}</span>
        <span style={{ color: '#94a3b8', flex: '1 1 0', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          FPS · {snap.avgMs.toFixed(1)} ms · GPU {gpu ? `${gpu.total.toFixed(1)} ms` : '—'}
        </span>
        <button id="perf-overlay-copy-btn" style={btn(false, 'blue')} onClick={() => copyText(report(), () => flashCopy('✓ Copiado!'), setFallback)}>
          {copyLabel === 'Copiar relatório' ? 'Copiar' : copyLabel}
        </button>
        <button id="perf-overlay-close-btn" aria-label="Fechar painel" style={{ ...btn(false, 'red'), minWidth: 44, fontSize: 16 }} onClick={onClose}>
          ✕
        </button>
      </header>

      <style>{PANEL_CSS}</style>
      <div className="pp-grid">
        <Card title="Resumo">
          <Row label="FPS" color={fpsColor(snap.fps)}>{snap.fps}</Row>
          {dynResState.active && <Row label="Resolução dinâmica">{Math.round(dynResState.scale * 100)}% (pixelRatio {dynResState.ratio.toFixed(2)})</Row>}
          <Row label="Quadro médio">{snap.avgMs.toFixed(1)} ms</Row>
          <Row label="CPU upd / ren">{snap.avgUpdMs.toFixed(1)} / {snap.avgRenMs.toFixed(1)} ms</Row>
          <Row label="GPU total" color="#93c5fd">{gpu ? `${gpu.total.toFixed(1)} ms` : gpuNote}</Row>
          {gpu && <Row label="  nuvens / cena">{gpu.cloud.toFixed(1)} / {gpu.main.toFixed(1)} ms</Row>}
          <Row label="Limitado por" color="#fbbf24">{verdict}</Row>
          <Row label="Pior 15s / total" color={snap.worstIntervalMs > 33.3 ? '#f87171' : '#facc15'}>
            {snap.worstIntervalMs.toFixed(0)} / {snap.worstTotalMs.toFixed(0)} ms
          </Row>
          <Row label="Hitches >33ms">{snap.hitches}</Row>
          <Row label="Draw calls">{snap.drawCalls}</Row>
          <Row label="Triângulos">{formatNumber(snap.triangles)}</Row>
          <Row label="Geos / texs">{snap.geometries} (órfãs {snap.orphanGeometries}) / {snap.textures}</Row>
          <Row label="Objetos cena">{snap.sceneObjects}</Row>
          <Row label="Programas">{snap.programs}</Row>
          <Row label="Compilações">
            {perfStalls.compileFrames} quadros, +{perfStalls.newPrograms} ({perfStalls.compileMs.toFixed(0)} ms, pior {perfStalls.compileWorstMs.toFixed(0)})
          </Row>
          <Row label="Compilou no jogo" color={perfStalls.compiledSinceStart ? '#f87171' : undefined}>
            {perfStalls.programsAtStart < 0 ? 'carregando' : `+${perfStalls.compiledSinceStart} (início ${perfStalls.programsAtStart})`}
          </Row>
          <Row label="Quadros >100ms" color={perfStalls.longFrames ? '#f87171' : undefined}>
            {perfStalls.longFrames} ({perfStalls.longMs.toFixed(0)} ms)
          </Row>
          <Row label="CSV">{snap.csvLines}/{snap.csvMax}</Row>
        </Card>

        <Card title="Chaves (esconder para medir)" wide>
          <div style={{ ...grid(150), marginBottom: 6 }}>
            {TOGGLES.map(([key, label]) => (
              <button
                key={key}
                id={`perf-toggle-${key}`}
                style={btn(DEBUG_FLAGS[key])}
                onClick={() => {
                  setDebugFlag(key, !DEBUG_FLAGS[key]);
                  rerender();
                }}
              >
                {label}: {DEBUG_FLAGS[key] ? 'ON' : 'OFF'}
              </button>
            ))}
            <CloudsButton />
          </div>
          <div style={grid(150)}>
            <button id="perf-all-off" style={btn(false, 'red')} onClick={() => { setAllDebugFlags(false); rerender(); }}>
              Desligar tudo
            </button>
            <button id="perf-all-on" style={btn(true)} onClick={() => { setAllDebugFlags(true); rerender(); }}>
              Ligar tudo
            </button>
          </div>
          <div style={{ color: '#94a3b8', marginTop: 4 }}>"Nuvens" é o ajuste salvo dos Gráficos: fica de fora do "Desligar tudo".</div>
        </Card>

        <Card title="Resolução (teste, não salva)">
          <div style={{ ...grid(56), marginBottom: 6 }}>
            {RES_CHOICES.map((c) => (
              <button key={c} id={`perf-res-${c}`} style={btn(resOverride.choice === c)} onClick={() => setRes(c)}>
                {c === 'nativa' ? 'Nativa' : `${c}%`}
              </button>
            ))}
            <button id="perf-res-reset" style={btn(resOverride.choice === null)} onClick={() => setRes(null)}>
              Ajustes
            </button>
          </div>
          <Row label="PixelRatio">{snap.pixelRatio.toFixed(2)}{resOverride.choice ? ' (teste)' : dynResState.active ? ' (dinâmica)' : ' (Ajustes)'}</Row>
          <Row label="Escala efetiva">{resOverride.choice ? 'teste manual (dinâmica pausada)' : dynResState.active ? `${Math.round(dynResState.scale * 100)}% dos Ajustes` : '100% (dinâmica desligada)'}</Row>
          <Row label="Buffer de desenho" color="#93c5fd">{buffer[0]}×{buffer[1]} px</Row>
          <Row label="Tela (CSS)">{css[0]}×{css[1]}</Row>
          <Row label="Pixels/quadro">{formatNumber(buffer[0] * buffer[1])}</Row>
          <div style={{ color: '#a8c0ff', fontWeight: 700, margin: '6px 0 4px' }}>Nuvens (fração da resolução)</div>
          <div style={grid(56)}>
            {CLOUD_SCALES.map((k) => (
              <button
                key={k}
                id={`perf-cloud-${k * 100}`}
                style={btn(cloudScale.value === k)}
                onClick={() => {
                  cloudScale.value = k;
                  markPerf(`nuvens_escala=${k}`);
                  debugProfiler.noteEvent(`nuvens_escala=${k}`);
                  rerender();
                }}
              >
                {k * 100}%
              </button>
            ))}
          </div>
        </Card>

        <Card title="GPU / Dispositivo">
          {device ? (
            <>
              <Row label="GPU" color="#93c5fd">{device.renderer}</Row>
              <Row label="Fabricante">{device.vendor}{device.unmasked ? '' : ' (mascarado)'}</Row>
              <Row label="WebGL">{device.webgl}</Row>
              <Row label="Textura máx">{device.maxTexture}</Row>
              <Row label="devicePixelRatio">{device.dpr}</Row>
            </>
          ) : (
            <div style={{ color: '#94a3b8' }}>Sem renderizador.</div>
          )}
          <Row label="Timer de GPU">{gpuOk ? 'disponível' : 'indisponível neste navegador'}</Row>
          <div style={{ color: '#a8c0ff', fontWeight: 700, margin: '6px 0 4px' }}>Ajustes de gráficos</div>
          {Object.entries(settings).map(([k, v]) => (
            <Row key={k} label={k}>{String(v)}</Row>
          ))}
          <Row label="Teto limitando?" color={capped ? '#f87171' : '#4ade80'}>{capped ? 'SIM' : 'não'}</Row>
        </Card>

        <Card title="Tempo por sistema">
          {dbg ? <AdvancedStats s={dbg} /> : <div style={{ color: '#94a3b8' }}>Medindo... (1 s)</div>}
        </Card>

        <Card title="Fora do loop (long tasks, LoAF, rede, React)" wide>
          <OffLoopStats />
        </Card>

        <Card title="Histórico (10 s, mais nova em cima; Δ = última − primeira)" full>
          <HistoryTable />
        </Card>

        <Card title="Ações">
          <div style={grid(120)}>
            <button style={btn(false, 'blue')} onClick={() => copyText(report(), () => flashCopy('✓ Copiado!'), setFallback)}>
              {copyLabel}
            </button>
            <button style={btn(false, 'blue')} onClick={() => copyText(getPerfReport(), () => flashCsv('✓ Copiado!'), setFallback)}>
              {csvLabel}
            </button>
            <button style={btn(false, 'blue')} onClick={() => copyText(debugProfiler.getLog(), () => flashLog('✓ Copiado!'), setFallback)}>
              {logLabel}
            </button>
            <button style={btn(false, 'amber')} onClick={() => { markPerf(); flashMark('✓ Marcado!'); }}>
              {markLabel}
            </button>
            <button style={btn(false, 'red')} onClick={() => { clearPerf(); flashClear('✓ Zerado!'); }}>
              {clearLabel}
            </button>
            <button style={btn(false, 'red')} onClick={onClose}>
              Fechar
            </button>
          </div>
        </Card>
      </div>

      {fallback !== null && <FallbackModal text={fallback} onClose={() => setFallback(null)} />}
    </div>
  );
};

export default PerfPanel;
