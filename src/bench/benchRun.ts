import { benchState, notifyBench } from './benchState';
import { BENCH_PLAN, BENCH_WEATHER, DayRecorder, PAUSE_MS, buildDayReport, cameraAzimuthAt, dayStats, hourAt } from './benchCore';
import { DEBUG_FLAGS } from '../core/debugProfiler';
import { GRAPHICS } from '../core/graphicsSettings';
import { cameraState, playerState } from '../core/state';
import { isOnline } from '../net/net';
import { WIND_CFG } from '../world/wind';
import { gpuTimer } from '../debug/gpuTimer';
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
  phase: 'warmup' | 'day';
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
  };
  dn.isPlaying = false;
  dn.dayDurationSec = BENCH_PLAN.daySeconds;
  dn.setTime(BENCH_PLAN.dayStartHour, rt.cameraWorldPos);
  cameraState.fpv = false;
  cc.autoRotate = false;
  cc.elevation = 0.2;
  cc.radius = 58;
  GRAPHICS.dynamicResolution = false; // só na memória: não salva nos Ajustes
  setUserSea({ amp: BENCH_WEATHER.waveHeight, chop: BENCH_WEATHER.choppiness });
  WIND_CFG.speed = BENCH_WEATHER.windSpeed;
  WIND_CFG.gustiness = BENCH_WEATHER.gustiness;
  WIND_CFG.auto = false;
  Object.assign(DEBUG_FLAGS, Object.fromEntries(Object.keys(DEBUG_FLAGS).map((k) => [k, true])));
  gpuTimer.enabled = true;
  return () => {
    dn.dayDurationSec = saved.duration;
    dn.setTime(saved.hour, rt.cameraWorldPos);
    dn.isPlaying = saved.playing;
    cameraState.fpv = saved.fpv;
    cc.azimuth = saved.cam.az; cc.elevation = saved.cam.el; cc.radius = saved.cam.r; cc.autoRotate = saved.cam.auto;
    GRAPHICS.dynamicResolution = saved.dyn;
    setUserSea({ amp: saved.amp, chop: saved.chop });
    Object.assign(WIND_CFG, { speed: saved.wind.speed, gustiness: saved.wind.gust, auto: saved.wind.auto, dir: saved.wind.dir });
    Object.assign(DEBUG_FLAGS, saved.flags);
    gpuTimer.enabled = saved.gpu;
    if (!saved.gpu) gpuTimer.result = null;
  };
}

function begin(rt: SceneRuntime): void {
  if (isOnline()) return refuse('O benchmark só roda offline (o servidor decide hora, vento e ondas).');
  if (playerState.m !== 'ship') return refuse('Volte ao navio para rodar o benchmark.');
  const restore = takeOver(rt);
  try {
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    void nav.wakeLock?.request('screen').then((w) => {
      if (run) run.wake = w;
      else void w.release();
    }).catch(() => {});
  } catch { /* sem wake lock: a tela pode apagar */ }
  run = {
    t: 0, phase: 'warmup', last: performance.now(), rec: new DayRecorder(), az0: rt.cameraController.azimuth,
    heap0: null, programs0: 0, gpuSum: 0, gpuN: 0, gpuSeen: null, lastNotify: 0, restore, wake: null,
  };
  benchState.phase = 'warmup';
  benchState.result = null;
  benchState.message = 'Toque em Cancelar para parar. Não mexa no jogo durante a rodada.';
  benchState.total = BENCH_PLAN.warmupS;
  notifyBench();
}

function end(rt: SceneRuntime, ok: boolean): void {
  const r = run;
  if (!r) return;
  run = null;
  const day = ok ? dayStats(r.rec) : null;
  const dev = readDeviceInfo(rt.renderer.getContext());
  r.restore();
  void r.wake?.release().catch(() => {});
  if (ok && day) {
    benchState.result = {
      day,
      report: buildDayReport({
        when: new Date().toISOString(),
        device: dev.renderer,
        preset: GRAPHICS.preset,
        resolution: `pixelRatio ${rt.renderer.getPixelRatio().toFixed(2)}`,
        day,
        gpuMs: r.gpuN ? r.gpuSum / r.gpuN : null,
        heapStartMB: r.heap0,
        heapEndMB: heapMB(),
        compiled: Math.max(0, programCount(rt) - r.programs0),
      }),
    };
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

    if (run.phase === 'warmup') {
      rt.dayNightCycle.setTime(BENCH_PLAN.dayStartHour, rt.cameraWorldPos);
      rt.cameraController.azimuth = run.az0;
      if (run.t >= BENCH_PLAN.warmupS) {
        run.phase = 'day';
        run.t = 0;
        run.heap0 = heapMB();
        run.programs0 = programCount(rt);
        benchState.phase = 'day';
        benchState.total = BENCH_PLAN.daySeconds;
        notifyBench();
      }
    } else {
      const hour = hourAt(run.t);
      rt.dayNightCycle.setTime(hour, rt.cameraWorldPos);
      rt.cameraController.azimuth = cameraAzimuthAt(run.t, run.az0);
      run.rec.push(ms, run.t, hour);
      const g = gpuTimer.result;
      if (g && g !== run.gpuSeen) {
        run.gpuSeen = g;
        run.gpuSum += g.total;
        run.gpuN++;
      }
      if (run.t >= BENCH_PLAN.daySeconds) return end(rt, true);
    }

    benchState.t = run.t;
    const done = run.phase === 'warmup' ? run.t : BENCH_PLAN.warmupS + run.t;
    benchState.progress = Math.min(1, done / (BENCH_PLAN.warmupS + BENCH_PLAN.daySeconds));
    if (now - run.lastNotify > 250) {
      run.lastNotify = now;
      notifyBench();
    }
  },
};
