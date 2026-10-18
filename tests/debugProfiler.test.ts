// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';

type Mod = typeof import('../src/core/debugProfiler');

const fakeRenderer = () =>
  ({ info: { render: { calls: 9, triangles: 1234 }, memory: { geometries: 4, textures: 3 }, programs: [{}] } }) as unknown as THREE.WebGLRenderer;
const fakeScene = () =>
  ({
    traverse: (fn: (o: unknown) => void) => {
      fn({ isMesh: true });
      fn({ isMesh: true });
      fn({ isLight: true });
      fn({ isGroup: true });
      fn({});
    },
  }) as unknown as THREE.Scene;
const extras = () => ({ ripples: 1, splashes: 2, sparks: 3, balas: 4, fumaca: 5, peixes: 6, particulas: 7, edits: 8 });

let now = 1000;
let mod: Mod;

async function load(search: string): Promise<Mod> {
  window.history.pushState({}, '', '/' + search);
  vi.resetModules();
  return import('../src/core/debugProfiler');
}

/** Avança `seconds` de jogo a 50 quadros por segundo. */
function run(seconds: number): void {
  for (let i = 0; i < seconds * 50; i++) {
    now += 20;
    mod.debugProfiler.tickFrame(fakeRenderer(), fakeScene(), extras);
  }
}

beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.pushState({}, '', '/');
});

describe('debugProfiler fora do modo debug', () => {
  it('não mede nem publica nada', async () => {
    mod = await load('');
    expect(mod.IS_DEBUG).toBe(false);
    run(2);
    expect(mod.getDebugSnapshot()).toBeNull();
  });

  it('o modo avançado liga e desliga em tempo de execução, sem ?debug=1', () => {
    expect(mod.isAdvancedDebug()).toBe(false);
    let notified = 0;
    mod.subscribeDebug(() => notified++);
    mod.setAdvancedDebug(true);
    expect(mod.isAdvancedDebug()).toBe(true);
    expect(notified).toBe(1);
    mod.setAdvancedDebug(true); // repetir não notifica de novo
    expect(notified).toBe(1);
    run(1.05);
    const s = mod.getDebugSnapshot()!;
    expect(s.fps).toBe(50);
    expect(s.instrumented).toBe(false); // sem ?debug=1 não conta rAF/timers/listeners
    mod.setAdvancedDebug(false);
    const frozen = mod.getDebugSnapshot();
    run(2);
    expect(mod.getDebugSnapshot()).toBe(frozen); // desligado: não publica mais
  });

  it('ao ligar depois de um tempo parado, a primeira medição não pega o intervalo parado', () => {
    run(5); // avançado desligado: o relógio do jogo passa
    mod.setAdvancedDebug(true);
    run(1.05);
    expect(mod.getDebugSnapshot()!.fps).toBe(50);
  });

  it('o bloco avançado do painel renderiza as medições', async () => {
    mod.setAdvancedDebug(true);
    run(1.05);
    const { AdvancedStats } = await import('../src/components/perf/AdvancedPerf');
    const html = renderToStaticMarkup(React.createElement(AdvancedStats, { s: mod.getDebugSnapshot()! }));
    expect(html).toContain('Tempo por sistema');
    expect(html).toContain('só com ?debug=1');
  });

  it('"Desligar tudo" / "Ligar tudo" trocam todas as chaves com uma marca só', async () => {
    const perf = await import('../src/debug/perfMetrics');
    mod.setAllDebugFlags(false);
    expect(Object.values(mod.DEBUG_FLAGS).every((v) => v === false)).toBe(true);
    expect(mod.describeDebugFlags()).toContain('sky');
    mod.setAllDebugFlags(false); // nada mudou: sem nova marca
    mod.setAllDebugFlags(true);
    expect(mod.describeDebugFlags()).toBe('todas ON');
    const marks = perf.getPerfReport().split('\n').filter((l) => l.startsWith('# marca'));
    expect(marks.filter((l) => l.endsWith('todas=OFF'))).toHaveLength(1);
    expect(marks.some((l) => l.endsWith('todas=ON'))).toBe(true);
  });
});

describe('debugProfiler com ?debug=1', () => {
  beforeEach(async () => {
    mod = await load('?debug=1');
  });

  it('publica um snapshot por segundo com FPS, renderizador e contagem da cena', () => {
    expect(mod.IS_DEBUG).toBe(true);
    let calls = 0;
    mod.subscribeDebug(() => calls++);
    run(1.05);
    const s = mod.getDebugSnapshot()!;
    expect(calls).toBe(1);
    expect(s.fps).toBe(50);
    expect(s).toMatchObject({ calls: 9, triangles: 1234, geometries: 4, textures: 3, programs: 1 });
    expect(s).toMatchObject({ meshes: 2, lights: 1, groups: 1, others: 1 });
    expect(s.extras).toEqual(extras());
    run(1);
    expect(calls).toBe(2);
  });

  it('registra o tempo de cada sistema com atual e máximo', () => {
    mod.debugProfiler.recordTime('fish', 2);
    mod.debugProfiler.recordTime('fish', 5);
    mod.debugProfiler.recordTime('fish', 1);
    run(1.05);
    expect(mod.getDebugSnapshot()!.times.fish).toEqual({ current: 1, max: 5 });
  });

  it('grava uma linha no buffer circular a cada 10 s, já com o estado das chaves', () => {
    run(12);
    const log = mod.debugProfiler.getLog().split('\n');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^\[00:1\d\] FPS:50\(avg:50,min:50\) /);
    expect(log[0]).toContain('Flags[todas ON]');
    expect(mod.getDebugSnapshot()).toMatchObject({ logLines: 1, lastLine: log[0] });
  });

  it('trocar uma chave deixa uma anotação no log e nas marcas do CSV, e as linhas seguintes dizem o que está desligado', async () => {
    const perf = await import('../src/debug/perfMetrics');
    run(3);
    mod.setDebugFlag('farTerrain', false);
    mod.setDebugFlag('farTerrain', false); // repetir o mesmo valor não anota de novo
    mod.setDebugFlag('ship', false);
    run(12);
    const log = mod.debugProfiler.getLog().split('\n');
    expect(log.filter((l) => l.includes('>> farTerrain=OFF'))).toHaveLength(1);
    expect(log.some((l) => l.includes('>> ship=OFF'))).toBe(true);
    expect(log[log.length - 1]).toContain('Flags[OFF[farTerrain,ship]]');
    expect(mod.describeDebugFlags()).toBe('OFF[farTerrain,ship]');
    const marks = perf.getPerfReport().split('\n').filter((l) => l.startsWith('# marca'));
    expect(marks.some((l) => l.endsWith('farTerrain=OFF'))).toBe(true);
    mod.setDebugFlag('farTerrain', true);
    mod.setDebugFlag('ship', true);
    expect(mod.describeDebugFlags()).toBe('todas ON');
  });

  it('o buffer guarda no máximo 120 linhas', () => {
    run(10 * 122 + 1);
    expect(mod.debugProfiler.getLog().split('\n')).toHaveLength(120);
  });

  it('as chaves mudam em DEBUG_FLAGS', () => {
    mod.setDebugFlag('fish', false);
    expect(mod.DEBUG_FLAGS.fish).toBe(false);
    mod.setDebugFlag('fish', true);
    expect(mod.DEBUG_FLAGS.fish).toBe(true);
  });

  it('com ?debug=1 o modo avançado já começa ligado e conta rAF/timers/listeners', () => {
    expect(mod.isAdvancedDebug()).toBe(true);
    run(1.05);
    expect(mod.getDebugSnapshot()!.instrumented).toBe(true);
  });
});
