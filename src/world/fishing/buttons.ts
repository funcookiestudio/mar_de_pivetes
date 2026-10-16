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

/**
 * Analógico da briga: deslocamento do polegar desde onde tocou, em unidades do raio do analógico (x para a
 * direita, y para baixo). Fica limitado ao disco unitário.
 */
export function fightStickMove(sys: FishingSystem, x: number, y: number): void {
  const len = Math.hypot(x, y);
  const k = len > 1 ? 1 / len : 1;
  sys.stickActive = true;
  sys.stickX = x * k;
  sys.stickY = y * k;
}

/** Soltou o analógico da briga: a resistência para. */
export function fightStickEnd(sys: FishingSystem): void {
  sys.stickActive = false;
  sys.stickX = sys.stickY = 0;
}
