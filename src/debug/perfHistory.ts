/**
 * Histórico de desempenho: a cada 10 s uma amostra (FPS, tempos, memória, contagens da cena, efeitos, rede, tempo
 * fora do loop) num anel de 90 (15 min). Roda sempre, mesmo com o painel fechado — senão não haveria histórico ao
 * abrir o painel depois de jogar —, mas barato: por quadro só soma números; o trabalho (percorrer a cena, contar o
 * DOM, ler `performance.memory`) é feito uma vez a cada 10 s. O tempo de GPU é medido em rajada: o timer de GPU liga
 * 1,5 s antes de cada amostra e desliga nela (com o painel aberto ele já fica ligado).
 */
import type * as THREE from 'three';
import { gpuTimer } from './gpuTimer';
import { RingBuffer, type HistorySample } from './historyCore';
import { installOffLoopObservers, netStats, takeWindow, type OffLoopWindow } from './offLoop';

export const HISTORY_EVERY_MS = 10_000;
export const HISTORY_MAX = 90;
/** Antecedência (ms) com que o timer de GPU liga antes da amostra. */
const GPU_BURST_MS = 1500;
/** Quadro com mais que isto (ms) fora do loop conta como "gap". */
const GAP_MS = 50;

/** Contagens de efeitos ativos (as mesmas do modo avançado). */
export interface EffectCounts {
  ripples: number;
  splashes: number;
  sparks: number;
  balls: number;
  smoke: number;
  fish: number;
  parts: number;
}

export interface HistorySource {
  renderer: () => THREE.WebGLRenderer | null;
  scene: () => THREE.Scene | null;
  effects?: () => EffectCounts;
}

export const history = new RingBuffer<HistorySample>(HISTORY_MAX);
/** A janela fora-do-loop da última amostra (top offenders dos últimos 10 s). */
export let lastWindow: OffLoopWindow | null = null;

let source: HistorySource | null = null;
let startAt = 0;
let windowStart = 0;
let frames = 0;
let sumDt = 0;
let worst = 0;
let sumUpd = 0;
let sumRen = 0;
let sumOut = 0;
let outFrames = 0;
let gapN = 0;
let burstOn = false;
const listeners = new Set<() => void>();

export function setHistorySource(src: HistorySource): void {
  source = src;
  installOffLoopObservers();
}

export function subscribeHistory(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Um quadro desenhado: duração (ms), CPU de sistemas/desenho e o tempo entre quadros fora do loop. */
export function historyFrame(now: number, dtMs: number, updMs: number, renMs: number, outMs: number | null): void {
  if (!windowStart) {
    windowStart = startAt = now;
    return;
  }
  frames++;
  sumDt += dtMs;
  if (dtMs > worst) worst = dtMs;
  sumUpd += updMs;
  sumRen += renMs;
  if (outMs !== null) {
    sumOut += outMs;
    outFrames++;
    if (outMs > GAP_MS) gapN++;
  }
  const age = now - windowStart;
  if (!burstOn && age >= HISTORY_EVERY_MS - GPU_BURST_MS) {
    burstOn = true;
    gpuTimer.burst = true;
  }
  if (age >= HISTORY_EVERY_MS) takeSample(now);
}

function heapMB(): number | null {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? m.usedJSHeapSize / 1048576 : null;
}

function takeSample(now: number): void {
  const sec = (now - windowStart) / 1000;
  const r = source?.renderer() ?? null;
  const scene = source?.scene() ?? null;
  let objs = 0;
  scene?.traverse(() => {
    objs++;
  });
  const fx = source?.effects?.();
  const w = takeWindow();
  lastWindow = w;
  const gpu = gpuTimer.result;
  const info = r?.info;
  history.push({
    t: Math.round((now - startAt) / 1000),
    fps: frames / sec,
    avgMs: frames ? sumDt / frames : 0,
    worstMs: worst,
    updMs: frames ? sumUpd / frames : 0,
    renMs: frames ? sumRen / frames : 0,
    gpuMs: gpu ? gpu.total : null,
    outMs: outFrames ? sumOut / outFrames : 0,
    gapN,
    heapMB: heapMB(),
    objs,
    calls: info?.render.calls ?? 0,
    tris: info?.render.triangles ?? 0,
    geos: info?.memory.geometries ?? 0,
    texs: info?.memory.textures ?? 0,
    progs: info?.programs?.length ?? 0,
    dom: typeof document !== 'undefined' ? document.getElementsByTagName('*').length : 0,
    ripples: fx?.ripples ?? 0,
    splashes: fx?.splashes ?? 0,
    sparks: fx?.sparks ?? 0,
    balls: fx?.balls ?? 0,
    smoke: fx?.smoke ?? 0,
    fish: fx?.fish ?? 0,
    parts: fx?.parts ?? 0,
    remote: netStats.remote,
    msgIn: w.msgIn / sec,
    msgOut: w.msgOut / sec,
    kbIn: w.bytesIn / 1024 / sec,
    kbOut: w.bytesOut / 1024 / sec,
    wsMs: w.wsMs,
    longMs: w.longMs,
    longN: w.longN,
    loafMs: w.loaf.ms,
    reactMs: w.reactMs,
    reactCommits: w.reactCommits,
    appRenders: w.renders.App ?? 0,
  });
  // Fim da rajada do timer de GPU (se o painel não estiver medindo, a média velha não deve ficar valendo)
  burstOn = false;
  gpuTimer.burst = false;
  if (!gpuTimer.enabled) gpuTimer.result = null;
  windowStart = now;
  frames = sumDt = worst = sumUpd = sumRen = sumOut = outFrames = gapN = 0;
  listeners.forEach((fn) => fn());
}

/** Amostras da mais velha para a mais nova. */
export function getHistory(): HistorySample[] {
  return history.toArray();
}

/** Segundos desde o início do histórico (para o relatório). */
export function historyAgeSec(now = performance.now()): number {
  return startAt ? (now - startAt) / 1000 : 0;
}

