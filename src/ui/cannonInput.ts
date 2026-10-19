import * as THREE from 'three';
import { CANNON_CTRL } from '../combat/cannon/cannonState';
import { GAME, cameraState, interactionState } from '../core/state';
import { routeCrewCmd } from '../net/crew';

export interface ShipCannonsController {
  fireSide(side: 1 | -1, shipVel: THREE.Vector3): boolean;
  reload(side: 1 | -1): { progress: number; stage: string; ready: boolean };
}

let getCannonsRef: (() => ShipCannonsController | undefined) | null = null;
let getShipVelRef: (() => THREE.Vector3) | null = null;
let isKeyBound = false;

export function getShipCannons(): ShipCannonsController | undefined {
  return getCannonsRef?.();
}

/** Dispara um bordo do próprio navio (1 = bombordo, -1 = boreste); sem controle do jogador, não faz nada. */
export function fireCannonLocal(side: 1 | -1): void {
  if (!GAME.canControl) return;
  getCannonsRef?.()?.fireSide(side, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
}

/** Dispara um bordo; de tripulante a bordo do navio de outro, pede ao dono que dispare. */
export function fireCannon(side: 1 | -1): void {
  if (GAME.canControl && routeCrewCmd({ k: 'fire', side })) return;
  fireCannonLocal(side);
}

export function toggleCannonAim(): void {
  if (!GAME.canControl) return;
  CANNON_CTRL.aimMode = !CANNON_CTRL.aimMode;
}

/** Liga o teclado dos canhões (Z/X disparam, M alterna a mira) e informa de onde ler os canhões e a velocidade do navio. */
export function setupCannonInput(
  getCannons: () => ShipCannonsController | undefined,
  getShipVel: () => THREE.Vector3
): void {
  getCannonsRef = getCannons;
  getShipVelRef = getShipVel;

  if (!isKeyBound) {
    isKeyBound = true;
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (!GAME.canControl || GAME.state !== 'PLAY') return;

      if (e.code === 'KeyM') {
        if (!cameraState.fpv && CANNON_CTRL.active) {
          e.preventDefault();
          e.stopPropagation();
          CANNON_CTRL.aimMode = !CANNON_CTRL.aimMode;
        }
      } else if (e.code === 'KeyZ' || e.code === 'KeyX') {
        const side: 1 | -1 = e.code === 'KeyZ' ? 1 : -1;
        const held = interactionState.grab && interactionState.grab.t === 'cannon' ? interactionState.grab.side : null;
        const allowed = cameraState.fpv ? held === side : CANNON_CTRL.active && (side === 1 ? CANNON_CTRL.battery !== 'starboard' : CANNON_CTRL.battery !== 'port');
        if (!allowed) return;
        e.preventDefault(); e.stopPropagation();
        fireCannon(side);
      }
    });
  }
}
