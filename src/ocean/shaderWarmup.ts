import * as THREE from 'three';
import { countReady, loadingState, type LoadingState } from './warmupProgress';

/**
 * Pré-compilação de shaders na tela de carregamento, como os jogos de PC fazem: o three compila um programa WebGL na
 * primeira vez que desenha uma combinação material + estado (luzes, sombra, neblina...) e isso trava o quadro inteiro
 * (no celular, centenas de ms). Aqui tudo o que pode aparecer depois é compilado antes de o jogo começar.
 *
 * - `renderer.compileAsync` usa KHR_parallel_shader_compile quando existe (o navegador compila em paralelo, sem travar).
 * - Os programas ficam presos às amostras guardadas em `keep` (nunca descartadas): sem isso, um efeito que cria e
 *   descarta material (respingo, fumaça) soltaria o programa e o próximo o compilaria de novo.
 * - Sombras ligadas/desligadas: as duas variantes são compiladas (o material guarda um programa por variante), então
 *   trocar a chave de sombra no painel/ajustes só religa programas já prontos.
 */

/** Amostras compiladas na abertura; ficam vivas para os programas não serem liberados. */
const keep = new THREE.Group();
keep.name = 'shader_warmup_samples';

/**
 * Compila `obj` para desenhar em `scene`. As luzes visíveis dentro de `obj` são escondidas só durante a coleta (o
 * número de luzes entra na chave do programa e as luzes pontuais de verdade nunca chegam ao shader: ver
 * `lightBudgetSystem`).
 */
export function compileFor(renderer: THREE.WebGLRenderer, obj: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<unknown> {
  const hidden: THREE.Object3D[] = [];
  if (obj !== scene) {
    obj.traverse((o) => {
      if ((o as THREE.Light).isLight && o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    });
  }
  try {
    return renderer.compileAsync(obj, camera, scene);
  } finally {
    for (const o of hidden) o.visible = true;
  }
}

/** Promessa que resolve em `ms` mesmo se `p` nunca resolver (a abertura nunca fica presa). */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> {
  return Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))]);
}

export interface WarmupOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** Amostras do que só nasce no meio do jogo (balas, fumaça, bomba, navio/pirata dos outros...). */
  samples: THREE.Object3D[];
  /** Progresso medido (lotes coletados, programas prontos): ver `warmupProgress.ts`. */
  onProgress?: (state: LoadingState) => void;
  /** Vira true quando quem chamou desistiu (tempo estourado, cena descartada): para de medir. */
  cancelled?: () => boolean;
}

/** Fatia de tempo (ms) da coleta antes de devolver a vez ao navegador (a tela de carregamento se redesenha). */
const COLLECT_SLICE_MS = 12;
const POLL_MS = 50;

const yieldToBrowser = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Compila a cena inteira e as amostras, com sombra ligada e desligada. A coleta vai em lotes (a cena e cada amostra
 * guardada, por variante de sombra) para a barra andar e a tela não congelar; depois conta os programas prontos.
 * Devolve quantos programas existem ao fim.
 */
export async function warmupShaders(o: WarmupOptions): Promise<number> {
  const { renderer, scene, camera } = o;
  for (const s of o.samples) keep.add(s);
  keep.updateMatrixWorld(true);
  const shadowOn = renderer.shadowMap.enabled;
  const targets: THREE.Object3D[] = [scene, ...keep.children];
  // Só a coleta (síncrona) lê o estado da sombra; a espera depois só confere se os programas ficaram prontos. A
  // variante de verdade vai por último: ela fica como programa atual de cada material (o three não percebe sozinho a
  // troca de `shadowMap.enabled`, por isso `debugFlagsSystem` marca `needsUpdate` ao trocar).
  const batches: Array<{ obj: THREE.Object3D; shadow: boolean }> = [];
  for (const on of [!shadowOn, shadowOn]) for (const obj of targets) batches.push({ obj, shadow: on });

  let resolved = 0;
  const pending: Promise<unknown>[] = [];
  let sliceStart = performance.now();
  for (let i = 0; i < batches.length; i++) {
    if (o.cancelled?.()) return renderer.info.programs?.length ?? 0;
    const b = batches[i];
    renderer.shadowMap.enabled = b.shadow;
    try {
      pending.push(
        compileFor(renderer, b.obj, camera, scene).then(() => {
          resolved++;
        })
      );
    } finally {
      renderer.shadowMap.enabled = shadowOn;
    }
    o.onProgress?.(loadingState('collect', i + 1, batches.length, 'lotes'));
    if (performance.now() - sliceStart > COLLECT_SLICE_MS) {
      await yieldToBrowser();
      sliceStart = performance.now();
    }
  }

  // Com a extensão, o navegador diz sem travar quais programas já ligaram; sem ela, só sabemos dos lotes prontos
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
  const report = () => {
    if (parallel) {
      const programs = (renderer.info.programs ?? []) as unknown as Array<{ isReady(): boolean }>;
      const { ready, total } = countReady(programs);
      o.onProgress?.(loadingState('link', ready, total, 'programas'));
    } else {
      o.onProgress?.(loadingState('link', resolved, batches.length, 'lotes'));
    }
  };
  report();
  const poll = setInterval(() => {
    if (o.cancelled?.()) clearInterval(poll);
    else report();
  }, POLL_MS);
  try {
    await Promise.all(pending);
  } finally {
    clearInterval(poll);
  }
  if (!o.cancelled?.()) report();
  return renderer.info.programs?.length ?? 0;
}
