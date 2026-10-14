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

  it('o painel não renderiza', async () => {
    await load('');
    const { DebugProfilerPanel } = await import('../src/components/DebugProfilerPanel');
    expect(renderToStaticMarkup(React.createElement(DebugProfilerPanel))).toBe('');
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

  it('grava uma linha no buffer circular a cada 30 s', () => {
    run(32);
    const log = mod.debugProfiler.getLog().split('\n');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^\[00:3\d\] FPS:50\(avg:50,min:50\) /);
    expect(mod.getDebugSnapshot()).toMatchObject({ logLines: 1, lastLine: log[0] });
  });

  it('o buffer guarda no máximo 60 linhas', () => {
    run(30 * 62 + 1);
    expect(mod.debugProfiler.getLog().split('\n')).toHaveLength(60);
  });

  it('as chaves e o PixelRatio mudam em DEBUG_FLAGS', () => {
    mod.setDebugFlag('fish', false);
    expect(mod.DEBUG_FLAGS.fish).toBe(false);
    mod.setDebugFlag('fish', true);
    const setPixelRatio = vi.fn();
    (window as unknown as Record<string, unknown>).oceanScene = { renderer: { setPixelRatio } };
    mod.setDebugPixelRatio(0.75);
    expect(mod.DEBUG_FLAGS.pixelRatio).toBe(0.75);
    expect(setPixelRatio).toHaveBeenCalledWith(0.75);
    delete (window as unknown as Record<string, unknown>).oceanScene;
    expect(() => mod.setDebugPixelRatio(1)).not.toThrow();
  });

  it('o painel renderiza com os controles', async () => {
    run(1.05);
    const { DebugProfilerPanel } = await import('../src/components/DebugProfilerPanel');
    const html = renderToStaticMarkup(React.createElement(DebugProfilerPanel));
    expect(html).toContain('ai-debug-profiler-panel');
    expect(html).toContain('Flare: ON');
    expect(html).toContain('Copiar Buffer');
    expect(html).toContain('FPS:');
  });
});
