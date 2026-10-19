import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { SEAS } from '../src/core/state';
import { WORLD_SIZE, snapWavenumber } from '../src/core/torus';
import { oceanSegmentsFor } from '../src/core/graphicsSettings';
import { oceanCellSize, oceanPeriodCells, initWaveUniforms, syncWaveUniforms } from '../src/ocean/sea/OceanMesh';
import type { OceanUniforms } from '../src/ocean/types';
import { oceanVertexShader } from '../src/ocean/shaders/oceanShader';
import { shoalFactor } from '../src/world/sea/shoaling';
import { getWaveDisplacement, setWaveHeading, followWaveHeading, waveHeightAt } from '../src/world/ocean';
import {
  BASE_LATTICE,
  SWELL_FADE_SECONDS,
  WAVE_COUNT,
  WAVE_DESIGN,
  WAVE_SLOTS,
  latticeWave,
  waveSlots,
  waveState
} from '../src/world/waveLattice';
import { WIND, sampleWind } from '../src/world/wind';

const W = WORLD_SIZE;

/** Gerador pseudoaleatório determinístico (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function expectPeriodic(rand: () => number, samples = 40): void {
  for (let i = 0; i < samples; i++) {
    const x = (rand() - 0.5) * 3 * W;
    const z = (rand() - 0.5) * 3 * W;
    const t = rand() * 5000;
    const h = waveHeightAt(x, z, t);
    expect(Math.abs(waveHeightAt(x + W, z, t) - h)).toBeLessThan(1e-6);
    expect(Math.abs(waveHeightAt(x, z + W, t) - h)).toBeLessThan(1e-6);
    expect(Math.abs(waveHeightAt(x - W, z - 2 * W, t) - h)).toBeLessThan(1e-6);
    const d = getWaveDisplacement(x, z, t);
    for (const e of [getWaveDisplacement(x + W, z, t), getWaveDisplacement(x, z + W, t)]) {
      expect(Math.abs(e.x - d.x)).toBeLessThan(1e-6);
      expect(Math.abs(e.y - d.y)).toBeLessThan(1e-6);
      expect(Math.abs(e.z - d.z)).toBeLessThan(1e-6);
    }
  }
}

const reset = () => {
  setWaveHeading(0);
  SEAS.amp = 1;
  SEAS.chop = 0.85;
  SEAS.wt = 0;
};

describe('world/waveLattice: quantização à rede do toro', () => {
  afterEach(reset);

  it('cada onda vira um vetor inteiro (m, n): k·D = 2π(m,n)/W, com erro < 0,5% no comprimento e < 0,3° no ângulo', () => {
    expect(BASE_LATTICE).toHaveLength(WAVE_COUNT);
    BASE_LATTICE.forEach((b, i) => {
      expect(Number.isInteger(b.m) && Number.isInteger(b.n)).toBe(true);
      expect(b.k).toBeCloseTo((2 * Math.PI * Math.hypot(b.m, b.n)) / W, 12);
      expect(b.dx * b.k).toBeCloseTo((2 * Math.PI * b.m) / W, 12);
      expect(b.dy * b.k).toBeCloseTo((2 * Math.PI * b.n) / W, 12);
      expect(Math.abs(b.errLength)).toBeLessThan(0.005);
      expect(Math.abs(b.errAngle) * (180 / Math.PI)).toBeLessThan(0.3);
      expect(b.length / WAVE_DESIGN[i].length - 1).toBeCloseTo(b.errLength, 12);
      // A dispersão é a de sempre, com o k novo
      expect(b.w).toBeCloseTo(Math.sqrt(9.8 * b.k) * 0.85, 12);
    });
  });

  it('com o mar girado em qualquer ângulo o erro fica < 0,6% no comprimento e < 0,35° no ângulo', () => {
    // Só a onda de 70 m passa de 0,5% / 0,3° em alguns ângulos (anel esparso: pior caso 0,56% e 0,33°); as outras ficam bem dentro
    const rand = rng(7);
    for (let n = 0; n < 400; n++) {
      const off = (rand() - 0.5) * 2 * Math.PI;
      for (const d of WAVE_DESIGN) {
        const q = latticeWave(d.angle + off, d.length);
        expect(Math.abs(q.errLength)).toBeLessThan(0.006);
        expect(Math.abs(q.errAngle) * (180 / Math.PI)).toBeLessThan(0.35);
      }
    }
  });

  it('snapWavenumber leva a múltiplos inteiros de 2π/W', () => {
    for (const f of [0.0032, 0.017, 0.093, 1.8]) {
      const q = snapWavenumber(f);
      const m = (q * W) / (2 * Math.PI);
      expect(Math.abs(m - Math.round(m))).toBeLessThan(1e-9);
      expect(Math.abs(q - f)).toBeLessThanOrEqual(Math.PI / W + 1e-12);
    }
  });
});

describe('world/ocean: o mar é periódico em W', () => {
  afterEach(reset);

  it('H e o deslocamento em (x, z) = em (x+W, z) = em (x, z+W), em tempos e alturas aleatórios', () => {
    const rand = rng(1);
    SEAS.amp = 1.3;
    SEAS.chop = 0.85;
    expectPeriodic(rand);
    SEAS.amp = 0.4;
    SEAS.chop = 1.2;
    expectPeriodic(rand);
  });

  it('continua periódico com o mar girado (setWaveHeading) em vários ângulos', () => {
    const rand = rng(2);
    SEAS.amp = 1;
    for (const off of [0.05, 0.4, -0.7, Math.PI / 2, 2.9, -3.1]) {
      setWaveHeading(off);
      expect(waveState.active).toBe(WAVE_COUNT);
      expectPeriodic(rand, 15);
    }
  });

  it('girar e voltar a 0 devolve exatamente as ondas base', () => {
    SEAS.amp = 1;
    SEAS.wt = 3;
    const before = waveHeightAt(40, 25);
    setWaveHeading(1);
    expect(waveHeightAt(40, 25)).not.toBeCloseTo(before, 3);
    setWaveHeading(0);
    expect(waveHeightAt(40, 25)).toBe(before);
  });

  it('transição entre vetores da rede: todo estado instantâneo (inclusive no meio da troca) é periódico e tem a mesma energia', () => {
    const rand = rng(3);
    SEAS.amp = 1;
    setWaveHeading(0);
    let sawFade = false;
    let steps = 0;
    const target = (25 * Math.PI) / 180;
    // Gira o mar 25° em 10 s (bem mais rápido que o 0,04 rad/s do jogo) e confere a cada passo
    for (let t = 0; t < 40; t += 0.25) {
      followWaveHeading(target * Math.min(1, t / 10), 0.25);
      steps++;
      if (waveState.active === WAVE_SLOTS) sawFade = true;
      for (let i = 0; i < WAVE_COUNT; i++) {
        const a = waveSlots[i].A;
        const b = waveSlots[WAVE_COUNT + i].A;
        // potência constante: a² + b² = A² (a energia do mar não cai no meio da troca)
        expect(a * a + b * b).toBeCloseTo(WAVE_DESIGN[i].amplitude ** 2, 10);
      }
      if (steps % 4 === 0) expectPeriodic(rand, 4);
    }
    expect(sawFade).toBe(true);
    // Terminada a troca, voltou a 6 vagas, e cada onda está perto (histerese 0,75°) do ângulo pedido
    expect(waveState.active).toBe(WAVE_COUNT);
    WAVE_DESIGN.forEach((d, i) => {
      const want = d.angle + target;
      const got = Math.atan2(waveSlots[i].dy, waveSlots[i].dx);
      expect(Math.abs(Math.atan2(Math.sin(got - want), Math.cos(got - want))) * (180 / Math.PI)).toBeLessThan(0.8);
    });
    expect(SWELL_FADE_SECONDS).toBeGreaterThan(0);
  });

  it('mar parado não gasta a vaga de transição', () => {
    setWaveHeading(0);
    followWaveHeading(0, 1 / 60);
    followWaveHeading(0.002, 1 / 60);
    expect(waveState.active).toBe(WAVE_COUNT);
  });
});

describe('vento: campo de rajadas periódico em W', () => {
  it('sampleWind em (x, z) = em (x+W, z) = em (x, z+W)', () => {
    const rand = rng(4);
    WIND.baseAng = 0.7;
    WIND.baseSpeed = 9;
    for (let i = 0; i < 60; i++) {
      WIND.t = rand() * 3000;
      const x = (rand() - 0.5) * 2 * W;
      const z = (rand() - 0.5) * 2 * W;
      const a = { ...sampleWind(x, z) };
      for (const b of [sampleWind(x + W, z), sampleWind(x, z + W), sampleWind(x - 2 * W, z + W)]) {
        expect(Math.abs(b.gust - a.gust)).toBeLessThan(1e-9);
        expect(Math.abs(b.vx - a.vx)).toBeLessThan(1e-9);
        expect(Math.abs(b.vz - a.vz)).toBeLessThan(1e-9);
      }
    }
    WIND.t = 0;
    WIND.baseAng = 0;
    WIND.baseSpeed = 8;
  });
});

/**
 * Porte em JS (float32 a cada passo, como a GPU) de waves() de src/ocean/shaders/wavesShader.ts, lendo os uniformes
 * que de fato vão para o shader.
 */
function glslWaves(u: OceanUniforms, x: number, z: number, t: number, uH: number, uC: number) {
  const f = Math.fround;
  let dy = 0;
  let dx = 0;
  let dz = 0;
  for (let i = 0; i < 12; i++) {
    if (i >= u.uWn.value) break;
    const wa = u.uWa.value[i];
    const wb = u.uWb.value[i];
    const k = f(wa.z);
    const A = f(f(wb.x) * f(uH));
    const s = f(f(f(wb.y) * f(uC)) * f(Math.min(uH, 1)));
    const ph = f(f(k * f(f(f(wa.x) * f(x)) + f(f(wa.y) * f(z)))) - f(f(wa.w) * f(t)));
    const sn = f(Math.sin(ph));
    const cs = f(Math.cos(ph));
    dy = f(dy + f(A * sn));
    const m = f(f(s / k) * cs);
    dx = f(dx + f(f(wa.x) * m));
    dz = f(dz + f(f(wa.y) * m));
  }
  return { x: dx, y: dy, z: dz };
}

describe('CPU = GPU: a soma de ondas do shader (porte em JS) bate com waveHeightAt/getWaveDisplacement', () => {
  afterEach(reset);

  it('nos uniformes reais (6 vagas e no meio da troca de direção), dentro de 1e-3', () => {
    const rand = rng(5);
    const u = { uWa: { value: [] }, uWb: { value: [] }, uWn: { value: 6 } } as unknown as OceanUniforms;
    initWaveUniforms(u);
    expect(u.uWa.value).toHaveLength(WAVE_SLOTS);
    SEAS.amp = 1.1;
    SEAS.chop = 0.85;
    const check = () => {
      syncWaveUniforms(u);
      for (let i = 0; i < 25; i++) {
        const x = (rand() - 0.5) * W;
        const z = (rand() - 0.5) * W;
        const t = rand() * 600;
        const shoal = shoalFactor(x, z);
        const g = glslWaves(u, x, z, t, SEAS.amp, SEAS.chop);
        const d = getWaveDisplacement(x, z, t);
        expect(Math.abs(g.y * shoal - waveHeightAt(x, z, t))).toBeLessThan(1e-3);
        expect(Math.abs(g.y * shoal - d.y)).toBeLessThan(1e-3);
        expect(Math.abs(g.x * shoal - d.x)).toBeLessThan(1e-3);
        expect(Math.abs(g.z * shoal - d.z)).toBeLessThan(1e-3);
      }
    };
    check();
    expect(u.uWn.value).toBe(WAVE_COUNT);
    // gira devagar até uma troca estar em curso
    for (let i = 0; i < 400 && waveState.active === WAVE_COUNT; i++) followWaveHeading(0.1, 0.1);
    expect(waveState.active).toBe(WAVE_SLOTS);
    check();
    expect(u.uWn.value).toBe(WAVE_SLOTS);
  });

  it('o shader declara 12 vagas e uWn', () => {
    const u = { uWa: { value: [] }, uWb: { value: [] }, uWn: { value: 6 } } as unknown as OceanUniforms;
    initWaveUniforms(u);
    expect(u.uWa.value[0]).toBeInstanceOf(THREE.Vector4);
    expect(oceanVertexShader).toContain('uniform vec4 uWa[12]');
    expect(oceanVertexShader).toContain('uniform float uWn');
  });
});

describe('malha do mar: o jitter e os sorteios fecham a volta do mundo', () => {
  it('W / (2·espaçamento) é inteiro em todas as qualidades, e o espaçamento muda < 0,1%', () => {
    for (const q of [1, 2, 3]) {
      const seg = oceanSegmentsFor(q);
      const raw = (0.25 * 420) / (seg / 2);
      const cell = oceanCellSize(seg);
      const half = W / (2 * cell);
      expect(Math.abs(half - Math.round(half))).toBeLessThan(1e-9);
      expect(Math.abs(cell / raw - 1)).toBeLessThan(0.001);
      expect(oceanPeriodCells(cell)).toBe(2 * Math.round(half));
    }
  });
});
