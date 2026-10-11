import * as THREE from 'three';
import { CANNON_CTRL } from '../combat/cannon/cannonState';
import { GAME } from '../core/state';

export interface ShipCannonsController {
  fireSide(side: 1 | -1, shipVel: THREE.Vector3): boolean;
  reload(side: 1 | -1): { progress: number; stage: string; ready: boolean };
}

let getCannonsRef: (() => ShipCannonsController | undefined) | null = null;
let getShipVelRef: (() => THREE.Vector3) | null = null;
let isKeyBound = false;

export function setupCannonHud(
  getCannons: () => ShipCannonsController | undefined,
  getShipVel: () => THREE.Vector3
): void {
  getCannonsRef = getCannons;
  getShipVelRef = getShipVel;

  const btnPort = document.getElementById('cannon-fire-port');
  if (btnPort) {
    btnPort.onpointerdown = (e) => {
      e.stopPropagation();
      if (!GAME.canControl) return;
      getCannonsRef?.()?.fireSide(-1, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
    };
  }

  const btnStar = document.getElementById('cannon-fire-star');
  if (btnStar) {
    btnStar.onpointerdown = (e) => {
      e.stopPropagation();
      if (!GAME.canControl) return;
      getCannonsRef?.()?.fireSide(1, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
    };
  }

  if (!isKeyBound) {
    isKeyBound = true;
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (!GAME.canControl || GAME.state !== 'PLAY' || !CANNON_CTRL.active) return;

      if (e.code === 'KeyZ') {
        if (CANNON_CTRL.battery !== 'starboard') {
          e.preventDefault();
          e.stopPropagation();
          getCannonsRef?.()?.fireSide(-1, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
        }
      } else if (e.code === 'KeyX') {
        if (CANNON_CTRL.battery !== 'port') {
          e.preventDefault();
          e.stopPropagation();
          getCannonsRef?.()?.fireSide(1, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
        }
      }
    });
  }
}

export function updateCannonHud(): void {
  const hud = document.getElementById('cannon-hud');
  if (!hud) return;

  const shouldShow = CANNON_CTRL.active && GAME.state === 'PLAY' && GAME.canControl;
  if (!shouldShow) {
    hud.classList.remove('on');
    return;
  }

  hud.classList.add('on');

  const cannons = getCannonsRef?.();

  // Botão BB (Bombordo, lado -1)
  const btnPort = document.getElementById('cannon-fire-port');
  if (btnPort) {
    const showPort = CANNON_CTRL.battery !== 'starboard';
    btnPort.style.display = showPort ? '' : 'none';

    if (showPort) {
      const st = cannons?.reload(-1);
      if (st) {
        const bar = btnPort.querySelector('.cn-bar u') as HTMLElement | null;
        if (bar) {
          bar.style.width = `${Math.min(100, Math.max(0, st.progress * 100)).toFixed(1)}%`;
        }
        const stage = btnPort.querySelector('.cn-stage');
        if (stage) {
          stage.textContent = st.stage || '';
        }
        btnPort.classList.toggle('cd', !st.ready);
      }
    }
  }

  // Botão EB (Estibordo, lado 1)
  const btnStar = document.getElementById('cannon-fire-star');
  if (btnStar) {
    const showStar = CANNON_CTRL.battery !== 'port';
    btnStar.style.display = showStar ? '' : 'none';

    if (showStar) {
      const st = cannons?.reload(1);
      if (st) {
        const bar = btnStar.querySelector('.cn-bar u') as HTMLElement | null;
        if (bar) {
          bar.style.width = `${Math.min(100, Math.max(0, st.progress * 100)).toFixed(1)}%`;
        }
        const stage = btnStar.querySelector('.cn-stage');
        if (stage) {
          stage.textContent = st.stage || '';
        }
        btnStar.classList.toggle('cd', !st.ready);
      }
    }
  }
}
