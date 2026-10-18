import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { countReady, loadingState, ratio, warmupFraction } from '../src/ocean/warmupProgress';
import { warmupShaders } from '../src/ocean/shaderWarmup';
import { LOADING_TIPS, tipAt, tipsFor } from '../src/ui/loadingTips';

describe('progresso da tela de carregamento', () => {
  it('etapas em ordem enchem a barra de 0 a 1 sem voltar', () => {
    expect(warmupFraction('world', 0)).toBe(0);
    expect(warmupFraction('world', 1)).toBeCloseTo(warmupFraction('collect', 0));
    expect(warmupFraction('collect', 1)).toBeCloseTo(warmupFraction('link', 0));
    expect(warmupFraction('link', 1)).toBeCloseTo(warmupFraction('final', 0));
    expect(warmupFraction('final', 1)).toBeCloseTo(1);
    expect(warmupFraction('link', 0.5)).toBeGreaterThan(warmupFraction('collect', 1));
  });

  it('protege contagens fora do intervalo', () => {
    expect(ratio(3, 0)).toBe(1);
    expect(ratio(-1, 4)).toBe(0);
    expect(ratio(9, 4)).toBe(1);
    expect(warmupFraction('link', 7)).toBeCloseTo(warmupFraction('final', 0));
  });

  it('escreve a contagem da etapa', () => {
    const s = loadingState('link', 12, 40, 'programas');
    expect(s.detail).toBe('12/40 programas');
    expect(s.label).toMatch(/shaders/);
    expect(loadingState('world', 1, 3).detail).toBeUndefined();
  });

  it('conta programas prontos', () => {
    const p = (r: boolean) => ({ isReady: () => r });
    expect(countReady([p(true), p(false), p(true)])).toEqual({ ready: 2, total: 3 });
    expect(countReady([])).toEqual({ ready: 0, total: 0 });
  });
});

/** Renderizador de mentira: cada `compileAsync` cria um programa que fica pronto quando a promessa resolve. */
function fakeRenderer(parallel: boolean) {
  const programs: Array<{ ready: boolean; isReady(): boolean }> = [];
  const resolvers: Array<() => void> = [];
  const shadowSeen: boolean[] = [];
  const renderer = {
    shadowMap: { enabled: true },
    info: { programs },
    extensions: { has: (n: string) => parallel && n === 'KHR_parallel_shader_compile' },
    compileAsync() {
      shadowSeen.push(renderer.shadowMap.enabled);
      const prog = { ready: false, isReady: () => prog.ready };
      programs.push(prog);
      return new Promise<void>((r) =>
        resolvers.push(() => {
          prog.ready = true;
          r();
        })
      );
    }
  };
  return { renderer, resolvers, shadowSeen };
}

describe('pré-compilação em lotes', () => {
  for (const parallel of [true, false]) {
    it(`relata progresso medido e honesto (${parallel ? 'com' : 'sem'} compilação paralela)`, async () => {
      const { renderer, resolvers, shadowSeen } = fakeRenderer(parallel);
      const states: ReturnType<typeof loadingState>[] = [];
      const samples = [new THREE.Object3D(), new THREE.Object3D()];
      const run = warmupShaders({
        renderer: renderer as unknown as THREE.WebGLRenderer,
        scene: new THREE.Scene(),
        camera: new THREE.PerspectiveCamera(),
        samples,
        onProgress: (s) => states.push(s)
      });
      // A coleta vai até o fim antes de qualquer programa ficar pronto (as amostras ficam guardadas entre chamadas)
      while (states[states.length - 1]?.stage !== 'link') await new Promise((r) => setTimeout(r, 0));
      const n = resolvers.length;
      expect(n).toBeGreaterThanOrEqual(2 * (1 + samples.length));
      expect(n % 2).toBe(0);
      const beforeLink = states[states.length - 1];
      expect(beforeLink.frac).toBeCloseTo(warmupFraction('link', 0));
      // Variante falsa primeiro, a de verdade por último; o estado volta ao final
      expect(shadowSeen.slice(0, n / 2).every((v) => v === false)).toBe(true);
      expect(shadowSeen.slice(n / 2).every((v) => v === true)).toBe(true);
      expect(renderer.shadowMap.enabled).toBe(true);
      resolvers.slice(0, n / 2).forEach((r) => r());
      await new Promise((r) => setTimeout(r, 80));
      const mid = states[states.length - 1];
      expect(mid.frac).toBeCloseTo(warmupFraction('link', 0.5));
      resolvers.forEach((r) => r());
      await run;
      const last = states[states.length - 1];
      expect(last.frac).toBeCloseTo(warmupFraction('link', 1));
      for (let i = 1; i < states.length; i++) expect(states[i].frac).toBeGreaterThanOrEqual(states[i - 1].frac - 1e-9);
    });
  }
});

describe('dicas', () => {
  it('a lista do toque não tem atalho de teclado escondido e a rotação dá a volta', () => {
    const touch = tipsFor(true);
    const pc = tipsFor(false);
    expect(pc.length).toBe(LOADING_TIPS.length);
    expect(touch.length).toBeLessThan(pc.length);
    for (const t of touch) expect(t).not.toMatch(/\b(Tab|Shift|[A-Z]) (abre|alterna|liga|pega|troca|corre|sobe|dispara)/);
    expect(tipAt(pc, pc.length)).toBe(pc[0]);
    expect(tipAt(pc, -1)).toBe(pc[pc.length - 1]);
    expect(tipAt([], 3)).toBe('');
  });
});
