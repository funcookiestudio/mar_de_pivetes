import * as THREE from 'three';
import { StallTracker } from './perfDiag';
import { historyFrame, setHistorySource, type EffectCounts } from './perfHistory';

export interface PerfOverlayOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  getExtra: () => Record<string, number>;
  /** Efeitos ativos, para o histórico de 10 s (`perfHistory`). */
  getEffects?: () => EffectCounts;
}

interface FrameRecord {
  t: number;
  dtMs: number;
}

const CSV_HEADER = 't,fps,pior_int,pior_total,hitch33,upd_ms,ren_ms,calls,tris,geos,orfas,texs,objs,pr,chunks,edits,parts,balls,hm,ch_add,ch_del,mods';
const MAX_CSV_LINES = 80;
/** Intervalo entre quadros acima disto (ms) é pausa, não quadro lento, para o histórico de 10 s. */
const HISTORY_PAUSE_MS = 5000;

let activeOpts: PerfOverlayOptions | null = null;

let totalTime = 0;
let timer025 = 0;
let timer05 = 0;
let timer2s = 0;
let timer15s = 0;

let frameCount025 = 0;
let currentFpsInt = 60;

let frameCount05 = 0;
let dtSum05 = 0;
let currentAvgMs = 16.6;

// Métricas de quadros e hitches
let worstIntervalMs = 0;
let worstTotalMs = 0;
let hitch33Count = 0;

// Tempos de CPU
let tBegin = 0;
let tBeforeRender = 0;
let accUpdMs = 0;
let accRenMs = 0;
let countCpuFrames = 0;

// Geometrias órfãs e contagem de cena
let sceneObjectCount = 0;
/** Painel de diagnóstico aberto: só então a contagem da cena (2 s) e a análise do CSV (15 s) rodam. */
let panelOpen = false;

/** O painel de diagnóstico abriu ou fechou (o trabalho de medição periódico só roda com ele aberto). */
export function setPerfPanelOpen(open: boolean): void {
  panelOpen = open;
}
let orphanGeosCount = 0;

// Contadores de atividade
const activityCounts: Record<string, number> = {
  hm: 0,
  ch_add: 0,
  ch_del: 0,
  mods: 0
};

/** Compilações de shader e quadros longos (painel de FPS e relatório). */
export const perfStalls = new StallTracker();
/** Fim do quadro anterior (relógio de parede): o `dt` do jogo é limitado a 50 ms e esconderia os quadros lentos. */
let lastFrameEnd = 0;
/** Eventos de travada ainda não escritos no CSV (juntados para não encher o relatório na abertura). */
let stallNote = { compiled: 0, compileFrames: 0, long: 0, worstMs: 0 };
let stallTimer = 0;

const recentFrames: FrameRecord[] = [];
let csvLines: string[] = [CSV_HEADER];

export function perfCount(nome: string, n = 1): void {
  activityCounts[nome] = (activityCounts[nome] || 0) + n;
}

export function perfBeginFrame(): void {
  tBegin = performance.now();
}

export function perfBeforeRender(): void {
  tBeforeRender = performance.now();
}

export interface PerfSnapshot {
  fps: number;
  avgMs: number;
  worstIntervalMs: number;
  worstTotalMs: number;
  hitches: number;
  avgUpdMs: number;
  avgRenMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  orphanGeometries: number;
  textures: number;
  programs: number;
  sceneObjects: number;
  pixelRatio: number;
  activity: { hm: number; ch_add: number; ch_del: number; mods: number };
  extras: Record<string, number>;
  csvLines: number;
  csvMax: number;
}

let snapshot: PerfSnapshot | null = null;
const listeners = new Set<() => void>();

function buildSnapshot(): PerfSnapshot | null {
  if (!activeOpts) return null;
  const info = activeOpts.renderer.info;
  return {
    fps: currentFpsInt,
    avgMs: currentAvgMs,
    worstIntervalMs,
    worstTotalMs,
    hitches: hitch33Count,
    avgUpdMs: countCpuFrames > 0 ? accUpdMs / countCpuFrames : 0,
    avgRenMs: countCpuFrames > 0 ? accRenMs / countCpuFrames : 0,
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    geometries: info.memory.geometries,
    orphanGeometries: orphanGeosCount,
    textures: info.memory.textures,
    programs: info.programs ? info.programs.length : 0,
    sceneObjects: sceneObjectCount,
    pixelRatio: activeOpts.renderer.getPixelRatio(),
    activity: { hm: activityCounts.hm, ch_add: activityCounts.ch_add, ch_del: activityCounts.ch_del, mods: activityCounts.mods },
    extras: activeOpts.getExtra ? activeOpts.getExtra() : {},
    csvLines: csvLines.length,
    csvMax: MAX_CSV_LINES,
  };
}

function notify(): void {
  snapshot = buildSnapshot();
  listeners.forEach((fn) => fn());
}

/** Renderizador ligado à coleta (para o painel de FPS ler o aparelho e a resolução); `null` antes do jogo. */
export function getPerfRenderer(): THREE.WebGLRenderer | null {
  return activeOpts?.renderer ?? null;
}

/** Estado atual para a interface; `null` até a coleta ser ligada. O objeto só muda quando há novidade. */
export function getPerfSnapshot(): PerfSnapshot | null {
  return snapshot;
}

export function subscribePerf(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function trimCsv(): void {
  while (csvLines.length > MAX_CSV_LINES) {
    csvLines.splice(1, 1);
  }
}

function resetInterval(): void {
  worstIntervalMs = 0;
  hitch33Count = 0;
  accUpdMs = 0;
  accRenMs = 0;
  countCpuFrames = 0;
  activityCounts.hm = 0;
  activityCounts.ch_add = 0;
  activityCounts.ch_del = 0;
  activityCounts.mods = 0;
}

function updateSceneObjectCount(): void {
  if (!activeOpts?.scene) return;
  let count = 0;
  activeOpts.scene.traverse(() => {
    count++;
  });
  sceneObjectCount = count;
}

function recordHistory(): void {
  if (!activeOpts) return;

  const extras = activeOpts.getExtra ? activeOpts.getExtra() : {};
  const chunks = extras.chunks ?? 0;
  const edits = extras.edits ?? 0;
  const parts = extras.parts ?? (extras as Record<string, number>).tParticles ?? 0;
  const balls = extras.balls ?? 0;

  // Analisa objetos e geometrias órfãs
  const geoCounts = new Map<string, number>();
  const parentCounts = new Map<string, number>();
  const uniqueGeos = new Set<THREE.BufferGeometry>();

  activeOpts.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      uniqueGeos.add(mesh.geometry);
      const geoType = mesh.geometry.type || 'BufferGeometry';
      const key = `${obj.type}:${geoType}`;
      geoCounts.set(key, (geoCounts.get(key) || 0) + 1);
    } else {
      const key = `${obj.type}:none`;
      geoCounts.set(key, (geoCounts.get(key) || 0) + 1);
    }

    if (obj.parent) {
      const p = obj.parent;
      const parentLabel = p.name ? `${p.type}(${p.name})` : p.type;
      parentCounts.set(parentLabel, (parentCounts.get(parentLabel) || 0) + 1);
    }
  });

  const totalGeos = activeOpts.renderer.info.memory.geometries ?? 0;
  orphanGeosCount = Math.max(0, totalGeos - uniqueGeos.size);

  const t = Math.round(totalTime * 10) / 10;
  const fps = currentFpsInt;
  const pior_int = worstIntervalMs.toFixed(1);
  const pior_total = worstTotalMs.toFixed(1);
  const hitch33 = hitch33Count;
  const upd_ms = (countCpuFrames > 0 ? accUpdMs / countCpuFrames : 0).toFixed(1);
  const ren_ms = (countCpuFrames > 0 ? accRenMs / countCpuFrames : 0).toFixed(1);
  const calls = activeOpts.renderer.info.render.calls;
  const tris = activeOpts.renderer.info.render.triangles;
  const geos = totalGeos;
  const orfas = orphanGeosCount;
  const texs = activeOpts.renderer.info.memory.textures;
  const objs = sceneObjectCount;
  const pr = Number(activeOpts.renderer.getPixelRatio().toFixed(2));

  const hm = activityCounts.hm || 0;
  const ch_add = activityCounts.ch_add || 0;
  const ch_del = activityCounts.ch_del || 0;
  const mods = activityCounts.mods || 0;

  const row = `${t},${fps},${pior_int},${pior_total},${hitch33},${upd_ms},${ren_ms},${calls},${tris},${geos},${orfas},${texs},${objs},${pr},${chunks},${edits},${parts},${balls},${hm},${ch_add},${ch_del},${mods}`;
  csvLines.push(row);

  // Top 8 grupos por tipo:geometria
  const sortedGeos = Array.from(geoCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');

  // Top 8 pais com mais de 30 filhos
  const sortedParents = Array.from(parentCounts.entries())
    .filter(([_, count]) => count > 30)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `pai ${k}=${v}`)
    .join(', ');

  const topLine = sortedParents.length > 0
    ? `#top ${sortedGeos} | ${sortedParents}`
    : `#top ${sortedGeos} | pai (nenhum >30)`;

  csvLines.push(topLine);

  trimCsv();
  resetInterval();

  notify();
}

/** Relatório CSV acumulado (cabeçalho, linhas de 15 s e marcas), pronto para copiar. */
export function getPerfReport(): string {
  return csvLines.join('\n');
}

/** Insere uma marca no relatório, para separar trechos de uma sessão de teste. */
export function markPerf(label?: string): void {
  csvLines.push(`# marca em t=${Math.round(totalTime)} s${label ? ` ${label}` : ''}`);
  trimCsv();
  notify();
}

/** Zera o relatório e os acumuladores de intervalo. */
export function clearPerf(): void {
  csvLines = [CSV_HEADER];
  resetInterval();
  perfStalls.reset();
  worstTotalMs = 0;
  notify();
}

/** Recontagem dos objetos da cena; chamada ao abrir o painel para ele não mostrar um número velho. */
export function refreshPerfSceneCount(): void {
  updateSceneObjectCount();
  notify();
}

/** Liga a coleta ao renderizador e à cena atuais. Pode ser chamada de novo quando a cena é recriada. */
export function setupPerfMetrics(opts: PerfOverlayOptions): void {
  activeOpts = opts;
  setHistorySource({ renderer: () => activeOpts?.renderer ?? null, scene: () => activeOpts?.scene ?? null, effects: opts.getEffects });
  updateSceneObjectCount();
  notify();
}

/** Troca o renderizador observado (o jogo recria o renderizador ao mudar o antialiasing). */
export function setPerfRenderer(renderer: THREE.WebGLRenderer): void {
  if (!activeOpts) return;
  activeOpts = { ...activeOpts, renderer };
  notify();
}

export function perfFrame(gameDt: number): void {
  if (!activeOpts) return;

  const tEnd = performance.now();
  // Duração real do quadro (entre quadros desenhados): o `dt` do jogo vem limitado a 50 ms, o que escondia os quadros
  // lentos e inflava o FPS abaixo de 20. Mais de 1 s é pausa (aba escondida), não quadro lento: fica o `dt` do jogo.
  const wallMs = lastFrameEnd ? tEnd - lastFrameEnd : 0;
  lastFrameEnd = tEnd;
  const dtMs = wallMs > 1000 ? gameDt * 1000 : Math.max(gameDt * 1000, wallMs);
  const dt = dtMs / 1000;
  totalTime += dt;

  const st = perfStalls.observe(activeOpts.renderer.info.programs?.length ?? 0, dtMs);
  if (st.compiled || st.long) {
    stallNote.compiled += st.compiled;
    if (st.compiled) stallNote.compileFrames++;
    if (st.long) stallNote.long++;
    stallNote.worstMs = Math.max(stallNote.worstMs, dtMs);
  }
  stallTimer += dt;
  // No máximo uma linha a cada 5 s: num aparelho travando a todo quadro, o CSV (80 linhas) não enche só disso
  if (stallTimer >= 5 && (stallNote.compiled || stallNote.long)) {
    stallTimer = 0;
    const parts: string[] = [];
    if (stallNote.compiled) parts.push(`compilou +${stallNote.compiled} programas em ${stallNote.compileFrames} quadros`);
    if (stallNote.long) parts.push(`${stallNote.long} quadros >100 ms`);
    const worst = Math.round(stallNote.worstMs);
    stallNote = { compiled: 0, compileFrames: 0, long: 0, worstMs: 0 };
    markPerf(`travada: ${parts.join(', ')} (pior ${worst} ms)`);
  } else if (stallTimer >= 5) stallTimer = 0;

  // Cálculo de CPU timings
  const updMs = tBeforeRender > tBegin ? tBeforeRender - tBegin : 0;
  const renMs = tEnd > tBeforeRender ? tEnd - tBeforeRender : 0;
  accUpdMs += updMs;
  accRenMs += renMs;
  countCpuFrames++;
  // Fora do loop: intervalo entre fins de quadro menos o tempo dentro do nosso loop (inclui a espera normal pelo vsync)
  const loopMs = tBegin > 0 && tEnd > tBegin ? tEnd - tBegin : 0;
  // O histórico usa o intervalo real até 5 s (um aparelho muito lento pode passar de 1 s por quadro); acima disso é
  // pausa (aba escondida)
  const real = wallMs > 0 && wallMs <= HISTORY_PAUSE_MS;
  historyFrame(tEnd, real ? wallMs : dtMs, updMs, renMs, real ? Math.max(0, wallMs - loopMs) : null);

  // Pior quadro do intervalo e total
  if (dtMs > worstIntervalMs) worstIntervalMs = dtMs;
  if (dtMs > worstTotalMs) worstTotalMs = dtMs;
  if (dtMs > 33.3) hitch33Count++;

  recentFrames.push({ t: totalTime, dtMs });
  const cutoff5s = totalTime - 5.0;
  while (recentFrames.length > 0 && recentFrames[0].t < cutoff5s) {
    recentFrames.shift();
  }

  // Acumuladores
  frameCount025++;
  frameCount05++;
  dtSum05 += dtMs;
  timer025 += dt;
  timer05 += dt;
  timer2s += dt;
  timer15s += dt;

  let notifyFrame = false;

  // FPS a cada 0,25 s
  if (timer025 >= 0.25) {
    currentFpsInt = Math.round(frameCount025 / timer025);
    timer025 = 0;
    frameCount025 = 0;
    notifyFrame = true;
  }

  // Atualização a cada 2 s: contagem de objetos
  if (timer2s >= 2.0) {
    timer2s = 0;
    if (panelOpen) updateSceneObjectCount();
  }

  // Atualização de métricas a cada 0,5 s no painel
  if (timer05 >= 0.5) {
    currentAvgMs = dtSum05 / frameCount05;
    timer05 = 0;
    frameCount05 = 0;
    dtSum05 = 0;
    notifyFrame = true;
  }

  // Registro CSV a cada 15 s
  if (timer15s >= 15.0) {
    timer15s = 0;
    if (panelOpen) recordHistory();
    else resetInterval(); // sem o painel: só zera os contadores da janela de 15 s
  }

  if (notifyFrame) notify();
}
