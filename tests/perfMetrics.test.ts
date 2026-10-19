// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Perf = typeof import('../src/debug/perfMetrics');

const fakeRenderer = () =>
  ({
    info: { render: { calls: 12, triangles: 3400 }, memory: { geometries: 5, textures: 2 }, programs: [{}, {}] },
    getPixelRatio: () => 1.5,
  }) as unknown as THREE.WebGLRenderer;

let perf: Perf;

/** O módulo guarda o estado em variáveis globais: cada teste importa uma cópia nova. */
async function fresh(): Promise<Perf> {
  vi.resetModules();
  perf = await import('../src/debug/perfMetrics');
  perf.setupPerfMetrics({ renderer: fakeRenderer(), scene: new THREE.Scene(), getExtra: () => ({ chunks: 7 }) });
  return perf;
}

/** Simula `seconds` de jogo a `fps` quadros por segundo. */
function run(p: Perf, seconds: number, fps: number): void {
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) {
    p.perfBeginFrame();
    p.perfBeforeRender();
    p.perfFrame(dt);
  }
}

beforeEach(async () => {
  await fresh();
});

describe('perfMetrics', () => {
  it('não há snapshot antes de ligar a coleta', async () => {
    vi.resetModules();
    const p = await import('../src/debug/perfMetrics');
    expect(p.getPerfSnapshot()).toBeNull();
  });

  it('o snapshot inicial lê o renderizador e os extras', () => {
    const s = perf.getPerfSnapshot()!;
    expect(s.drawCalls).toBe(12);
    expect(s.triangles).toBe(3400);
    expect(s.programs).toBe(2);
    expect(s.pixelRatio).toBe(1.5);
    expect(s.extras).toEqual({ chunks: 7 });
  });

  it('mede o FPS e avisa os inscritos a cada 0,25 s', () => {
    let calls = 0;
    perf.subscribePerf(() => calls++);
    run(perf, 1, 50);
    expect(perf.getPerfSnapshot()!.fps).toBe(50);
    expect(calls).toBeGreaterThanOrEqual(4);
  });

  it('conta hitches acima de 33 ms e guarda o pior quadro', () => {
    run(perf, 0.5, 60);
    perf.perfFrame(0.05);
    run(perf, 0.5, 60);
    const s = perf.getPerfSnapshot()!;
    expect(s.hitches).toBe(1);
    expect(s.worstIntervalMs).toBeCloseTo(50, 0);
    expect(s.worstTotalMs).toBeCloseTo(50, 0);
  });

  it('contadores de atividade entram no snapshot e zeram a cada 15 s', () => {
    perf.setPerfPanelOpen(true);
    perf.perfCount('hm', 3);
    perf.perfCount('mods');
    run(perf, 0.5, 60);
    expect(perf.getPerfSnapshot()!.activity).toMatchObject({ hm: 3, mods: 1 });
    run(perf, 15, 60);
    expect(perf.getPerfSnapshot()!.activity.hm).toBe(0);
  });

  it('com o painel fechado não analisa a cena nem grava o CSV (só zera os contadores)', () => {
    perf.perfCount('hm', 5);
    run(perf, 15.5, 60);
    expect(perf.getPerfReport().split('\n')).toHaveLength(1); // só o cabeçalho
    expect(perf.getPerfSnapshot()!.activity.hm).toBe(0);
  });

  it('a cada 15 s grava uma linha no CSV, com o cabeçalho primeiro', () => {
    perf.setPerfPanelOpen(true);
    run(perf, 15.5, 60);
    const lines = perf.getPerfReport().split('\n');
    expect(lines[0].startsWith('t,fps,pior_int')).toBe(true);
    expect(lines.length).toBe(3);
    expect(lines[1].split(',')).toHaveLength(lines[0].split(',').length);
    expect(lines[2].startsWith('#top ')).toBe(true);
  });

  it('marca e zera o relatório', () => {
    run(perf, 2, 60);
    perf.markPerf();
    expect(perf.getPerfReport()).toContain('# marca em t=2 s');
    perf.clearPerf();
    expect(perf.getPerfReport().split('\n')).toHaveLength(1);
    expect(perf.getPerfSnapshot()!.worstTotalMs).toBe(0);
  });

  it('limita o relatório a 80 linhas, preservando o cabeçalho', () => {
    for (let i = 0; i < 120; i++) perf.markPerf();
    const lines = perf.getPerfReport().split('\n');
    expect(lines).toHaveLength(80);
    expect(lines[0].startsWith('t,fps')).toBe(true);
  });

  it('mede a duração real do quadro (o dt do jogo vem limitado a 50 ms) e conta os quadros longos', () => {
    let now = 5000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    for (let i = 0; i < 50; i++) {
      now += 120;
      perf.perfFrame(0.05);
    }
    spy.mockRestore();
    expect(perf.getPerfSnapshot()!.worstTotalMs).toBeCloseTo(120);
    expect(perf.perfStalls.longFrames).toBeGreaterThanOrEqual(49);
    expect(perf.getPerfSnapshot()!.fps).toBeLessThanOrEqual(9);
    expect(perf.getPerfReport()).toContain('travada:');
  });

  it('religar a coleta (cena recriada) troca a fonte sem duplicar nada', () => {
    perf.setupPerfMetrics({ renderer: fakeRenderer(), scene: new THREE.Scene(), getExtra: () => ({ chunks: 99 }) });
    expect(perf.getPerfSnapshot()!.extras).toEqual({ chunks: 99 });
  });
});

describe('PerfOverlay', () => {
  it('renderiza o botão de FPS e deixa o painel fechado', async () => {
    const { PerfOverlay } = await import('../src/components/PerfOverlay');
    const html = renderToStaticMarkup(React.createElement(PerfOverlay));
    expect(html).toContain('perf-overlay-fps-btn');
    expect(html).not.toContain('debug-perf-overlay');
  });
});
