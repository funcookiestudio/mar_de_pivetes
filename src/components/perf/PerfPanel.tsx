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
import { cloudScale, CLOUD_SCALE } from '../../ocean/sky/CloudPass';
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
import { BenchTab } from './BenchTab';
import { collectHistoryReport, HistoryTable, OffLoopStats } from './HistoryPanel';
import { subscribeHistory } from '../../debug/perfHistory';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
const fpsColor = (fps: number) => (fps >= 55 ? '#4ade80' : fps >= 35 ? '#facc15' : '#f87171');

/** Nome de cada chave de isolamento de custo. */
const TOGGLE_LABELS: Record<DebugToggle, string> = {
  ocean: 'Oceano',
  sky: 'Céu',
  nearTerrain: 'Terreno perto',
  farTerrain: 'Terreno longe',
  islands: 'Ilhas/construções',
  vegetation: 'Vegetação',
  seabed: 'Fundo do mar',
  ship: 'Meu navio',
  remoteShips: 'Navios remotos',
  fauna: 'Pessoas/animais',
  fish: 'Peixes',
  effects: 'Fogueiras',
  waves: 'Ondas',
  windFx: 'Vento (riscos)',
  weatherRipples: 'Respingos/ondulações',
  terrainFx: 'Partículas da areia',
  shipFx: 'Partículas do barco',
  shadows: 'Sombras',
  wetSand: 'Areia molhada',
  lights: 'Luzes',
  pbr: 'Luz PBR',
  lensFlare: 'Flare',
  audio: 'Áudio',
  oceanFoam: 'Espuma das ondas',
  oceanWake: 'Casco e esteira',
  oceanShore: 'Praia/arrebentação',
  oceanSwimFoam: 'Espuma do nadador',
  oceanShallow: 'Cor do raso',
  oceanSss: 'Luz na onda (SSS)',
  oceanCloud: 'Sombra de nuvem',
  oceanRefl: 'Reflexo do céu',
  oceanSpec: 'Brilho Sol/Lua',
  oceanTint: 'Tom por altura',
  oceanDiffuse: 'Luz na inclinação',
  oceanScatter: 'Cor por espalhamento',
  oceanSunFog: 'Névoa quente do Sol',
};

/** As chaves agrupadas por assunto, na ordem do painel ("Nuvens" é o ajuste dos Gráficos e entra no grupo Mundo). */
const TOGGLE_GROUPS: Array<[string, DebugToggle[]]> = [
  ['Mundo', ['ocean', 'waves', 'sky', 'nearTerrain', 'farTerrain', 'islands', 'vegetation', 'seabed']],
  ['Navios e vida', ['ship', 'remoteShips', 'fauna', 'fish']],
  ['Partículas e efeitos', ['windFx', 'weatherRipples', 'terrainFx', 'shipFx', 'effects']],
  ['Luz', ['shadows', 'wetSand', 'lights', 'pbr', 'lensFlare']],
  ['Shader do mar', ['oceanFoam', 'oceanWake', 'oceanShore', 'oceanSwimFoam', 'oceanShallow', 'oceanSss', 'oceanCloud', 'oceanRefl', 'oceanSpec', 'oceanTint', 'oceanDiffuse', 'oceanScatter', 'oceanSunFog']],
  ['Sistema', ['audio']],
];

type Tab = 'resumo' | 'isolar' | 'historico' | 'aparelho' | 'bench';
const TABS: Array<[Tab, string]> = [
  ['resumo', 'Resumo'],
  ['isolar', 'Isolar'],
  ['historico', 'Histórico'],
  ['aparelho', 'Aparelho'],
  ['bench', 'Benchmark'],
];

/** Cores sólidas do painel (sem transparência, sem sombras). */
const C = { bg: '#0b1220', card: '#111a2b', line: '#26344d', text: '#e6edf7', muted: '#8fa3bf', accent: '#38bdf8' };

const CLOUD_SCALES = [0.25, 0.5, 1];

function formatNumber(num: number): string {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
  return num.toString();
}

type Tone = 'on' | 'blue' | 'amber' | 'red';
const TONES: Record<Tone, [string, string]> = {
  on: ['#166534', '#22c55e'],
  blue: ['#0c4a6e', '#38bdf8'],
  amber: ['#78350f', '#f59e0b'],
  red: ['#7f1d1d', '#ef4444'],
};

/** Botão: `on` mostra ligado (verde) ou desligado (cinza); os outros tons são ações. */
const btn = (active: boolean, tone: Tone = 'on'): React.CSSProperties => {
  const [bg, line] = TONES[tone];
  const lit = active || tone !== 'on';
  return {
    minHeight: 40,
    padding: '6px 8px',
    fontSize: 12,
    fontFamily: 'inherit',
    backgroundColor: lit ? bg : '#1e293b',
    color: C.text,
    border: '1px solid ' + (lit ? line : '#475569'),
    borderRadius: 6,
    cursor: 'pointer',
    touchAction: 'manipulation',
    minWidth: 0,
    lineHeight: 1.2,
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
  };
};

const grid = (min: number): React.CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`,
  gap: 6,
});

// Grade responsiva: uma coluna no retrato do celular, várias no PC. Media query não cabe em estilo inline, por isso o <style>.
const PANEL_CSS = `
.pp-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));align-items:start}
.pp-full{grid-column:1/-1}
`;

const Card: React.FC<{ title: string; children: React.ReactNode; full?: boolean }> = ({ title, children, full }) => (
  <section
    className={full ? 'pp-full' : undefined}
    style={{ backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '10px 12px', minWidth: 0 }}
  >
    <div style={{ color: C.accent, fontWeight: 700, marginBottom: 8, fontSize: 12 }}>{title}</div>
    {children}
  </section>
);

const Row: React.FC<{ label: string; children: React.ReactNode; color?: string }> = ({ label, children, color }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '1px 0' }}>
    <span style={{ color: C.muted, flexShrink: 0 }}>{label}</span>
    <span style={{ color, textAlign: 'right', overflowWrap: 'anywhere' }}>{children}</span>
  </div>
);

/** Subtítulo dentro de um cartão. */
const Sub: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ color: C.muted, fontWeight: 700, fontSize: 11, margin: '10px 0 6px', textTransform: 'uppercase' }}>{children}</div>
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
      style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-top)', backgroundColor: C.bg, display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box' }}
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
    trianguloMar: g.oceanSegments > 0 ? `${g.oceanSegments} segmentos (à mão)` : 'automático',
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
const PerfPanel: React.FC<{ onClose: () => void; initialTab?: Tab }> = ({ onClose, initialTab }) => {
  const snap = useSyncExternalStore(subscribePerf, getPerfSnapshot, getPerfSnapshot) as PerfSnapshot | null;
  const dbg = useSyncExternalStore(subscribeDebug, getDebugSnapshot, getDebugSnapshot);
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const [fallback, setFallback] = useState<string | null>(null);
  const [copyLabel, flashCopy] = useFlash('Copiar relatório');
  const [markLabel, flashMark] = useFlash('Marcar momento');
  const [clearLabel, flashClear] = useFlash('Zerar medições');
  const [tab, setTab] = useState<Tab>(initialTab ?? 'resumo');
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
      events: getPerfReport().split('\n').filter((l) => l.startsWith('# ')).slice(-25),
      history: collectHistoryReport(),
    });

  const setRes = (c: ResChoice | null) => {
    setResolutionOverride(c, window.devicePixelRatio || 1);
    markPerf(`resolucao=${c === null ? 'Ajustes' : c === 'nativa' ? 'nativa' : c + '%'}`);
    debugProfiler.noteEvent(`resolucao=${c ?? 'Ajustes'}`);
    rerender();
  };

  const settings = settingsSummary();
  const flagButton = (key: DebugToggle) => (
    <button
      key={key}
      id={`perf-toggle-${key}`}
      style={btn(DEBUG_FLAGS[key])}
      onClick={() => {
        setDebugFlag(key, !DEBUG_FLAGS[key]);
        rerender();
      }}
    >
      {TOGGLE_LABELS[key]}: {DEBUG_FLAGS[key] ? 'ON' : 'OFF'}
    </button>
  );

  return (
    <div
      id="debug-perf-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        // Tela cheia por cima de tudo (botões de ação, selo da build, Ajustes): nada vaza por trás
        zIndex: 'var(--z-loading)',
        backgroundColor: C.bg,
        color: C.text,
        fontFamily: MONO,
        fontSize: 12,
        lineHeight: 1.45,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        padding: 'max(8px, var(--sa-top)) max(8px, var(--sa-right)) max(8px, var(--sa-bottom)) max(8px, var(--sa-left))',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', backgroundColor: C.card, border: `1px solid ${C.line}`, borderRadius: 8, padding: '6px 10px' }}>
        <span style={{ fontSize: 24, fontWeight: 700, color: fpsColor(snap.fps), minWidth: 48 }}>{snap.fps}</span>
        <span style={{ color: C.muted, flex: '1 1 0', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          FPS · {snap.avgMs.toFixed(1)} ms · GPU {gpu ? `${gpu.total.toFixed(1)} ms` : '—'} · {buffer[0]}×{buffer[1]}
        </span>
        <button id="perf-overlay-copy-btn" style={btn(false, 'blue')} onClick={() => copyText(report(), () => flashCopy('✓ Copiado!'), setFallback)}>
          {copyLabel}
        </button>
        <button id="perf-overlay-close-btn" aria-label="Fechar painel" style={{ ...btn(false, 'red'), minWidth: 44, fontSize: 16 }} onClick={onClose}>
          ✕
        </button>
      </header>

      <nav role="tablist" style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
        {TABS.map(([k, label]) => (
          <button
            key={k}
            id={`perf-tab-${k}`}
            role="tab"
            aria-selected={tab === k}
            style={{ ...btn(tab === k, 'blue'), flex: '1 1 0', backgroundColor: tab === k ? '#0369a1' : '#1e293b', borderColor: tab === k ? C.accent : '#475569' }}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </nav>

      <style>{PANEL_CSS}</style>
      <main style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}>
        <div className="pp-grid">
          {tab === 'resumo' && (
            <>
              <Card title="Desempenho">
                <Row label="FPS" color={fpsColor(snap.fps)}>{snap.fps}</Row>
                {dynResState.active && <Row label="Resolução dinâmica">{Math.round(dynResState.scale * 100)}% (pixelRatio {dynResState.ratio.toFixed(2)})</Row>}
                <Row label="Quadro médio">{snap.avgMs.toFixed(1)} ms</Row>
                <Row label="CPU upd / ren">{snap.avgUpdMs.toFixed(1)} / {snap.avgRenMs.toFixed(1)} ms</Row>
                <Row label="GPU total" color="#93c5fd">{gpu ? `${gpu.total.toFixed(1)} ms` : gpuNote}</Row>
                {gpu && <Row label="  nuvens / cena">{gpu.cloud.toFixed(1)} / {gpu.main.toFixed(1)} ms</Row>}
                <Row label="Limitado por" color="#fbbf24">{verdict}</Row>
                <Row label="Pior 15 s / total" color={snap.worstIntervalMs > 33.3 ? '#f87171' : '#facc15'}>
                  {snap.worstIntervalMs.toFixed(0)} / {snap.worstTotalMs.toFixed(0)} ms
                </Row>
                <Row label="Hitches > 33 ms">{snap.hitches}</Row>
                <Row label="Quadros > 100 ms" color={perfStalls.longFrames ? '#f87171' : undefined}>
                  {perfStalls.longFrames} ({perfStalls.longMs.toFixed(0)} ms)
                </Row>
              </Card>

              <Card title="Cena">
                <Row label="Draw calls">{snap.drawCalls}</Row>
                <Row label="Triângulos">{formatNumber(snap.triangles)}</Row>
                <Row label="Geometrias / texturas">{snap.geometries} (órfãs {snap.orphanGeometries}) / {snap.textures}</Row>
                <Row label="Objetos">{snap.sceneObjects}</Row>
                <Row label="Programas">{snap.programs}</Row>
                <Row label="Compilações">
                  {perfStalls.compileFrames} quadros, +{perfStalls.newPrograms} ({perfStalls.compileMs.toFixed(0)} ms, pior {perfStalls.compileWorstMs.toFixed(0)})
                </Row>
                <Row label="Compilou no jogo" color={perfStalls.compiledSinceStart ? '#f87171' : undefined}>
                  {perfStalls.programsAtStart < 0 ? 'carregando' : `+${perfStalls.compiledSinceStart} (início ${perfStalls.programsAtStart})`}
                </Row>
              </Card>

              <Card title="Marcas do relatório">
                <div style={grid(130)}>
                  <button style={btn(false, 'amber')} onClick={() => { markPerf(); flashMark('✓ Marcado!'); }}>
                    {markLabel}
                  </button>
                  <button style={btn(false, 'red')} onClick={() => { clearPerf(); flashClear('✓ Zerado!'); }}>
                    {clearLabel}
                  </button>
                </div>
                <div style={{ color: C.muted, marginTop: 8 }}>
                  "Marcar momento" anota o instante no relatório; "Zerar medições" recomeça as contagens e a lista de eventos.
                </div>
              </Card>
            </>
          )}

          {tab === 'isolar' && (
            <>
              <Card title="Esconder partes para medir" full>
                <div style={{ ...grid(130), marginBottom: 6 }}>
                  <button id="perf-all-off" style={btn(false, 'red')} onClick={() => { setAllDebugFlags(false); rerender(); }}>
                    Desligar tudo
                  </button>
                  <button id="perf-all-on" style={btn(true)} onClick={() => { setAllDebugFlags(true); rerender(); }}>
                    Ligar tudo
                  </button>
                </div>
                {TOGGLE_GROUPS.map(([title, keys]) => (
                  <div key={title}>
                    <Sub>{title}</Sub>
                    <div style={grid(150)}>
                      {keys.map(flagButton)}
                      {title === 'Mundo' && <CloudsButton />}
                    </div>
                  </div>
                ))}
                <div style={{ color: C.muted, marginTop: 8 }}>"Nuvens" é um ajuste salvo dos Gráficos: fica de fora do "Desligar tudo" (com o Céu desligado elas também não são desenhadas).</div>
              </Card>

              <Card title="Resolução de teste (não salva)">
                <div style={{ ...grid(64), marginBottom: 8 }}>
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
                <Row label="Pixels por quadro">{formatNumber(buffer[0] * buffer[1])}</Row>
                <Sub>Nuvens (fração da resolução)</Sub>
                <div style={grid(64)}>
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
            </>
          )}

          {tab === 'historico' && (
            <>
              <Card title="Histórico (10 s, mais nova em cima; Δ = última − primeira)" full>
                <HistoryTable />
              </Card>
              <Card title="Fora do loop (long tasks, LoAF, rede, React)" full>
                <OffLoopStats />
              </Card>
            </>
          )}

          {tab === 'bench' && <BenchTab onStart={onClose} copy={(t) => copyText(t, () => undefined, setFallback)} />}

          {tab === 'aparelho' && (
            <>
              <Card title="GPU e dispositivo">
                {device ? (
                  <>
                    <Row label="GPU" color="#93c5fd">{device.renderer}</Row>
                    <Row label="Fabricante">{device.vendor}{device.unmasked ? '' : ' (mascarado)'}</Row>
                    <Row label="WebGL">{device.webgl}</Row>
                    <Row label="Textura máx">{device.maxTexture}</Row>
                    <Row label="devicePixelRatio">{device.dpr}</Row>
                  </>
                ) : (
                  <div style={{ color: C.muted }}>Sem renderizador.</div>
                )}
                <Row label="Timer de GPU">{gpuOk ? 'disponível' : 'indisponível neste navegador'}</Row>
                <Row label="Teto de FPS limitando?" color={capped ? '#f87171' : '#4ade80'}>{capped ? 'SIM' : 'não'}</Row>
              </Card>

              <Card title="Ajustes de gráficos">
                {Object.entries(settings).map(([k, v]) => (
                  <Row key={k} label={k}>{String(v)}</Row>
                ))}
              </Card>

              <Card title="Tempo por sistema e mundo">
                {dbg ? <AdvancedStats s={dbg} /> : <div style={{ color: C.muted }}>Medindo... (1 s)</div>}
              </Card>
            </>
          )}
        </div>
      </main>

      {fallback !== null && <FallbackModal text={fallback} onClose={() => setFallback(null)} />}
    </div>
  );
};

export type { Tab as PerfTab };
export default PerfPanel;
