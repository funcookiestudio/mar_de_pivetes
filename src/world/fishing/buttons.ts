import { cameraState, GAME } from '../../core/state';
import type { FishingSystem } from './FishingSystem';

/** Ações dos botões da tela (toque ou mouse); o teclado e o mouse livre ficam em `inputs.ts`. */

export function actionButtonDown(sys: FishingSystem): void {
  if (!sys.equipped || GAME.state !== 'PLAY' || !cameraState.fpv) return;
  if (sys.state === 'catch') {
    sys.collectFish();
    return;
  }
  if (sys.state === 'escape') return;
  sys.hold = sys.pressed = 1;
  sys.btnActionHold = true;
}

export function actionButtonUp(sys: FishingSystem): void {
  sys.hold = 0;
  sys.btnActionHold = false;
}

/** Resistir à arrancada: -1 puxa o leme para a esquerda, 1 para a direita. */
export function sideButtonDown(sys: FishingSystem, side: -1 | 1): void {
  if (side === -1) sys.btnLeftHold = true;
  else sys.btnRightHold = true;
  sys.mx = side;
}

export function sideButtonUp(sys: FishingSystem, side: -1 | 1): void {
  if (side === -1) sys.btnLeftHold = false;
  else sys.btnRightHold = false;
}
