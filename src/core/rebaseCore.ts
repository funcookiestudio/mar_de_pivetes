import * as THREE from 'three';
import { wrap } from './torus';

/** Núcleo leve do rebase (sem estado do jogo nem renderer): registro de ouvintes, contagem e deslocamento acumulado. */

export type RebaseListener = (dx: number, dz: number) => void;

const listeners = new Set<RebaseListener>();

/** Registra quem guarda posições do mundo. `dx`/`dz` (m) são o que se SUBTRAI de cada posição. Devolve o cancelamento. */
export function onRebase(fn: RebaseListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Contagem e total já removido do quadro local (a posição "virtual" sem rebases é local + `offX`/`offZ`). */
export const rebaseState = { count: 0, offX: 0, offZ: 0 };

/**
 * Deslocamento acumulado do quadro, para os shaders de ruído que dependem de posição do mundo (areia molhada, nuvens):
 * somado à posição local, o ruído continua o mesmo depois do rebase.
 */
export const REBASE_OFFSET: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2(0, 0) };

/** Posição canônica (em [-W/2, W/2)) de uma posição do quadro local. */
export const canonicalPos = (x: number, z: number): [number, number] => [wrap(x), wrap(z)];

/** Registra o rebase (contagem, deslocamento) e avisa os ouvintes. */
export function notifyRebase(dx: number, dz: number): void {
  rebaseState.count++;
  rebaseState.offX += dx;
  rebaseState.offZ += dz;
  REBASE_OFFSET.value.set(rebaseState.offX, rebaseState.offZ);
  for (const fn of listeners) fn(dx, dz);
}
