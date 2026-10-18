import type * as THREE from 'three';
import { anchorState, cameraState, playerState, shipState } from './state';
import { cam } from './renderer';
import { rebaseK, rebaseShift } from './rebaseMath';
import { notifyRebase } from './rebaseCore';

/**
 * Rebase do quadro local do mundo em toro.
 *
 * A simulação local nunca teleporta: a posição do navio continua contínua (4097, 5000, ...) e o mundo é periódico em
 * W, então nada precisa mudar quando se passa de ±W/2. O float32 dos shaders, porém, perde precisão longe da origem.
 * Quando o foco passa de `REBASE_LIMIT`, `rebaseWorld` subtrai k·W de TUDO que guarda posição, de uma vez, antes dos
 * sistemas do quadro: como as consultas do mundo são periódicas, o quadro seguinte sai idêntico ao que sairia sem o rebase.
 *
 * Módulos com posições próprias (partículas, balas, boia, peixes, terreno...) se registram com `onRebase`.
 */

export { onRebase, rebaseState, REBASE_OFFSET, canonicalPos } from './rebaseCore';

/** Subtrai k·W (em x e z) de tudo que tem posição. Mexe só nos números; quem chama garante que é antes dos sistemas do quadro. */
export function rebaseWorld(kx: number, kz: number): void {
  if (!kx && !kz) return;
  const dx = rebaseShift(kx), dz = rebaseShift(kz);
  shipState.px -= dx;
  shipState.pz -= dz;
  anchorState.ax -= dx;
  anchorState.az -= dz;
  playerState.wx -= dx;
  playerState.wz -= dz;
  // A bordo em primeira pessoa a câmera é filha do navio (posição local ao casco): só a solta na cena anda com o mundo
  if ((cam.parent as THREE.Scene | null)?.isScene) {
    cam.position.x -= dx;
    cam.position.z -= dz;
  }
  cam.updateMatrixWorld(true);
  notifyRebase(dx, dz);
}

/**
 * Dispara o rebase se o foco passou do limite. O foco é o mesmo do terreno: o jogador nadando em primeira pessoa,
 * senão o navio. Devolve true se disparou.
 */
export function rebaseIfNeeded(): boolean {
  const followPlayer = cameraState.fpv && playerState.m === 'swim';
  const fx = followPlayer ? playerState.wx : shipState.px;
  const fz = followPlayer ? playerState.wz : shipState.pz;
  const kx = rebaseK(fx), kz = rebaseK(fz);
  if (!kx && !kz) return false;
  rebaseWorld(kx, kz);
  return true;
}
