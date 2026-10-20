import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { benchState, startBench, stopBench } from '../src/bench/benchState';
import { BENCH_PLAN, BENCH_WEATHER, MATRIX_PLAN, MATRIX_STEPS, OBSERVE_PLAN, OBSERVE_STEPS } from '../src/bench/benchCore';
import { benchRunSystem as benchSystem } from '../src/bench/benchRun';
import { benchSystem as entrada } from '../src/ocean/systems/debug/benchSystem';
import { DEBUG_FLAGS } from '../src/core/debugProfiler';
import { GRAPHICS } from '../src/core/graphicsSettings';
import { cameraState, playerState } from '../src/core/state';
import { WIND_CFG } from '../src/world/wind';
import { seaControl, setUserSea } from '../src/ocean/sea/seaControl';
import { resOverride } from '../src/debug/perfDiag';
import { gpuTimer } from '../src/debug/gpuTimer';
import type { SceneRuntime } from '../src/ocean/systems';

const fpvCalls: boolean[] = [];
vi.mock('../src/player/playerController', () => ({
  setFpv: (on: boolean) => {
    fpvCalls.push(on);
    cameraState.fpv = on;
  },
}));

let online = false;
vi.mock('../src/net/net', () => ({ isOnline: () => online }));
vi.mock('../src/debug/perfDiag', async (orig) => ({ ...(await orig<typeof import('../src/debug/perfDiag')>()), readDeviceInfo: () => ({ renderer: 'GPU de teste' }) }));

const makeRt = () => {
  const dn = { hour: 14, dayDurationSec: 120, isPlaying: true, setTime(h: number) { this.hour = h; } };
  const cc = { azimuth: 1.95, elevation: 0.5, radius: 90, autoRotate: true };
  return {
    rt: { dayNightCycle: dn, cameraController: cc, cameraWorldPos: {}, uniforms: { uSunD: { value: { x: 0.3, y: 0.2, z: -0.9 } } }, renderer: { getContext: () => ({}), info: { programs: [1, 2, 3] }, getPixelRatio: () => 1.25 } } as unknown as SceneRuntime,
    dn, cc,
  };
};

let now = 0;
const tick = (rt: SceneRuntime, ms = 16.7) => {
  now += ms;
  benchSystem.update(rt, { dt: ms / 1000 } as never);
};
const runFor = (rt: SceneRuntime, seconds: number, ms = 16.7) => {
  for (let t = 0; t < seconds * 1000; t += ms) tick(rt, ms);
};

beforeEach(() => {
  now = 1000;
  fpvCalls.length = 0;
  online = false;
  playerState.m = 'ship';
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.restoreAllMocks();
  benchState.phase = 'idle';
  benchState.request = null;
  benchState.result = null;
});

describe('benchSystem: a rodada', () => {
  it('toma hora, câmera e clima durante a rodada e devolve tudo ao fim', () => {
    const { rt, dn, cc } = makeRt();
    cameraState.fpv = true;
    GRAPHICS.dynamicResolution = true;
    setUserSea({ amp: 1.1, chop: 0.9 });
    Object.assign(WIND_CFG, { speed: 14, gustiness: 0.9, auto: true });
    DEBUG_FLAGS.ocean = false;
    gpuTimer.enabled = false;

    startBench('day');
    tick(rt);
    expect(benchState.phase).toBe('warmup');
    // durante a rodada
    expect(dn.isPlaying).toBe(false);
    expect(dn.dayDurationSec).toBe(BENCH_PLAN.daySeconds);
    expect(cameraState.fpv).toBe(false);
    expect(fpvCalls).toEqual([false]); // saiu da 1ª pessoa pelo caminho completo (desprende a câmera do navio)
    expect(cc.autoRotate).toBe(false);
    expect(GRAPHICS.dynamicResolution).toBe(false);
    expect(seaControl.userAmp).toBe(BENCH_WEATHER.waveHeight);
    expect(WIND_CFG.speed).toBe(BENCH_WEATHER.windSpeed);
    expect(WIND_CFG.auto).toBe(false);
    expect(DEBUG_FLAGS.ocean).toBe(true); // todas as chaves ligadas: rodada comparável
    expect(gpuTimer.enabled).toBe(true);

    runFor(rt, BENCH_PLAN.warmupS + 1);
    expect(benchState.phase).toBe('day');
    runFor(rt, BENCH_PLAN.daySeconds / 2);
    expect(dn.hour).toBeCloseTo(18, 0); // meio do dia: 18 h
    expect(cc.azimuth).not.toBe(1.95);
    runFor(rt, BENCH_PLAN.daySeconds / 2 + 2);

    expect(benchState.phase).toBe('done');
    expect(benchState.result?.report).toContain('NOTA');
    expect(benchState.result?.report).toContain('GPU de teste');
    expect(benchState.result?.day?.overall.n).toBeGreaterThan(15000);
    // devolvido
    expect(dn.hour).toBe(14);
    expect(dn.dayDurationSec).toBe(120);
    expect(dn.isPlaying).toBe(true);
    expect(cameraState.fpv).toBe(true);
    expect(fpvCalls).toEqual([false, true]); // e voltou do mesmo jeito
    expect(cc.azimuth).toBe(1.95);
    expect(cc.autoRotate).toBe(true);
    expect(GRAPHICS.dynamicResolution).toBe(true);
    expect(seaControl.userAmp).toBe(1.1);
    expect(seaControl.userChop).toBe(0.9);
    expect(WIND_CFG.speed).toBe(14);
    expect(WIND_CFG.auto).toBe(true);
    expect(DEBUG_FLAGS.ocean).toBe(false);
    expect(gpuTimer.enabled).toBe(false);
    DEBUG_FLAGS.ocean = true;
    GRAPHICS.dynamicResolution = false;
    Object.assign(WIND_CFG, { speed: 8, gustiness: 0.5, auto: false });
    setUserSea({ amp: 1, chop: 0.85 });
  });

  it('modo custo por recurso: desliga uma chave por passo, fixa a hora e devolve tudo', () => {
    const { rt, dn } = makeRt();
    DEBUG_FLAGS.ocean = true;
    DEBUG_FLAGS.sky = true;
    startBench('matrix');
    tick(rt);
    runFor(rt, BENCH_PLAN.warmupS + 1);
    expect(benchState.phase).toBe('matrix');
    expect(dn.hour).toBeCloseTo(MATRIX_PLAN.hour, 3);
    const seen = new Set<string>();
    for (let i = 0; i < 8000 && benchState.phase === 'matrix'; i++) {
      tick(rt, 100);
      if (benchState.step === 'Oceano') { seen.add('ocean'); expect(DEBUG_FLAGS.ocean).toBe(false); expect(DEBUG_FLAGS.sky).toBe(true); }
      if (benchState.step === 'Céu') { seen.add('sky'); expect(DEBUG_FLAGS.sky).toBe(false); expect(DEBUG_FLAGS.ocean).toBe(true); }
    }
    expect(seen.size).toBe(2);
    expect(benchState.phase).toBe('done');
    expect(benchState.result?.day).toBeNull();
    expect(benchState.result?.matrix?.length).toBe(MATRIX_STEPS.length);
    expect(benchState.result?.report).toContain('Custo por recurso');
    expect(dn.hour).toBe(14);
    expect(resOverride.ratio).toBeNull(); // resolução devolvida
    expect(DEBUG_FLAGS.ocean).toBe(true);
    expect(DEBUG_FLAGS.sky).toBe(true);
  });

  it('modo observar: roda online e fora do navio, sem mexer em hora, câmera nem clima', () => {
    const { rt, dn, cc } = makeRt();
    online = true;
    playerState.m = 'swim';
    DEBUG_FLAGS.remoteShips = true;
    startBench('observe');
    tick(rt);
    expect(benchState.phase).toBe('warmup');
    runFor(rt, OBSERVE_PLAN.warmupS + 1);
    expect(benchState.phase).toBe('matrix');
    expect(dn.hour).toBe(14);
    expect(dn.isPlaying).toBe(true);
    expect(cc.azimuth).toBe(1.95);
    let sawOff = false;
    for (let i = 0; i < 8000 && benchState.phase === 'matrix'; i++) {
      tick(rt, 100);
      if (benchState.step === 'Navios dos outros jogadores') { sawOff = true; expect(DEBUG_FLAGS.remoteShips).toBe(false); }
    }
    expect(sawOff).toBe(true);
    expect(benchState.phase).toBe('done');
    expect(benchState.result?.matrix?.length).toBe(OBSERVE_STEPS.length);
    expect(benchState.result?.report).toContain('Observação (online');
    expect(DEBUG_FLAGS.remoteShips).toBe(true);
    expect(dn.hour).toBe(14);
    playerState.m = 'ship';
  });

  it('cancelar devolve tudo e não gera relatório', () => {
    const { rt, dn } = makeRt();
    startBench();
    runFor(rt, 5);
    expect(benchState.phase).toBe('warmup');
    stopBench();
    tick(rt);
    expect(benchState.phase).toBe('aborted');
    expect(benchState.result).toBeNull();
    expect(dn.hour).toBe(14);
    expect(dn.isPlaying).toBe(true);
  });

  it('online ou fora do navio: recusa sem mexer em nada', () => {
    const { rt, dn } = makeRt();
    online = true;
    startBench();
    tick(rt);
    expect(benchState.phase).toBe('refused');
    expect(benchState.message).toContain('offline');
    expect(dn.isPlaying).toBe(true);
    online = false;
    benchState.phase = 'idle';
    playerState.m = 'swim';
    startBench();
    tick(rt);
    expect(benchState.phase).toBe('refused');
    expect(benchState.message).toContain('navio');
    expect(dn.dayDurationSec).toBe(120);
    playerState.m = 'ship';
  });

  it('pausa longa (aba escondida) não anda o relógio da rodada e é contada', () => {
    const { rt } = makeRt();
    startBench();
    runFor(rt, BENCH_PLAN.warmupS + 1);
    expect(benchState.phase).toBe('day');
    const t0 = benchState.t;
    tick(rt, 5000);
    expect(benchState.t).toBe(t0);
    stopBench();
    tick(rt);
  });

  it('a porta de entrada do jogo não faz nada sem pedido e só carrega a rodada no primeiro "iniciar"', async () => {
    const { rt } = makeRt();
    entrada.update(rt, { dt: 0.016 } as never);
    expect(benchState.phase).toBe('idle');
    startBench();
    entrada.update(rt, { dt: 0.016 } as never); // dispara o carregamento sob demanda
    await vi.waitFor(() => {
      now += 16;
      entrada.update(rt, { dt: 0.016 } as never);
      expect(benchState.phase).toBe('warmup');
    });
    stopBench();
    now += 16;
    entrada.update(rt, { dt: 0.016 } as never);
    expect(benchState.phase).toBe('aborted');
  });
});
