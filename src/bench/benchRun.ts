import { benchState, notifyBench } from './benchState';
import { diffText, loadRuns, makeRun, previousOf, saveRun } from './benchHistory';
import {
  BENCH_PLAN, BENCH_WEATHER, DayRecorder, MATRIX_PLAN, MATRIX_STEPS, OBSERVE_PLAN, OBSERVE_STEPS, PAUSE_MS, buildDayReport, buildMatrixReport, cameraAzimuthAt, costRows, dayStats, hourAt, matrixSeconds, observeSeconds, statsOf,
  type StepResult,
} from './benchCore';
import { DEBUG_FLAGS, type DebugToggle } from '../core/debugProfiler';
import { GRAPHICS } from '../core/graphicsSettings';
import { cameraState, playerState } from '../core/state';
import { setFpv } from '../player/playerController';
import { isOnline } from '../net/net';
import { WIND_CFG } from '../world/wind';
import { gpuTimer } from '../debug/gpuTimer';
import { resOverride } from '../debug/perfDiag';
import { readDeviceInfo } from '../debug/perfDiag';
import { seaControl, setUserSea } from '../ocean/sea/seaControl';
import type { SceneRuntime, SceneSystem } from '../ocean/systems/types';

/**
 * Benchmark: durante a rodada, este sistema (chamado primeiro a cada quadro pelo `benchSystem`) toma a hora, a câmera e o clima, mede o tempo
 * real de cada quadro e, ao fim, devolve tudo como estava. Plano: aquecimento (shaders e terreno carregam), depois um
 * dia completo com a câmera dando uma volta (o sol passa de frente uma vez). Só offline, com o navio como está.
 */

interface Run {
  /** Segundos decorridos no aquecimento ou no dia. */
  t: number;
  phase: 'warmup' | 'day' | 'matrix';
  /** Passo da matriz em andamento, os quadros medidos nele e a GPU dele. */
  step: number;
  stepT: number;
  /** Segundos das fases já concluídas (para o progresso total). */
  elapsed: number;
  stepFrames: number[];
  stepGpuSum: number;
  stepGpuN: number;
  steps: StepResult[];
  last: number;
  rec: DayRecorder;
  az0: number;
  heap0: number | null;
  programs0: number;
  gpuSum: number;
  gpuN: number;
  gpuSeen: unknown;
  lastNotify: number;
  restore: () => void;
  wake: { release: () => Promise<void> } | null;
}

let run: Run | null = null;

const heapMB = (): number | null => {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? m.usedJSHeapSize / 1048576 : null;
};

const programCount = (rt: SceneRuntime): number => rt.renderer.info.programs?.length ?? 0;

function refuse(msg: string): void {
  benchState.phase = 'refused';
  benchState.message = msg;
  notifyBench();
}

const observing = (): boolean => benchState.mode === 'observe';
const stepList = () => (observing() ? OBSERVE_STEPS : MATRIX_STEPS);
const stepTimes = () => (observing() ? OBSERVE_PLAN : MATRIX_PLAN);
const warmupSeconds = () => (observing() ? OBSERVE_PLAN.warmupS : BENCH_PLAN.warmupS);

/** Guarda o que a rodada vai mexer e devolve a função que põe tudo de volta. */
function takeOver(rt: SceneRuntime): () => void {
  const dn = rt.dayNightCycle;
  const cc = rt.cameraController;
  const saved = {
    hour: dn.hour, duration: dn.dayDurationSec, playing: dn.isPlaying,
    fpv: cameraState.fpv,
    cam: { az: cc.azimuth, el: cc.elevation, r: cc.radius, auto: cc.autoRotate },
    dyn: GRAPHICS.dynamicResolution,
    amp: seaControl.userAmp, chop: seaControl.userChop,
    wind: { speed: WIND_CFG.speed, gust: WIND_CFG.gustiness, auto: WIND_CFG.auto, dir: WIND_CFG.dir },
    flags: { ...DEBUG_FLAGS },
    gpu: gpuTimer.enabled,
    res: { ratio: resOverride.ratio, choice: resOverride.choice },
  };
  if (!observing()) {
    dn.isPlaying = false;
    dn.dayDurationSec = BENCH_PLAN.daySeconds;
    dn.setTime(BENCH_PLAN.dayStartHour, rt.cameraWorldPos);
    // Sai da 1ª pessoa de verdade (tira a câmera do navio, volta fov/near): só trocar a chave deixava a câmera presa ao navio, balançando com ele
    if (cameraState.fpv) setFpv(false, rt.camera);
    cc.autoRotate = false;
    cc.elevation = 0.2;
    cc.radius = 58;
    GRAPHICS.dynamicResolution = false; // só na memória: não salva nos Ajustes
    setUserSea({ amp: BENCH_WEATHER.waveHeight, chop: BENCH_WEATHER.choppiness });
    WIND_CFG.speed = BENCH_WEATHER.windSpeed;
    WIND_CFG.gustiness = BENCH_WEATHER.gustiness;
    WIND_CFG.auto = false;
  }
  Object.assign(DEBUG_FLAGS, Object.fromEntries(Object.keys(DEBUG_FLAGS).map((k) => [k, true])));
  gpuTimer.enabled = true;
  const watching = observing();
  return () => {
    if (!watching) {
      dn.dayDurationSec = saved.duration;
      dn.setTime(saved.hour, rt.cameraWorldPos);
      dn.isPlaying = saved.playing;
      if (saved.fpv) setFpv(true, rt.camera, undefined, false);
      cc.azimuth = saved.cam.az; cc.elevation = saved.cam.el; cc.radius = saved.cam.r; cc.autoRotate = saved.cam.auto;
      GRAPHICS.dynamicResolution = saved.dyn;
      setUserSea({ amp: saved.amp, chop: saved.chop });
      Object.assign(WIND_CFG, { speed: saved.wind.speed, gustiness: saved.wind.gust, auto: saved.wind.auto, dir: saved.wind.dir });
    }
    Object.assign(DEBUG_FLAGS, saved.flags);
    resOverride.ratio = saved.res.ratio;
    resOverride.choice = saved.res.choice;
    resOverride.dirty = true;
    gpuTimer.enabled = saved.gpu;
    if (!saved.gpu) gpuTimer.result = null;
  };
}

function begin(rt: SceneRuntime): void {
  if (isOnline() && !observing()) return refuse('O benchmark só roda offline (o servidor decide hora, vento e ondas).');
  if (playerState.m !== 'ship' && !observing()) return refuse('Volte ao navio para rodar o benchmark.');
  const restore = takeOver(rt);
  try {
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    void nav.wakeLock?.request('screen').then((w) => {
      if (run) run.wake = w;
      else void w.release();
    }).catch(() => {});
  } catch { /* sem wake lock: a tela pode apagar */ }
  run = {
    t: 0, phase: 'warmup', step: 0, stepT: 0, elapsed: 0, stepFrames: [], stepGpuSum: 0, stepGpuN: 0, steps: [], last: performance.now(), rec: new DayRecorder(), az0: rt.cameraController.azimuth,
    heap0: null, programs0: 0, gpuSum: 0, gpuN: 0, gpuSeen: null, lastNotify: 0, restore, wake: null,
  };
  benchState.phase = 'warmup';
  benchState.result = null;
  benchState.message = 'Toque em Cancelar para parar. Não mexa no jogo durante a rodada.';
  benchState.total = warmupSeconds();
  benchState.step = '';
  notifyBench();
}

/** Segundos de cada fase da rodada, conforme o modo (a soma é o total do progresso). */
function planSeconds(): { day: number; matrix: number; total: number } {
  if (observing()) return { day: 0, matrix: observeSeconds(), total: OBSERVE_PLAN.warmupS + observeSeconds() };
  const day = benchState.mode === 'matrix' ? 0 : BENCH_PLAN.daySeconds;
  const matrix = benchState.mode === 'day' ? 0 : matrixSeconds();
  return { day, matrix, total: BENCH_PLAN.warmupS + day + matrix };
}

/** Liga todas as chaves do painel e desliga só a do passo (`base`: nenhuma; `all`: todas). */
function applyStepFlags(key: string): void {
  const flags = DEBUG_FLAGS as Record<string, boolean>;
  for (const k of Object.keys(flags)) flags[k] = key !== 'all';
  if (key !== 'base' && key !== 'all') flags[key as DebugToggle] = false;
}

function startMatrixStep(rt: SceneRuntime, i: number): void {
  if (!run) return;
  run.step = i;
  run.stepT = 0;
  run.stepFrames = [];
  run.stepGpuSum = 0;
  run.stepGpuN = 0;
  run.gpuSeen = null;
  applyStepFlags(stepList()[i].key);
  benchState.step = stepList()[i].label;
  if (i === 0 && !observing()) {
    rt.dayNightCycle.setTime(MATRIX_PLAN.hour, rt.cameraWorldPos);
    // Câmera de frente para o sol (o pior caso: halo, flare e reflexo no mar): olha para onde o sol está
    const sun = rt.uniforms.uSunD.value;
    run.az0 = Math.atan2(-sun.x, -sun.z);
  }
}

function enterMatrix(rt: SceneRuntime): void {
  if (!run) return;
  run.phase = 'matrix';
  run.t = 0;
  run.elapsed += benchState.mode === 'matrix' || observing() ? 0 : BENCH_PLAN.daySeconds;
  benchState.phase = 'matrix';
  benchState.total = observing() ? observeSeconds() : matrixSeconds();
  if (!observing()) {
    resOverride.ratio = MATRIX_PLAN.loadRatio; // carga extra só na matriz (o dia usa a resolução do jogador)
    resOverride.dirty = true;
  }
  startMatrixStep(rt, 0);
  notifyBench();
}

function end(rt: SceneRuntime, ok: boolean): void {
  const r = run;
  if (!r) return;
  run = null;
  const withDay = benchState.mode !== 'matrix' && !observing();
  const withMatrix = benchState.mode !== 'day';
  const obsTitle = observing() ? `--- Observação (${isOnline() ? 'online' : 'offline'}; hora, clima e câmera como estão; cada parte desligada sozinha) ---` : '';
  const day = ok && withDay ? dayStats(r.rec) : null;
  const dev = readDeviceInfo(rt.renderer.getContext());
  const when = new Date().toISOString();
  const resolution = `pixelRatio ${rt.renderer.getPixelRatio().toFixed(2)}`;
  const compiled = Math.max(0, programCount(rt) - r.programs0);
  const heapEnd = heapMB();
  r.restore();
  void r.wake?.release().catch(() => {});
  if (ok) {
    const parts: string[] = [];
    if (day) {
      parts.push(buildDayReport({ when, device: dev.renderer, preset: GRAPHICS.preset, resolution, day, gpuMs: r.gpuN ? r.gpuSum / r.gpuN : null, heapStartMB: r.heap0, heapEndMB: heapEnd, compiled }));
    } else {
      parts.push(`=== Benchmark: ${observing() ? 'observação' : 'custo por recurso'} (${when}) ===\nAparelho: ${dev.renderer}\nPreset: ${GRAPHICS.preset} | resolução: ${resolution}`);
    }
    if (withMatrix) parts.push(buildMatrixReport(r.steps, obsTitle));
    const cost = withMatrix ? Object.fromEntries(costRows(r.steps).rows.map((c) => [c.key, c.savedMs])) : null;
    const saved = makeRun({ when, device: dev.renderer, preset: GRAPHICS.preset, resolution }, day, cost);
    const before = previousOf(saved, loadRuns());
    if (before) parts.push(diffText(saved, before));
    saveRun(saved);
    benchState.result = { day, matrix: withMatrix ? r.steps : null, report: parts.join('\n') };
    benchState.phase = 'done';
    benchState.message = '';
    benchState.progress = 1;
  } else {
    benchState.phase = 'aborted';
    benchState.message = 'Rodada cancelada: os ajustes foram devolvidos.';
  }
  notifyBench();
}

/** O sistema da rodada (carregado sob demanda pelo `benchSystem` do jogo, ao pedir o primeiro benchmark). */
export const benchRunSystem: SceneSystem = {
  name: 'bench',
  update(rt) {
    const req = benchState.request;
    benchState.request = null;
    if (req === 'start' && !run) begin(rt);
    else if (req === 'stop' && run) return end(rt, false);
    if (!run) return;

    const now = performance.now();
    const ms = now - run.last;
    run.last = now;
    // Aba escondida ou pausa longa: o relógio da rodada não anda
    if (ms > PAUSE_MS) {
      if (run.phase === 'day') run.rec.paused++;
      return;
    }
    run.t += ms / 1000;
    const g = gpuTimer.result;
    const newGpu = g && g !== run.gpuSeen ? g : null;
    if (newGpu) run.gpuSeen = g;

    if (run.phase === 'warmup') {
      if (!observing()) {
        rt.dayNightCycle.setTime(BENCH_PLAN.dayStartHour, rt.cameraWorldPos);
        rt.cameraController.azimuth = run.az0;
      }
      if (run.t >= warmupSeconds()) {
        run.elapsed = warmupSeconds();
        run.heap0 = heapMB();
        run.programs0 = programCount(rt);
        if (benchState.mode === 'matrix' || observing()) enterMatrix(rt);
        else {
          run.phase = 'day';
          run.t = 0;
          benchState.phase = 'day';
          benchState.total = BENCH_PLAN.daySeconds;
          notifyBench();
        }
      }
    } else if (run.phase === 'day') {
      const hour = hourAt(run.t);
      rt.dayNightCycle.setTime(hour, rt.cameraWorldPos);
      rt.cameraController.azimuth = cameraAzimuthAt(run.t, run.az0);
      run.rec.push(ms, run.t, hour);
      if (newGpu) {
        run.gpuSum += newGpu.total;
        run.gpuN++;
      }
      if (run.t >= BENCH_PLAN.daySeconds) {
        if (benchState.mode === 'day') return end(rt, true);
        enterMatrix(rt);
      }
    } else {
      // Matriz: hora e câmera fixas; espera o recompilar dos shaders e mede o resto do passo
      if (!observing()) {
        rt.dayNightCycle.setTime(MATRIX_PLAN.hour, rt.cameraWorldPos);
        rt.cameraController.azimuth = run.az0;
      }
      const times = stepTimes();
      run.stepT += ms / 1000;
      if (run.stepT >= times.settleS) {
        run.stepFrames.push(ms);
        if (newGpu) {
          run.stepGpuSum += newGpu.total;
          run.stepGpuN++;
        }
      }
      if (run.stepT >= times.settleS + times.measureS) {
        const st = stepList()[run.step];
        run.steps.push({ key: st.key, label: st.label, stats: statsOf(run.stepFrames), gpuMs: run.stepGpuN ? run.stepGpuSum / run.stepGpuN : null });
        if (run.step + 1 >= stepList().length) return end(rt, true);
        startMatrixStep(rt, run.step + 1);
      }
    }

    const within = run.phase === 'matrix' ? run.stepT + run.step * (stepTimes().settleS + stepTimes().measureS) : run.t;
    benchState.t = run.phase === 'matrix' ? within : run.t;
    benchState.progress = Math.min(1, (run.elapsed + (run.phase === 'warmup' ? run.t : within)) / planSeconds().total);
    if (now - run.lastNotify > 250) {
      run.lastNotify = now;
      notifyBench();
    }
  },
};
